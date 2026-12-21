"""AllDe Voice Engine v2 — Ultra-low-latency Speech-to-Text, Neural VAD & Streaming Neural TTS.
# ALLDE_VOICE_ENGINE_V2
- ASR : Alibaba FunAudioLLM SenseVoiceSmall (int8 ONNX via sherpa-onnx, ~35ms/utterance, zh/en/ja/ko/yue + ITN)
- VAD : Silero Neural VAD (ONNX via sherpa-onnx, rejects keyboard/mouse/fan noise in <1ms)
- TTS : Microsoft Edge Neural Streaming TTS (warm multi-turn WSS pool + 24kHz PCM/MP3 streaming + LRU cache)
Endpoints (100% OpenAI & Hark compatible):
  GET  /health, /v1/models, /v1/voices, /v1/tts
  POST /v1/warm, /v1/audio/transcriptions, /v1/audio/speech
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
import sys
import threading
import time
import urllib.request
import uuid
import wave
from xml.sax.saxutils import escape

import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import PlainTextResponse, StreamingResponse
import uvicorn

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("allde-voice")

ENGINE_VERSION = 2
PORT = int(os.environ.get("HARK_ASR_PORT", "8765"))
SR = 16000
TTS_PCM_SR = 24000
IDLE_EXIT_SEC = int(os.environ.get("HARK_ASR_IDLE_TIMEOUT_SEC", "3600"))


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
_main_loop = None

# Phrase TTS cache: key -> {"mp3": bytes, "pcm": bytes | None} (LRU, max 128 clips)
_tts_cache = collections.OrderedDict()
_tts_cache_lock = threading.Lock()
TTS_CACHE_MAX = 128

TAG_RE = re.compile(r"<\|[^|>]+\|>")
PURE_KANA_HANGUL_RE = re.compile(r"^[\u3040-\u30ff\u31f0-\u31ff\uac00-\ud7af\s。，、.,!?！？…~～\-]+$")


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


def _warm_aux_modules():
    try:
        import av  # noqa: F401
        import edge_tts  # noqa: F401
    except Exception:
        pass
    _schedule_tts_warm()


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

        t0 = time.time()
        threads = max(2, min(8, (os.cpu_count() or 4) // 2))
        rec = sherpa_onnx.OfflineRecognizer.from_sense_voice(
            model=os.path.join(SV_DIR, "model.int8.onnx"),
            tokens=os.path.join(SV_DIR, "tokens.txt"),
            num_threads=threads,
            sample_rate=SR,
            use_itn=True,
            language="",
        )
        # Pre-load reusable Silero VAD session so per-utterance VAD takes <1ms instead of reloading ONNX
        _shared_vad = _new_vad(min_silence=0.26, min_speech=0.11, threshold=0.35)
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
        threading.Thread(target=_warm_aux_modules, daemon=True).start()
        return _asr


def _new_vad(min_silence=0.26, min_speech=0.13, threshold=0.38):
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


def _clean_sensevoice_text(raw: str, lang: str = "") -> str:
    if not raw:
        return ""
    if "<|nospeech|>" in raw.lower():
        return ""
    txt = TAG_RE.sub("", raw).strip()
    if not txt or txt in ("。", "，", ".", ",", "?", "？", "!", "！", "、"):
        return ""
    norm_lang = (lang or "").strip().lower()
    if norm_lang == "zh" and PURE_KANA_HANGUL_RE.match(txt):
        return ""
    return txt


def _recognize_16k(samples: np.ndarray, use_vad_gate: bool = True, lang: str = "") -> str:
    if len(samples) < int(SR * 0.12):
        return ""
    rec = _load()
    speech_audio = samples
    if not use_vad_gate:
        # Fast energy check when frontend VAD already segmented the speech clip
        rms = float(np.sqrt(np.mean(np.square(samples)))) if len(samples) else 0.0
        if rms < 0.0045:
            return ""
    elif _shared_vad is not None:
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
    return _clean_sensevoice_text(raw, lang)


def _join(a, b):
    if not a:
        return b
    if not b:
        return a
    if a[-1].isascii() and a[-1].isalnum() and b[0].isascii() and b[0].isalnum():
        return a + " " + b
    return a + b


# ---------------- Persistent Multi-Turn Edge Neural TTS Warm Pool ----------------

class _Mp3ToPcm24kDecoder:
    """Incremental MP3-to-24kHz-PCM16 decoder (<0.2ms per frame via PyAV C codec)."""

    def __init__(self):
        import av

        self._codec = av.CodecContext.create("mp3", "r")
        self._resampler = av.AudioResampler(format="s16", layout="mono", rate=TTS_PCM_SR)

    def push(self, mp3_chunk: bytes) -> bytes:
        if not mp3_chunk:
            return b""
        out = bytearray()
        for pkt in self._codec.parse(mp3_chunk):
            for frame in self._codec.decode(pkt):
                for rf in self._resampler.resample(frame):
                    out.extend(np.ascontiguousarray(rf.to_ndarray()).tobytes())
        return bytes(out)

    def flush(self) -> bytes:
        out = bytearray()
        try:
            for frame in self._codec.decode(None):
                for rf in self._resampler.resample(frame):
                    out.extend(np.ascontiguousarray(rf.to_ndarray()).tobytes())
            for rf in self._resampler.resample(None):
                out.extend(np.ascontiguousarray(rf.to_ndarray()).tobytes())
        except Exception:
            pass
        return bytes(out)


class _EdgeTtsConn:
    """Single reusable Edge Speech WebSocket connection supporting multiple SSML turns."""

    MAX_IDLE_SEC = 95.0
    MAX_TURNS = 24

    def __init__(self, session, ws):
        self.session = session
        self.ws = ws
        self.last_used = time.monotonic()
        self.turns = 0

    def usable(self) -> bool:
        if self.ws is None or self.ws.closed:
            return False
        if self.turns >= self.MAX_TURNS:
            return False
        if time.monotonic() - self.last_used > self.MAX_IDLE_SEC:
            return False
        return True

    async def close(self):
        ws, self.ws = self.ws, None
        if ws is not None and not ws.closed:
            try:
                await ws.close()
            except Exception:
                pass


class _EdgeTtsWarmPool:
    """Maintains 1-2 pre-connected Edge TTS WebSockets so synthesis skips ~800-1200ms TLS+WSS handshake."""

    POOL_TARGET = 2

    def __init__(self):
        self._session = None
        self._idle = collections.deque()
        self._lock = None
        self._dialing = 0

    def _ensure_lock(self):
        if self._lock is None:
            self._lock = asyncio.Lock()
        return self._lock

    async def _get_session(self):
        import aiohttp

        if self._session is None or self._session.closed:
            timeout = aiohttp.ClientTimeout(total=None, sock_connect=8, sock_read=25)
            self._session = aiohttp.ClientSession(trust_env=True, timeout=timeout)
        return self._session

    async def _dial_one(self) -> _EdgeTtsConn:
        from edge_tts.constants import SEC_MS_GEC_VERSION, WSS_HEADERS, WSS_URL
        from edge_tts.drm import DRM
        from edge_tts.network import SSL_CTX
        from edge_tts.protocol import connect_id, date_to_string

        session = await self._get_session()
        url = (
            f"{WSS_URL}&ConnectionId={connect_id()}"
            f"&Sec-MS-GEC={DRM.generate_sec_ms_gec()}"
            f"&Sec-MS-GEC-Version={SEC_MS_GEC_VERSION}"
        )
        try:
            ws = await session.ws_connect(
                url,
                compress=15,
                headers=DRM.headers_with_muid(WSS_HEADERS),
                ssl=SSL_CTX,
                heartbeat=22.0,
            )
        except Exception as e:
            if getattr(e, "status", None) == 403:
                DRM.handle_client_response_error(e)
                url2 = (
                    f"{WSS_URL}&ConnectionId={connect_id()}"
                    f"&Sec-MS-GEC={DRM.generate_sec_ms_gec()}"
                    f"&Sec-MS-GEC-Version={SEC_MS_GEC_VERSION}"
                )
                ws = await session.ws_connect(
                    url2,
                    compress=15,
                    headers=DRM.headers_with_muid(WSS_HEADERS),
                    ssl=SSL_CTX,
                    heartbeat=22.0,
                )
            else:
                raise
        await ws.send_str(
            f"X-Timestamp:{date_to_string()}\r\n"
            "Content-Type:application/json; charset=utf-8\r\n"
            "Path:speech.config\r\n\r\n"
            '{"context":{"synthesis":{"audio":{"metadataoptions":{'
            '"sentenceBoundaryEnabled":"true","wordBoundaryEnabled":"false"'
            '},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}\r\n'
        )
        return _EdgeTtsConn(session, ws)

    async def warm(self, target: int = 1):
        want = max(1, min(self.POOL_TARGET, target))
        async with self._ensure_lock():
            fresh = collections.deque()
            while self._idle:
                c = self._idle.popleft()
                if c.usable():
                    fresh.append(c)
                else:
                    asyncio.create_task(c.close())
            self._idle = fresh
            deficit = want - (len(self._idle) + self._dialing)
            if deficit <= 0:
                return
            self._dialing += deficit

        async def _fill():
            try:
                conn = await self._dial_one()
                async with self._ensure_lock():
                    if len(self._idle) < self.POOL_TARGET:
                        self._idle.append(conn)
                    else:
                        await conn.close()
            except Exception as e:
                log.debug("tts warm dial skipped: %s", e)
            finally:
                async with self._ensure_lock():
                    self._dialing = max(0, self._dialing - 1)

        for _ in range(deficit):
            asyncio.create_task(_fill())

    async def acquire(self) -> tuple[_EdgeTtsConn, bool]:
        async with self._ensure_lock():
            while self._idle:
                c = self._idle.popleft()
                if c.usable():
                    # Keep 1 spare warm socket ready for next clause prefetch
                    if len(self._idle) + self._dialing == 0:
                        asyncio.create_task(self.warm(1))
                    return c, True
                asyncio.create_task(c.close())
        conn = await self._dial_one()
        asyncio.create_task(self.warm(1))
        return conn, False

    async def release(self, conn: _EdgeTtsConn, ok: bool):
        if not ok or not conn.usable():
            await conn.close()
            asyncio.create_task(self.warm(1))
            return
        conn.last_used = time.monotonic()
        async with self._ensure_lock():
            if len(self._idle) < self.POOL_TARGET:
                self._idle.append(conn)
            else:
                await conn.close()


_tts_pool = _EdgeTtsWarmPool()


def _schedule_tts_warm(target: int = 1):
    loop = _main_loop
    if loop is not None and loop.is_running():
        try:
            loop.call_soon_threadsafe(lambda: asyncio.create_task(_tts_pool.warm(target)))
        except Exception:
            pass


async def _stream_mp3_via_pool(text: str, voice: str, rate: str):
    import aiohttp
    import edge_tts
    from edge_tts.config import TTSConfig
    from edge_tts.protocol import connect_id, date_to_string, get_headers_and_data, mkssml, ssml_headers_plus_data
    from edge_tts.text import remove_incompatible_characters, split_text_by_byte_length

    cfg = TTSConfig(voice, rate, "+0%", "+0Hz", "SentenceBoundary")
    segments = list(split_text_by_byte_length(escape(remove_incompatible_characters(text)), 4096))
    if not segments:
        return

    for seg in segments:
        for attempt in range(2):
            conn = None
            from_pool = False
            got_audio = False
            turn_done = False
            try:
                conn, from_pool = await _tts_pool.acquire()
                conn.turns += 1
                await conn.ws.send_str(ssml_headers_plus_data(connect_id(), date_to_string(), mkssml(cfg, seg)))
                async for msg in conn.ws:
                    if msg.type == aiohttp.WSMsgType.TEXT:
                        raw = msg.data.encode("utf-8")
                        params, _ = get_headers_and_data(raw, raw.find(b"\r\n\r\n"))
                        if params.get(b"Path") == b"turn.end":
                            turn_done = True
                            break
                    elif msg.type == aiohttp.WSMsgType.BINARY and len(msg.data) >= 2:
                        hlen = int.from_bytes(msg.data[:2], "big")
                        if hlen <= len(msg.data):
                            params, data = get_headers_and_data(msg.data, hlen)
                            if params.get(b"Path") == b"audio" and data:
                                got_audio = True
                                yield data
                    elif msg.type in (aiohttp.WSMsgType.ERROR, aiohttp.WSMsgType.CLOSED, aiohttp.WSMsgType.CLOSE):
                        break
                await _tts_pool.release(conn, ok=(turn_done and got_audio))
                conn = None
                if got_audio and turn_done:
                    break
                if got_audio:
                    return
                if not from_pool:
                    break
            except Exception as e:
                if conn is not None:
                    await _tts_pool.release(conn, ok=False)
                if got_audio or attempt == 1:
                    log.warning("pooled edge-tts attempt %d error: %s", attempt + 1, e)
                    break
        else:
            got_audio = False

        if not got_audio:
            comm = edge_tts.Communicate(seg.decode("utf-8", "ignore"), voice, rate=rate)
            async for item in comm.stream():
                if item.get("type") == "audio" and item.get("data"):
                    yield item["data"]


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
        self.lang = lang or ""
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
        self.vad = _new_vad(min_silence=0.26, min_speech=0.11, threshold=0.35)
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
            text = _recognize_16k(samples, use_vad_gate=False, lang=self.lang)
            if text:
                with self.lock:
                    self.committed = _join(self.committed, text)
                    self.partial = ""
                changed = True
        if not final and self.partials and self.vad.is_speech_detected():
            now = time.monotonic()
            if now - self.last_partial_at >= 0.18:
                self.last_partial_at = now
                cur_samples = np.array(self.vad.current_segment.samples, dtype=np.float32)
                if len(cur_samples) >= int(SR * 0.20):
                    ptext = _recognize_16k(cur_samples, use_vad_gate=False, lang=self.lang)
                    with self.lock:
                        self.partial = ptext
                    changed = True
        return changed

    def _run(self):
        while self.alive:
            try:
                if not self._step(final=False):
                    time.sleep(0.025)
            except Exception as e:
                log.warning("stream step error: %s", e)
                time.sleep(0.15)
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
        if not self.committed and not self.partial:
            if self.source == "system" and self.loop is not None:
                self.loop.close()
                n = max(1, int(min(180.0, (self.loop.t_closed or time.monotonic()) - self.loop.t_open) * SR))
                sys_samples = self.loop.timeline(self.loop.t_open, n)
                fallback = _recognize_16k(sys_samples, use_vad_gate=True, lang=self.lang)
                if fallback:
                    with self.lock:
                        self.committed = fallback
            elif len(self.mic) >= int(SR * 0.15):
                all_samples = self._slice_mixed(0, len(self.mic))
                fallback = _recognize_16k(all_samples, use_vad_gate=False, lang=self.lang)
                if fallback:
                    with self.lock:
                        self.committed = fallback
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


@app.on_event("startup")
async def _on_startup():
    global _main_loop
    _main_loop = asyncio.get_running_loop()
    asyncio.create_task(_tts_pool.warm(1))


@app.get("/health")
def health(touch: int = Query(0)):
    if touch:
        _touch_active()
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


@app.post("/v1/warm")
async def warm_voice(req: Request):
    _touch_active()
    try:
        body = await req.json()
    except Exception:
        body = {}
    if _asr is None:
        threading.Thread(target=lambda: _load(), daemon=True).start()
    if body.get("tts", True) is not False:
        await _tts_pool.warm(2)
    return {"ok": True, "loaded": _asr is not None}


@app.get("/v1/models")
def models():
    return {
        "object": "list",
        "data": [
            {"id": "sensevoice-small", "object": "model"},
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
    skip_vad: str = Form(None),
    prewarm_tts: str = Form(None),
):
    _touch_active()
    if prewarm_tts != "0":
        asyncio.create_task(_tts_pool.warm(2))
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

    use_vad = str(skip_vad or "").strip().lower() not in ("1", "true", "yes")
    text = await asyncio.to_thread(_recognize_16k, samples, use_vad, language or "")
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
        r = "+10%"
    return v, r


async def _synthesize_tts_stream(text: str, voice: str, rate: str, want_pcm: bool = False):
    cache_key = f"{voice}|{rate}|{text}" if len(text) <= 140 else None
    if cache_key:
        with _tts_cache_lock:
            cached = _tts_cache.get(cache_key)
            if cached:
                _tts_cache.move_to_end(cache_key)
                if want_pcm:
                    pcm_bytes = cached.get("pcm")
                    if pcm_bytes is None:
                        dec = _Mp3ToPcm24kDecoder()
                        pcm_bytes = dec.push(cached["mp3"]) + dec.flush()
                        cached["pcm"] = pcm_bytes
                    if pcm_bytes:
                        yield pcm_bytes
                        return
                else:
                    yield cached["mp3"]
                    return

    mp3_buf = bytearray() if cache_key else None
    pcm_buf = bytearray() if (cache_key and want_pcm) else None
    decoder = _Mp3ToPcm24kDecoder() if want_pcm else None

    async for chunk in _stream_mp3_via_pool(text, voice, rate):
        if mp3_buf is not None:
            mp3_buf.extend(chunk)
        if decoder is not None:
            pcm_chunk = decoder.push(chunk)
            if pcm_chunk:
                if pcm_buf is not None:
                    pcm_buf.extend(pcm_chunk)
                yield pcm_chunk
        else:
            yield chunk

    if decoder is not None:
        tail_pcm = decoder.flush()
        if tail_pcm:
            if pcm_buf is not None:
                pcm_buf.extend(tail_pcm)
            yield tail_pcm

    if cache_key and mp3_buf:
        with _tts_cache_lock:
            _tts_cache[cache_key] = {
                "mp3": bytes(mp3_buf),
                "pcm": bytes(pcm_buf) if pcm_buf is not None else None,
            }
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
    fmt = str(body.get("response_format") or body.get("format") or "mp3").strip().lower()
    want_pcm = fmt == "pcm"
    voice, rate = _pick_voice_and_rate(text, body.get("voice"), body.get("speed"), body.get("rate"))

    t0 = time.time()
    gen = _synthesize_tts_stream(text, voice, rate, want_pcm=want_pcm)
    try:
        first = await gen.__anext__()
    except StopAsyncIteration:
        raise HTTPException(502, "empty tts output")
    except Exception as e:
        log.warning("edge-tts failed: %s", e)
        raise HTTPException(502, f"tts failed: {e}")

    ttfb_ms = round((time.time() - t0) * 1000)
    log.info("tts %s ttfb=%dms (%d chars): %s", "pcm24k" if want_pcm else "mp3", ttfb_ms, len(text), text[:48])

    async def chained():
        yield first
        async for chunk in gen:
            yield chunk

    media = f"audio/pcm;rate={TTS_PCM_SR}" if want_pcm else "audio/mpeg"
    return StreamingResponse(
        chained(),
        media_type=media,
        headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no", "X-Sample-Rate": str(TTS_PCM_SR)},
    )


@app.get("/v1/tts")
async def get_tts(text: str = Query(...), voice: str = Query(""), rate: str = Query(""), format: str = Query("mp3")):
    _touch_active()
    clean = text.strip()[:1200]
    if not clean:
        raise HTTPException(400, "empty text")
    want_pcm = format.strip().lower() == "pcm"
    v, r = _pick_voice_and_rate(clean, voice, None, rate)
    gen = _synthesize_tts_stream(clean, v, r, want_pcm=want_pcm)
    try:
        first = await gen.__anext__()
    except Exception as e:
        raise HTTPException(502, f"tts failed: {e}")

    async def chained():
        yield first
        async for chunk in gen:
            yield chunk

    media = f"audio/pcm;rate={TTS_PCM_SR}" if want_pcm else "audio/mpeg"
    return StreamingResponse(chained(), media_type=media, headers={"Cache-Control": "no-store"})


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
