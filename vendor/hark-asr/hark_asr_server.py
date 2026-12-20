"""AllDe Voice Engine v2 — Ultra-low-latency Speech-to-Text, Neural VAD & Streaming Neural TTS.
# ALLDE_VOICE_ENGINE_V2
- ASR : Alibaba FunAudioLLM SenseVoiceSmall (int8 ONNX via sherpa-onnx, ~35ms/utterance, zh/en/ja/ko/yue + ITN)
- VAD : Silero Neural VAD (ONNX via sherpa-onnx, rejects keyboard/mouse/fan noise in <1ms)
- TTS : Microsoft Edge Neural Streaming TTS (Xiaoxiao / Yunxi / Xiaoyi / Yunjian / Ava, MP3 streaming + LRU cache)
Endpoints (100% OpenAI & Hark compatible):
  GET  /health, /v1/models, /v1/voices, /v1/tts
  POST /v1/audio/transcriptions, /v1/audio/speech
  POST /v1/stream/start, /v1/stream/{sid}/audio, /v1/stream/{sid}/stop, /v1/stream/{sid}/cancel
  GET  /v1/stream/{sid}
  POST /v1/loopback/start, /v1/loopback/start-cancellable, /v1/loopback/{lid}/stop, /v1/loopback/{lid}/cancel
  POST /v1/shutdown
"""
import asyncio
import collections
import io
import logging
import os
import re
import struct
import sys
import threading
import time
import urllib.request
import uuid
import wave

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse, PlainTextResponse, Response, StreamingResponse
import uvicorn

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("allde-voice")

ENGINE_VERSION = 2
PORT = int(os.environ.get("HARK_ASR_PORT", "8765"))
SR = 16000
IDLE_EXIT_SEC = int(os.environ.get("HARK_ASR_IDLE_TIMEOUT_SEC", "900"))

def _resolve_default_home():
    if os.environ.get("HARK_ASR_HOME"):
        return os.environ["HARK_ASR_HOME"]
    try:
        import json

        ptr = os.path.join(os.environ.get("APPDATA") or os.path.expanduser("~"), "AllDe", "data-location.json")
        if os.path.isfile(ptr):
            with open(ptr, "r", encoding="utf-8") as f:
                dr = (json.load(f) or {}).get("dataRoot", "").strip()
            if dr and os.path.isdir(dr):
                return os.path.join(dr, "hark-asr")
    except Exception:
        pass
    return os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "AllDe", "hark-asr")


HOME_DIR = _resolve_default_home()
MODELS_ROOT = os.path.join(HOME_DIR, "models")
SV_DIR = os.environ.get("ALLDE_SENSEVOICE_DIR") or os.path.join(MODELS_ROOT, "sense-voice-zh-en-ja-ko-yue")
VAD_PATH = os.environ.get("ALLDE_SILERO_VAD_PATH") or os.path.join(MODELS_ROOT, "silero_vad.onnx")

SV_FILES = ["tokens.txt", "model.int8.onnx"]
SV_MIRRORS = [
    "https://www.modelscope.cn/models/pengzhendong/sherpa-onnx-sense-voice-zh-en-ja-ko-yue/resolve/master/",
    "https://hf-mirror.com/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main/",
    "https://huggingface.co/csukuangfj/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-2024-07-17/resolve/main/",
]
VAD_MIRRORS = [
    "https://www.modelscope.cn/models/pengzhendong/silero-vad/resolve/master/silero_vad.onnx",
    "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx",
]

VOICES = [
    {"id": "zh-CN-XiaoxiaoNeural", "label": "晓晓 · 温暖自然女声", "lang": "zh-CN"},
    {"id": "zh-CN-YunxiNeural", "label": "云希 · 清朗阳光男声", "lang": "zh-CN"},
    {"id": "zh-CN-XiaoyiNeural", "label": "晓伊 · 灵动轻快女声", "lang": "zh-CN"},
    {"id": "zh-CN-YunjianNeural", "label": "云健 · 沉稳磁性男声", "lang": "zh-CN"},
    {"id": "en-US-AvaMultilingualNeural", "label": "Ava · 多语种自然女声", "lang": "en-US"},
]
VALID_VOICE_IDS = {v["id"] for v in VOICES}
DEFAULT_VOICE = os.environ.get("ALLDE_TTS_VOICE", "zh-CN-XiaoxiaoNeural")

_asr = None
_shared_vad = None
_model_lock = threading.Lock()
_vad_lock = threading.Lock()
_infer_lock = threading.Lock()
_model_info = {}
_download = {}
_last_active = time.monotonic()

# Short-phrase TTS MP3 cache (OrderedDict LRU, max 48 clips)
_tts_cache = collections.OrderedDict()
_tts_cache_lock = threading.Lock()
TTS_CACHE_MAX = 48

TAG_RE = re.compile(r"<\|[^|>]+\|>")


def _touch_active():
    global _last_active
    _last_active = time.monotonic()


def _file_ok(path, min_bytes=64):
    return os.path.isfile(path) and os.path.getsize(path) >= min_bytes


def _models_present():
    return (
        _file_ok(os.path.join(SV_DIR, "tokens.txt"), 1024)
        and _file_ok(os.path.join(SV_DIR, "model.int8.onnx"), 50_000_000)
        and _file_ok(VAD_PATH, 100_000)
    )


def _remote_size(url):
    try:
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "allde-voice/2.0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            n = int(r.headers.get("Content-Length") or 0)
            if n:
                return n
    except Exception:
        pass
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "allde-voice/2.0", "Range": "bytes=0-0"})
        with urllib.request.urlopen(req, timeout=20) as r:
            total = (r.headers.get("Content-Range") or "").rpartition("/")[2]
            return int(total) if total.isdigit() else 0
    except Exception:
        return 0


def _download_with_resume(urls, dest_path, progress_cb=None):
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    last_err = None
    for url in urls:
        expected = _remote_size(url)
        if os.path.isfile(dest_path) and expected > 0 and os.path.getsize(dest_path) == expected:
            if progress_cb:
                progress_cb(expected, expected)
            return os.path.getsize(dest_path)
        for attempt in range(6):
            part = dest_path + ".part"
            have = os.path.getsize(part) if os.path.isfile(part) else 0
            if expected > 0 and have > expected:
                try:
                    os.unlink(part)
                except OSError:
                    pass
                have = 0
            if expected > 0 and have == expected:
                os.replace(part, dest_path)
                return expected
            try:
                headers = {"User-Agent": "allde-voice/2.0"}
                if have > 0:
                    headers["Range"] = f"bytes={have}-"
                req = urllib.request.Request(url, headers=headers)
                with urllib.request.urlopen(req, timeout=60) as r:
                    if have and getattr(r, "status", 200) != 206:
                        have = 0
                    with open(part, "ab" if have else "wb") as out:
                        while True:
                            chunk = r.read(1 << 19)
                            if not chunk:
                                break
                            out.write(chunk)
                            have += len(chunk)
                            if progress_cb:
                                progress_cb(have, expected)
                actual = os.path.getsize(part)
                if expected and actual != expected:
                    raise IOError(f"incomplete stream ({actual} / {expected}), resuming...")
                os.replace(part, dest_path)
                return actual
            except Exception as e:
                last_err = e
                log.warning("download attempt %d from %s interrupted: %s", attempt + 1, url, e)
                time.sleep(min(2.0, 0.4 * (attempt + 1)))
    raise RuntimeError(f"download failed for {os.path.basename(dest_path)}: {last_err}")


def _ensure_models():
    if _models_present():
        return
    os.makedirs(SV_DIR, exist_ok=True)
    os.makedirs(os.path.dirname(VAD_PATH), exist_ok=True)
    total_est = 241_400_000
    _download.update(state="downloading", total=total_est, done=0, error=None)
    try:
        done_acc = 0
        if not _file_ok(VAD_PATH, 100_000):
            done_acc += _download_with_resume(
                VAD_MIRRORS,
                VAD_PATH,
                lambda cur, _tot: _download.update(done=min(total_est, cur)),
            )
        else:
            done_acc += os.path.getsize(VAD_PATH)
        for fname in SV_FILES:
            dest = os.path.join(SV_DIR, fname)
            min_sz = 1024 if fname.endswith(".txt") else 50_000_000
            if _file_ok(dest, min_sz):
                done_acc += os.path.getsize(dest)
                _download["done"] = min(total_est, done_acc)
                continue
            base_done = done_acc
            added = _download_with_resume(
                [m + fname for m in SV_MIRRORS],
                dest,
                lambda cur, _tot, b=base_done: _download.update(done=min(total_est, b + cur)),
            )
            done_acc += added
        _download.update(state="done", done=total_est, error=None)
        log.info("SenseVoiceSmall + Silero-VAD models ready in %s", MODELS_ROOT)
    except Exception as e:
        _download.update(state="failed", error=str(e))
        raise


def _load():
    global _asr, _shared_vad
    _touch_active()
    if _asr is not None:
        return _asr
    with _model_lock:
        if _asr is not None:
            return _asr
        _ensure_models()
        import sherpa_onnx
        try:
            import av  # pre-warm PyAV FFmpeg DLLs
            import edge_tts  # pre-warm TTS module
        except Exception:
            pass

        t0 = time.time()
        threads = max(2, min(6, (os.cpu_count() or 4) // 2))
        rec = sherpa_onnx.OfflineRecognizer.from_sense_voice(
            model=os.path.join(SV_DIR, "model.int8.onnx"),
            tokens=os.path.join(SV_DIR, "tokens.txt"),
            num_threads=threads,
            sample_rate=SR,
            use_itn=True,
            language="",
        )
        # Pre-load reusable Silero VAD session so per-utterance VAD takes <1ms instead of reloading ONNX
        _shared_vad = _new_vad(min_silence=0.30, min_speech=0.14, threshold=0.38)
        # Warm up 0.2s silence so first real call is <35ms
        st = rec.create_stream()
        st.accept_waveform(SR, np.zeros(3200, dtype=np.float32))
        rec.decode_stream(st)
        _model_info.update(
            version=ENGINE_VERSION,
            engine="sensevoice-small-int8",
            vad="silero-vad",
            tts="edge-neural",
            device=f"cpu-{threads}t",
            load_sec=round(time.time() - t0, 2),
        )
        log.info("voice engine v2 ready: %s", _model_info)
        _asr = rec
        return _asr


def _new_vad(min_silence=0.35, min_speech=0.16, threshold=0.42):
    import sherpa_onnx

    silero = sherpa_onnx.SileroVadModelConfig(
        model=VAD_PATH,
        threshold=threshold,
        min_silence_duration=min_silence,
        min_speech_duration=min_speech,
        window_size=512,
        max_speech_duration=16.0,
    )
    cfg = sherpa_onnx.VadModelConfig(silero_vad=silero, sample_rate=SR, num_threads=1)
    return sherpa_onnx.VoiceActivityDetector(cfg, buffer_size_in_seconds=60)


def _resample(x, sr):
    if sr == SR or len(x) == 0:
        return x.astype(np.float32, copy=False)
    n = int(round(len(x) * SR / sr))
    if n <= 0:
        return np.zeros(0, dtype=np.float32)
    return np.interp(np.linspace(0, len(x), n, endpoint=False), np.arange(len(x)), x).astype(np.float32)


def _decode_audio_16k(data: bytes, filename: str = "") -> np.ndarray:
    if not data:
        return np.zeros(0, dtype=np.float32)
    # Fast-path 1: 16kHz 16-bit mono PCM WAV (standard FloatBall Live Voice format)
    if len(data) > 44 and data[:4] == b"RIFF" and data[8:12] == b"WAVE":
        try:
            with wave.open(io.BytesIO(data), "rb") as wf:
                ch = wf.getnchannels()
                sw = wf.getsampwidth()
                rate = wf.getframerate()
                raw = wf.readframes(wf.getnframes())
                if sw == 2:
                    pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
                    if ch > 1:
                        pcm = pcm.reshape(-1, ch).mean(axis=1)
                    return _resample(pcm, rate)
        except Exception:
            pass
    # Universal container decoder (WebM/Opus, OGG, MP4/M4A, MP3, FLAC, float WAV) via PyAV in-memory
    import av

    out_chunks = []
    with av.open(io.BytesIO(data)) as container:
        resampler = av.AudioResampler(format="fltp", layout="mono", rate=SR)
        for frame in container.decode(audio=0):
            for rf in resampler.resample(frame):
                arr = rf.to_ndarray()
                if arr.ndim > 1:
                    arr = arr[0]
                out_chunks.append(arr.astype(np.float32, copy=False))
        for rf in resampler.resample(None):
            arr = rf.to_ndarray()
            if arr.ndim > 1:
                arr = arr[0]
            out_chunks.append(arr.astype(np.float32, copy=False))
    if not out_chunks:
        return np.zeros(0, dtype=np.float32)
    return np.concatenate(out_chunks)


def _clean_sensevoice_text(raw: str) -> str:
    if not raw:
        return ""
    if "<|nospeech|>" in raw.lower():
        return ""
    txt = TAG_RE.sub("", raw).strip()
    # Filter pure non-verbal sounds if empty or single stray punctuation
    if not txt or txt in ("。", "，", ".", ",", "?", "？", "!", "！", "、"):
        return ""
    return txt


def _recognize_16k(samples: np.ndarray, use_vad_gate: bool = True) -> str:
    if len(samples) < int(SR * 0.15):
        return ""
    rec = _load()
    speech_audio = samples
    if use_vad_gate and _shared_vad is not None:
        try:
            with _vad_lock:
                _shared_vad.reset()
                win = 512
                for off in range(0, len(samples), win):
                    chunk = samples[off : off + win]
                    if len(chunk) < win:
                        chunk = np.pad(chunk, (0, win - len(chunk)))
                    _shared_vad.accept_waveform(chunk)
                _shared_vad.flush()
                segs = []
                while not _shared_vad.empty():
                    segs.append(np.array(_shared_vad.front.samples, dtype=np.float32))
                    _shared_vad.pop()
                _shared_vad.reset()
            if not segs:
                return ""
            speech_audio = np.concatenate(segs)
        except Exception as e:
            log.warning("vad gate fallback: %s", e)
    with _infer_lock:
        st = rec.create_stream()
        st.accept_waveform(SR, speech_audio)
        rec.decode_stream(st)
        raw = st.result.text
    return _clean_sensevoice_text(raw)


def _join(a, b):
    if not a:
        return b
    if not b:
        return a
    if a[-1].isascii() and a[-1].isalnum() and b[0].isascii() and b[0].isalnum():
        return a + " " + b
    return a + b


class Loopback:
    """Captures PC speaker audio via WASAPI loopback."""

    def __init__(self):
        self.chunks = []
        self.lock = threading.Lock()
        self.err = None
        self.t_open = time.monotonic()
        self.t_closed = None
        self.close_lock = threading.Lock()
        try:
            import pyaudiowpatch as pa

            self.pa = pa.PyAudio()
            wasapi = self.pa.get_host_api_info_by_type(pa.paWASAPI)
            spk = self.pa.get_device_info_by_index(wasapi["defaultOutputDevice"])
            if not spk.get("isLoopbackDevice"):
                for lb in self.pa.get_loopback_device_info_generator():
                    if spk["name"] in lb["name"]:
                        spk = lb
                        break
            ch = max(1, int(spk["maxInputChannels"]))
            sr = int(spk["defaultSampleRate"])
            self.name = spk["name"]

            def cb(data, frames, ti, status):
                a = np.frombuffer(data, dtype=np.float32)
                if ch > 1:
                    a = a.reshape(-1, ch).mean(axis=1)
                with self.lock:
                    self.chunks.append((time.monotonic(), _resample(a, sr)))
                return (None, pa.paContinue)

            self.stream = self.pa.open(
                format=pa.paFloat32,
                channels=ch,
                rate=sr,
                input=True,
                input_device_index=spk["index"],
                frames_per_buffer=int(sr * 0.05),
                stream_callback=cb,
            )
            self.stream.start_stream()
        except Exception as e:
            self.err = str(e)
            log.warning("loopback capture failed: %s", e)

    def timeline(self, t_base, n):
        out = np.zeros(n, dtype=np.float32)
        with self.lock:
            chunks = list(self.chunks)
        for t, a in chunks:
            end = int(round((t - t_base) * SR))
            st = end - len(a)
            if end <= 0 or st >= n:
                continue
            s0, s1 = max(st, 0), min(end, n)
            out[s0:s1] = a[s0 - st : s1 - st]
        return out

    def close(self):
        with self.close_lock:
            if self.t_closed is not None:
                return
            self.t_closed = time.monotonic()
            stream = getattr(self, "stream", None)
            if stream is not None:
                for fn in (stream.stop_stream, stream.close):
                    try:
                        fn()
                    except Exception:
                        pass
            if getattr(self, "pa", None) is not None:
                try:
                    self.pa.terminate()
                except Exception:
                    pass


class Stream:
    """Real-time streaming dictation session powered by Silero VAD + SenseVoiceSmall."""

    def __init__(self, lang, source, partials=True):
        self.id = uuid.uuid4().hex
        self.lang = lang
        self.source = source if source in ("mic", "mix", "system") else "mic"
        self.partials = partials
        self.mic = np.zeros(0, dtype=np.float32)
        self.fed = 0
        self.t_mic0 = None
        self.committed = ""
        self.partial = ""
        self.last_partial_at = 0.0
        self.lock = threading.Lock()
        self.alive = True
        self.touched = time.monotonic()
        self.vad = _new_vad(min_silence=0.38, min_speech=0.18, threshold=0.42)
        self.vad_rem = np.zeros(0, dtype=np.float32)
        self.loop = Loopback() if self.source != "mic" else None
        self.worker = threading.Thread(target=self._run, daemon=True)
        self.worker.start()

    def push(self, pcm16: bytes):
        a = np.frombuffer(pcm16, dtype=np.int16).astype(np.float32) / 32768.0
        now = time.monotonic()
        with self.lock:
            if self.t_mic0 is None:
                self.t_mic0 = now - len(a) / SR
            self.mic = np.concatenate([self.mic, a])
            self.touched = now

    def _slice_mixed(self, s0, s1):
        with self.lock:
            mic = self.mic[s0:s1].copy()
            t0 = self.t_mic0
        if self.source == "mic" or self.loop is None or t0 is None:
            return mic
        sysa = self.loop.timeline(t0 + s0 / SR, len(mic))
        return sysa if self.source == "system" else np.clip(mic + sysa, -1.0, 1.0)

    def _step(self, final=False):
        with self.lock:
            total = len(self.mic)
        changed = False
        if total > self.fed:
            chunk = self._slice_mixed(self.fed, total)
            self.fed = total
            buf = np.concatenate([self.vad_rem, chunk]) if len(self.vad_rem) else chunk
            win = 512
            n_full = (len(buf) // win) * win
            for off in range(0, n_full, win):
                self.vad.accept_waveform(buf[off : off + win])
            self.vad_rem = buf[n_full:]
        if final:
            if len(self.vad_rem):
                pad = np.pad(self.vad_rem, (0, 512 - len(self.vad_rem)))
                self.vad.accept_waveform(pad)
                self.vad_rem = np.zeros(0, dtype=np.float32)
            self.vad.flush()
        while not self.vad.empty():
            samples = np.array(self.vad.front.samples, dtype=np.float32)
            self.vad.pop()
            text = _recognize_16k(samples, use_vad_gate=False)
            if text:
                with self.lock:
                    self.committed = _join(self.committed, text)
                    self.partial = ""
                changed = True
        if not final and self.partials and self.vad.is_speech_detected():
            now = time.monotonic()
            if now - self.last_partial_at >= 0.32:
                self.last_partial_at = now
                cur_samples = np.array(self.vad.current_segment.samples, dtype=np.float32)
                if len(cur_samples) >= int(SR * 0.28):
                    ptext = _recognize_16k(cur_samples, use_vad_gate=False)
                    with self.lock:
                        self.partial = ptext
                    changed = True
        return changed

    def _run(self):
        while self.alive:
            try:
                if not self._step(final=False):
                    time.sleep(0.04)
            except Exception as e:
                log.warning("stream step error: %s", e)
                time.sleep(0.2)
            if time.monotonic() - self.touched > 120:
                self.close()

    def snapshot(self):
        with self.lock:
            return {
                "text": _join(self.committed, self.partial),
                "committed": self.committed,
                "partial": self.partial,
            }

    def finish(self):
        self.alive = False
        self.worker.join(timeout=4)
        self._step(final=True)
        out = self.snapshot()
        self.close()
        return out

    def close(self):
        self.alive = False
        if self.loop:
            self.loop.close()
            self.loop = None
        STREAMS.pop(self.id, None)


STREAMS = {}
LOOPS = {}

app = FastAPI(title="allde-voice-v2")


@app.get("/health")
def health():
    info = {
        "ok": True,
        "version": ENGINE_VERSION,
        "engine": "sensevoice-small",
        "vad": "silero",
        "tts": True,
        "loaded": _asr is not None,
        **_model_info,
    }
    if _download.get("state") in ("downloading", "failed"):
        total = _download.get("total") or 0
        info["download"] = {
            "state": _download["state"],
            "percent": round(100.0 * _download.get("done", 0) / total, 1) if total else 0,
            "error": _download.get("error"),
        }
    return info


@app.get("/v1/models")
def models():
    return {
        "object": "list",
        "data": [
            {"id": "sensevoice-small", "object": "model"},
            {"id": "whisper-1", "object": "model"},
            {"id": "edge-neural-tts", "object": "model"},
        ],
    }


@app.get("/v1/voices")
def list_voices():
    return {"voices": VOICES, "default": DEFAULT_VOICE}


@app.post("/v1/audio/transcriptions")
async def transcriptions(
    file: UploadFile = File(None),
    model: str = Form(None),
    language: str = Form(None),
    prompt: str = Form(None),
    response_format: str = Form("json"),
    temperature: float = Form(0.0),
    source: str = Form(None),
    loopback_id: str = Form(None),
):
    _touch_active()
    lb = LOOPS.pop(loopback_id, None) if loopback_id else None
    if loopback_id and lb is None:
        raise HTTPException(410, "system recording expired or cancelled")
    if lb is not None:
        lb.close()
    system_only = lb is not None and source == "system"
    data = await file.read() if file is not None and not system_only else b""
    if not data and not system_only:
        raise HTTPException(400, "empty audio")

    t0 = time.time()
    if system_only:
        n = max(1, int(min(180.0, lb.t_closed - lb.t_open) * SR))
        samples = lb.timeline(lb.t_open, n)
    else:
        samples = _decode_audio_16k(data, file.filename if file else "")
        if lb is not None and len(samples) > 0:
            samples = np.clip(samples + lb.timeline(lb.t_open, len(samples)), -1.0, 1.0)

    text = await asyncio.to_thread(_recognize_16k, samples, True)
    dur_audio = round(len(samples) / SR, 2)
    dur_infer = round(time.time() - t0, 3)
    log.info("asr %.2fs audio -> %.3fs: %s", dur_audio, dur_infer, text[:80])

    if response_format == "text":
        return PlainTextResponse(text)
    if response_format == "verbose_json":
        return {"text": text, "language": language or "auto", "duration": dur_audio, "segments": [{"start": 0.0, "end": dur_audio, "text": text}] if text else []}
    return {"text": text}


def _pick_voice_and_rate(text: str, voice: str = None, speed: float = None, rate_str: str = None):
    v = (voice or "").strip()
    if v not in VALID_VOICE_IDS:
        # Auto-pick Ava for pure English sentences, otherwise natural Chinese Xiaoxiao (which also speaks embedded English well)
        has_cjk = any("\u4e00" <= ch <= "\u9fff" for ch in text)
        ascii_alpha = sum(1 for ch in text if ch.isascii() and ch.isalpha())
        if not has_cjk and ascii_alpha >= 6:
            v = "en-US-AvaMultilingualNeural"
        else:
            v = DEFAULT_VOICE if DEFAULT_VOICE in VALID_VOICE_IDS else "zh-CN-XiaoxiaoNeural"
    if rate_str and re.match(r"^[+-]\d{1,2}%$", rate_str.strip()):
        r = rate_str.strip()
    elif speed is not None:
        pct = int(round((max(0.6, min(1.8, float(speed))) - 1.0) * 100))
        r = f"{pct:+d}%"
    else:
        r = "+6%"
    return v, r


async def _synthesize_tts_stream(text: str, voice: str, rate: str):
    import edge_tts

    cache_key = f"{voice}|{rate}|{text}" if len(text) <= 90 else None
    if cache_key:
        with _tts_cache_lock:
            cached = _tts_cache.get(cache_key)
            if cached:
                _tts_cache.move_to_end(cache_key)
                yield cached
                return

    buf = bytearray() if cache_key else None
    comm = edge_tts.Communicate(text, voice, rate=rate)
    async for item in comm.stream():
        if item.get("type") == "audio" and item.get("data"):
            chunk = item["data"]
            if buf is not None:
                buf.extend(chunk)
            yield chunk

    if cache_key and buf:
        with _tts_cache_lock:
            _tts_cache[cache_key] = bytes(buf)
            while len(_tts_cache) > TTS_CACHE_MAX:
                _tts_cache.popitem(last=False)


@app.post("/v1/audio/speech")
async def audio_speech(req: Request):
    _touch_active()
    try:
        body = await req.json()
    except Exception:
        raise HTTPException(400, "invalid json")
    text = str(body.get("input") or body.get("text") or "").strip()
    if not text:
        raise HTTPException(400, "empty input")
    text = text[:1200]
    voice, rate = _pick_voice_and_rate(text, body.get("voice"), body.get("speed"), body.get("rate"))

    # Prime the first chunk before returning 200 so network errors return clean HTTP 502 allowing client fallback
    gen = _synthesize_tts_stream(text, voice, rate)
    try:
        first = await gen.__anext__()
    except StopAsyncIteration:
        raise HTTPException(502, "empty tts output")
    except Exception as e:
        log.warning("edge-tts failed: %s", e)
        raise HTTPException(502, f"tts failed: {e}")

    async def chained():
        yield first
        async for chunk in gen:
            yield chunk

    return StreamingResponse(chained(), media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@app.get("/v1/tts")
async def get_tts(text: str = Query(...), voice: str = Query(""), rate: str = Query("")):
    _touch_active()
    clean = text.strip()[:1200]
    if not clean:
        raise HTTPException(400, "empty text")
    v, r = _pick_voice_and_rate(clean, voice, None, rate)
    gen = _synthesize_tts_stream(clean, v, r)
    try:
        first = await gen.__anext__()
    except Exception as e:
        raise HTTPException(502, f"tts failed: {e}")

    async def chained():
        yield first
        async for chunk in gen:
            yield chunk

    return StreamingResponse(chained(), media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@app.post("/v1/stream/start")
async def stream_start(req: Request):
    try:
        body = await req.json()
    except Exception:
        body = {}
    _touch_active()
    await asyncio.to_thread(_load)
    s = Stream(body.get("language"), body.get("source", "mic"), body.get("partials", True) is not False)
    STREAMS[s.id] = s
    return {
        "id": s.id,
        "source": s.source,
        "loopback": (s.loop.name if s.loop and not s.loop.err else None),
        "loopback_error": (s.loop.err if s.loop else None),
    }


def _get_stream(sid):
    s = STREAMS.get(sid)
    if not s:
        raise HTTPException(404, "stream not found")
    return s


@app.post("/v1/stream/{sid}/audio")
async def stream_audio(sid: str, req: Request):
    s = _get_stream(sid)
    data = await req.body()
    _touch_active()
    if data:
        s.push(data)
    return s.snapshot()


@app.get("/v1/stream/{sid}")
def stream_poll(sid: str):
    return _get_stream(sid).snapshot()


@app.post("/v1/stream/{sid}/stop")
async def stream_stop(sid: str):
    s = _get_stream(sid)
    t0 = time.time()
    out = await asyncio.to_thread(s.finish)
    log.info("stream %s done in %.3fs (%s): %s", sid[:8], time.time() - t0, s.source, out["text"][:80])
    return out


@app.post("/v1/stream/{sid}/cancel")
def stream_cancel(sid: str):
    s = STREAMS.get(sid)
    if s:
        s.close()
    return {"ok": True}


@app.post("/v1/loopback/start")
@app.post("/v1/loopback/start-cancellable")
def loopback_start():
    _touch_active()
    lb = Loopback()
    lid = uuid.uuid4().hex
    LOOPS[lid] = lb

    def _expire():
        time.sleep(180)
        x = LOOPS.pop(lid, None)
        if x:
            x.close()

    threading.Thread(target=_expire, daemon=True).start()
    return {"id": lid, "device": getattr(lb, "name", None), "error": lb.err}


@app.post("/v1/loopback/{lid}/stop")
def loopback_stop(lid: str):
    lb = LOOPS.get(lid)
    if lb is None:
        raise HTTPException(410, "system recording expired or cancelled")
    lb.close()
    return {"ok": True}


@app.post("/v1/loopback/{lid}/cancel")
def loopback_cancel(lid: str):
    lb = LOOPS.pop(lid, None)
    if lb is not None:
        lb.close()
    return {"ok": True}


@app.post("/v1/shutdown")
def shutdown_server():
    def _bye():
        time.sleep(0.15)
        os._exit(0)

    threading.Thread(target=_bye, daemon=True).start()
    return {"ok": True}


if __name__ == "__main__":
    def _bg():
        try:
            _load()
        except Exception as e:
            log.error("preload failed: %s", e)

    def _idle_reaper():
        while True:
            time.sleep(45)
            if IDLE_EXIT_SEC <= 0:
                continue
            if STREAMS or LOOPS or _download.get("state") == "downloading":
                _touch_active()
                continue
            if _infer_lock.locked() or _model_lock.locked():
                _touch_active()
                continue
            idle = time.monotonic() - _last_active
            if idle >= IDLE_EXIT_SEC:
                log.info("idle %.0fs >= %ds: exiting allde-voice v2", idle, IDLE_EXIT_SEC)
                os._exit(0)

    threading.Thread(target=_bg, daemon=True).start()
    threading.Thread(target=_idle_reaper, daemon=True).start()
    try:
        os.makedirs(HOME_DIR, exist_ok=True)
        open(os.path.join(HOME_DIR, ".started"), "w").close()
        local_fb = os.path.join(os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "AllDe", "hark-asr")
        if os.path.normcase(local_fb) != os.path.normcase(HOME_DIR):
            os.makedirs(local_fb, exist_ok=True)
            open(os.path.join(local_fb, ".started"), "w").close()
    except OSError:
        pass
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
