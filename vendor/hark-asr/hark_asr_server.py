"""Local OpenAI-compatible speech-to-text server (faster-whisper).
POST /v1/audio/transcriptions  (multipart: file, model?, language?, prompt?, response_format?)
GET  /health, /v1/models
Env: HARK_ASR_PORT (8765), HARK_ASR_MODEL (large-v3-turbo), HARK_ASR_DEVICE (auto|cuda|cpu)
"""
import os, sys, glob, io, time, threading, tempfile, logging

# make pip-installed CUDA DLLs (nvidia-cublas-cu12 / nvidia-cudnn-cu12) visible on Windows
# (uv run --with puts them in an overlay environment, so look on every sys.path entry)
_nv_dirs = []
for _sp in [os.path.join(sys.prefix, "Lib", "site-packages")] + list(sys.path):
    for _d in glob.glob(os.path.join(_sp, "nvidia", "*", "bin")):
        if _d not in _nv_dirs:
            _nv_dirs.append(_d)
for d in _nv_dirs:
    try:
        os.add_dll_directory(d)
    except Exception:
        pass
    os.environ["PATH"] = d + os.pathsep + os.environ.get("PATH", "")

from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.responses import JSONResponse, PlainTextResponse
import uvicorn

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger("hark-asr")

PORT = int(os.environ.get("HARK_ASR_PORT", "8765"))
# OpenCode: with no HARK_ASR_MODEL the model lives in the user's profile and is
# downloaded once (ModelScope mirror first, then Hugging Face), resumable.
HOME_DIR = os.environ.get("HARK_ASR_HOME") or os.path.join(
    os.environ.get("LOCALAPPDATA") or os.path.expanduser("~"), "OpenCode", "hark-asr")
DEFAULT_MODEL_DIR = os.path.join(HOME_DIR, "models", "faster-whisper-large-v3-turbo")
MODEL_NAME = os.environ.get("HARK_ASR_MODEL") or DEFAULT_MODEL_DIR
MODEL_FILES = ["config.json", "preprocessor_config.json", "tokenizer.json", "vocabulary.json", "model.bin"]
MODEL_SOURCES = [
    "https://www.modelscope.cn/models/pengzhendong/faster-whisper-large-v3-turbo/resolve/master/",
    "https://huggingface.co/mobiuslabsgmbh/faster-whisper-large-v3-turbo/resolve/main/",
]
_download = {}  # {"state": "downloading"|"failed", "done": bytes, "total": bytes, "error": str}
DEVICE = os.environ.get("HARK_ASR_DEVICE", "auto")
ZH_PROMPT = "以下是普通话的句子，使用简体中文和标点符号。"

_model = None
_model_lock = threading.Lock()
_infer_lock = threading.Lock()
_model_info = {}
_last_active = time.monotonic()
IDLE_EXIT_SEC = int(os.environ.get("HARK_ASR_IDLE_TIMEOUT_SEC", "300"))

def _touch_active():
    global _last_active
    _last_active = time.monotonic()


def _model_present(d):
    return all(os.path.isfile(os.path.join(d, f)) and os.path.getsize(os.path.join(d, f)) > 0 for f in MODEL_FILES)


def _remote_size(url):
    import urllib.request
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": "opencode-hark-asr"})
    with urllib.request.urlopen(req, timeout=30) as r:
        n = int(r.headers.get("Content-Length") or 0)
    if n:
        return n
    # Some mirrors answer HEAD without a length; a one-byte range reveals the total.
    req = urllib.request.Request(url, headers={"User-Agent": "opencode-hark-asr", "Range": "bytes=0-0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        total = (r.headers.get("Content-Range") or "").rpartition("/")[2]
        return int(total) if total.isdigit() else 0


def _ensure_model():
    """Download the default model into HOME_DIR when it is missing. Resumes partial files."""
    if MODEL_NAME != DEFAULT_MODEL_DIR or _model_present(DEFAULT_MODEL_DIR):
        return
    import urllib.request
    os.makedirs(DEFAULT_MODEL_DIR, exist_ok=True)
    last = None
    for base in MODEL_SOURCES:
        try:
            sizes = {f: _remote_size(base + f) for f in MODEL_FILES}
            _download.update(state="downloading", source=base, total=sum(sizes.values()), done=0, error=None)
            done_before = 0
            for f in MODEL_FILES:
                final = os.path.join(DEFAULT_MODEL_DIR, f)
                if os.path.isfile(final) and (not sizes[f] or os.path.getsize(final) == sizes[f]):
                    done_before += os.path.getsize(final)
                    _download["done"] = done_before
                    continue
                part = final + ".part"
                have = os.path.getsize(part) if os.path.isfile(part) else 0
                headers = {"User-Agent": "opencode-hark-asr"}
                if have:
                    headers["Range"] = f"bytes={have}-"
                req = urllib.request.Request(base + f, headers=headers)
                with urllib.request.urlopen(req, timeout=60) as r:
                    if have and r.status != 206:
                        have = 0  # server ignored Range: start over
                    with open(part, "ab" if have else "wb") as out:
                        while True:
                            chunk = r.read(1 << 20)
                            if not chunk:
                                break
                            out.write(chunk)
                            have += len(chunk)
                            _download["done"] = done_before + have
                if sizes[f] and os.path.getsize(part) != sizes[f]:
                    raise IOError(f"{f}: incomplete download")
                os.replace(part, final)
                done_before += os.path.getsize(final)
            _download.update(state="done", done=_download.get("total", 0))
            log.info("model downloaded from %s", base)
            return
        except Exception as e:  # try the next mirror
            last = e
            log.warning("model download from %s failed: %s", base, e)
    _download.update(state="failed", error=str(last))
    raise RuntimeError(f"model download failed: {last}")


def _load():
    global _model
    _touch_active()
    if _model is not None:
        return _model
    with _model_lock:
        if _model is not None:
            return _model
        from faster_whisper import WhisperModel
        tries = []
        if DEVICE in ("auto", "cuda"):
            tries.append(("cuda", "float16"))
            tries.append(("cuda", "int8_float16"))
        if DEVICE in ("auto", "cpu"):
            tries.append(("cpu", "int8"))
        last = None
        for dev, ct in tries:
            try:
                t0 = time.time()
                m = WhisperModel(MODEL_NAME, device=dev, compute_type=ct)
                # warm-up forces CUDA libs to load now instead of on first request
                import numpy as np
                list(m.transcribe(np.zeros(16000, dtype="float32"), language="zh")[0])
                _model_info.update(device=dev, compute_type=ct, model=MODEL_NAME, load_sec=round(time.time() - t0, 1))
                log.info("model ready: %s", _model_info)
                _model = m
                return m
            except Exception as e:  # try next backend
                last = e
                log.warning("load %s/%s failed: %s", dev, ct, e)
        raise RuntimeError(f"cannot load model: {last}")


app = FastAPI(title="hark-asr")


@app.get("/health")
def health():
    info = {"ok": True, "loaded": _model is not None, **_model_info}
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
    return {"object": "list", "data": [{"id": MODEL_NAME, "object": "model"}, {"id": "whisper-1", "object": "model"}]}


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
        lb.close()  # freeze audio before decoding, loading the model or waiting for inference
    system_only = lb is not None and source == "system"
    data = await file.read() if file is not None and not system_only else b""
    if not data and not system_only:
        raise HTTPException(400, "empty audio")
    lang = (language or "").strip().lower() or None
    if lang in ("auto", "none"):
        lang = None
    if lang and "-" in lang:
        lang = lang.split("-")[0]
    init_prompt = prompt or (ZH_PROMPT if lang in (None, "zh") else None)
    path = None
    try:
        t0 = time.time()
        if system_only:
            n = max(1, int(min(180.0, lb.t_closed - lb.t_open) * SR))
            audio_in = lb.timeline(lb.t_open, n)
        else:
            suffix = os.path.splitext(file.filename or "")[1] or ".bin"
            with tempfile.NamedTemporaryFile(delete=False, suffix=suffix) as f:
                path = f.name
                f.write(data)
            audio_in = path
            if lb is not None:
                from faster_whisper.audio import decode_audio
                mic = decode_audio(path, sampling_rate=16000)
                audio_in = np.clip(mic + lb.timeline(lb.t_open, len(mic)), -1.0, 1.0)
        m = _load()
        with _infer_lock:
            segs, info = m.transcribe(
                audio_in, language=lang, initial_prompt=init_prompt, vad_filter=True,
                beam_size=5, temperature=temperature or 0.0, condition_on_previous_text=False,
            )
            segs = list(segs)
        text = "".join(s.text for s in segs).strip()
        dur = round(time.time() - t0, 2)
        log.info("transcribed %d bytes (%s, %.1fs audio) in %.2fs: %s", len(data), info.language, info.duration, dur, text[:80])
    finally:
        if path is not None:
            try:
                os.unlink(path)
            except OSError:
                pass
    if response_format == "text":
        return PlainTextResponse(text)
    if response_format == "verbose_json":
        return {"text": text, "language": info.language, "duration": info.duration,
                "segments": [{"start": s.start, "end": s.end, "text": s.text} for s in segs]}
    return {"text": text}


# ---- Hark streaming dictation + system-audio (WASAPI loopback) support ----
import uuid, numpy as np
from fastapi import Request

SR = 16000
HALLU = ("谢谢观看", "请不吝点赞", "字幕由", "订阅", "明镜", "感谢观看", "Thank you for watching")


def _resample(x, sr):
    if sr == SR or len(x) == 0:
        return x.astype(np.float32)
    n = int(round(len(x) * SR / sr))
    return np.interp(np.linspace(0, len(x), n, endpoint=False), np.arange(len(x)), x).astype(np.float32)


class Loopback:
    """Captures what the PC is playing (default speakers) via WASAPI loopback."""

    def __init__(self):
        self.chunks = []  # (arrival_monotonic, float32 mono @16k)
        self.lock = threading.Lock()
        self.err = None
        self.t_open = time.monotonic()
        self.t_closed = None
        self.close_lock = threading.Lock()  # not the callback/chunks lock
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

            self.stream = self.pa.open(format=pa.paFloat32, channels=ch, rate=sr, input=True,
                                       input_device_index=spk["index"], frames_per_buffer=int(sr * 0.05), stream_callback=cb)
            self.stream.start_stream()
            log.info("loopback capture on: %s (%d Hz, %d ch)", self.name, sr, ch)
        except Exception as e:
            self.err = str(e)
            log.warning("loopback capture failed: %s", e)

    def timeline(self, t_base, n):
        """Return n samples starting at monotonic time t_base (silence where nothing played)."""
        out = np.zeros(n, dtype=np.float32)
        with self.lock:
            chunks = list(self.chunks)
        for t, a in chunks:
            end = int(round((t - t_base) * SR))
            st = end - len(a)
            if end <= 0 or st >= n:
                continue
            s0, s1 = max(st, 0), min(end, n)
            out[s0:s1] = a[s0 - st:s1 - st]
        return out

    def close(self):
        with self.close_lock:
            if self.t_closed is not None:
                return
            self.t_closed = time.monotonic()
            stream = getattr(self, "stream", None)
            if stream is not None:
                try:
                    stream.stop_stream()
                except Exception:
                    pass
                try:
                    stream.close()
                except Exception:
                    pass
            if getattr(self, "pa", None) is not None:
                try:
                    self.pa.terminate()
                except Exception:
                    pass


def _clean_lang(lang):
    lang = (lang or "").strip().lower() or None
    if lang in ("auto", "none"):
        return None
    if lang and "-" in lang:
        lang = lang.split("-")[0]
    return lang


def _whisper(audio, lang, beam, prompt_tail=""):
    m = _load()
    prompt = (ZH_PROMPT if lang in (None, "zh") else "") + prompt_tail[-60:]
    with _infer_lock:
        segs, info = m.transcribe(audio, language=lang, initial_prompt=prompt or None, vad_filter=False,
                                  beam_size=beam, temperature=0.0, condition_on_previous_text=False,
                                  without_timestamps=True, no_speech_threshold=0.6)
        text = "".join(s.text for s in segs).strip()
    if any(h in text for h in HALLU) and len(text) < 30:
        return ""
    return text


def _join(a, b):
    if not a:
        return b
    if not b:
        return a
    if a[-1].isascii() and a[-1].isalnum() and b[0].isascii() and b[0].isalnum():
        return a + " " + b
    return a + b


class Stream:
    def __init__(self, lang, source, partials=True):
        self.id = uuid.uuid4().hex
        self.lang = _clean_lang(lang)
        self.source = source if source in ("mic", "mix", "system") else "mic"
        self.mic = np.zeros(0, dtype=np.float32)
        self.t_mic0 = None
        self.seg = 0               # start of current (unfinalized) segment, in samples
        self.committed = ""
        self.partial = ""
        self.last_partial_n = 0
        self.partials = partials
        self.lock = threading.Lock()
        self.alive = True
        self.touched = time.monotonic()
        self.loop = Loopback() if self.source != "mic" else None
        self.worker = threading.Thread(target=self._run, daemon=True)
        self.worker.start()

    def push(self, pcm16):
        a = np.frombuffer(pcm16, dtype=np.int16).astype(np.float32) / 32768.0
        now = time.monotonic()
        with self.lock:
            if self.t_mic0 is None:
                self.t_mic0 = now - len(a) / SR
            self.mic = np.concatenate([self.mic, a])
            self.touched = now

    def _audio(self, s0, s1):
        with self.lock:
            mic = self.mic[s0:s1].copy()
            t0 = self.t_mic0
        if self.source == "mic" or self.loop is None or t0 is None:
            return mic
        sysa = self.loop.timeline(t0 + s0 / SR, len(mic))
        if self.source == "system":
            return sysa
        return np.clip(mic + sysa, -1.0, 1.0)

    @staticmethod
    def _speech_frames(a):
        f = int(SR * 0.03)
        n = len(a) // f
        if n == 0:
            return np.zeros(0, dtype=bool)
        rms = np.sqrt(np.mean(a[:n * f].reshape(n, f) ** 2, axis=1) + 1e-12)
        floor = np.percentile(rms, 20) if n >= 10 else rms.min()
        thr = max(0.012, floor * 3.0)
        return rms > thr

    def _step(self, final=False):
        with self.lock:
            total = len(self.mic)
        s0 = self.seg
        if total - s0 < int(SR * 0.3):
            return False
        a = self._audio(s0, total)
        sp = self._speech_frames(a)
        f = int(SR * 0.03)
        if not sp.any():
            if total - s0 > SR * 3:   # long silence: drop it
                self.seg = total - SR
                self.last_partial_n = 0
            return False
        last = int(np.nonzero(sp)[0][-1])
        trailing_sil = (len(sp) - 1 - last) * f / SR
        seg_len = (total - s0) / SR
        SIL = 0.4
        if final or (trailing_sil >= SIL and seg_len >= 0.6) or seg_len >= 7:
            if final:
                cut = total
            elif trailing_sil >= SIL:
                cut = s0 + min(total - s0, (last + 1) * f + int(SR * 0.2))
            else:  # long run-on speech: cut at the quietest moment of the last 2.5 s
                fr = np.sqrt(np.mean(a[:len(a) // f * f].reshape(-1, f) ** 2, axis=1))
                lo = max(int(len(fr) - 2.5 / 0.03), int(len(fr) * 0.4))
                q = lo + int(np.argmin(fr[lo:]))
                cut = s0 + (q + 1) * f
            text = _whisper(self._audio(s0, cut), self.lang, 3, self.committed)
            with self.lock:
                self.committed = _join(self.committed, text)
                self.partial = ""
                self.seg = cut
                self.last_partial_n = 0
            return True
        if self.partials and total - s0 - self.last_partial_n >= int(SR * 0.35):
            self.last_partial_n = total - s0
            text = _whisper(a, self.lang, 1, self.committed)
            with self.lock:
                self.partial = text
            return True
        return False

    def _run(self):
        while self.alive:
            try:
                if not self._step():
                    time.sleep(0.05)
            except Exception as e:
                log.warning("stream step failed: %s", e)
                time.sleep(0.3)
            if time.monotonic() - self.touched > 120:
                log.info("stream %s idle, closing", self.id)
                self.close()

    def snapshot(self):
        with self.lock:
            return {"text": _join(self.committed, self.partial), "committed": self.committed, "partial": self.partial}

    def finish(self):
        self.alive = False
        self.worker.join(timeout=5)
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


@app.post("/v1/stream/start")
async def stream_start(req: Request):
    try:
        body = await req.json()
    except Exception:
        body = {}
    _touch_active()
    _load()
    s = Stream(body.get("language"), body.get("source", "mic"), body.get("partials", True) is not False)
    STREAMS[s.id] = s
    return {"id": s.id, "source": s.source, "loopback": (s.loop.name if s.loop and not s.loop.err else None),
            "loopback_error": (s.loop.err if s.loop else None)}


def _get(sid):
    s = STREAMS.get(sid)
    if not s:
        raise HTTPException(404, "stream not found")
    return s


@app.post("/v1/stream/{sid}/audio")
async def stream_audio(sid: str, req: Request):
    s = _get(sid)
    data = await req.body()
    _touch_active()
    if data:
        s.push(data)
    return s.snapshot()


@app.get("/v1/stream/{sid}")
def stream_poll(sid: str):
    return _get(sid).snapshot()


@app.post("/v1/stream/{sid}/stop")
def stream_stop(sid: str):
    s = _get(sid)
    t0 = time.time()
    out = s.finish()
    log.info("stream %s done in %.2fs (%s): %s", sid[:8], time.time() - t0, s.source, out["text"][:80])
    return out


@app.post("/v1/stream/{sid}/cancel")
def stream_cancel(sid: str):
    s = STREAMS.get(sid)
    if s:
        s.close()
    return {"ok": True}


# one-shot uploads (web page) can also include what the PC played during the recording
LOOPS = {}


@app.post("/v1/loopback/start")
@app.post("/v1/loopback/start-cancellable")
def loopback_start():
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
    # Stop the device now; keep only the frozen samples for the following transcription.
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
# ---- end streaming ----


if __name__ == "__main__":
    def _bg():
        try:
            _ensure_model()
            if os.environ.get("HARK_ASR_PRELOAD") == "1":
                _load()
        except Exception as e:
            log.error("preload failed: %s", e)
    def _idle_reaper():
        global _model
        import gc
        while True:
            time.sleep(30)
            if IDLE_EXIT_SEC <= 0:
                continue
            if STREAMS or LOOPS or _download.get("state") == "downloading":
                _touch_active()
                continue
            if _infer_lock.locked() or _model_lock.locked():
                _touch_active()
                continue
            idle = time.monotonic() - _last_active
            if _model is not None and idle >= max(60, IDLE_EXIT_SEC * 0.6):
                with _model_lock:
                    if _model is not None and (time.monotonic() - _last_active) >= max(60, IDLE_EXIT_SEC * 0.6):
                        log.info("idle %.0fs: unloading whisper model from memory", idle)
                        _model = None
                        gc.collect()
            if idle >= IDLE_EXIT_SEC:
                log.info("idle %.0fs >= %ds: exiting hark-asr to free memory", idle, IDLE_EXIT_SEC)
                os._exit(0)
    threading.Thread(target=_bg, daemon=True).start()
    threading.Thread(target=_idle_reaper, daemon=True).start()
    try:  # tells start-asr.cmd that packages are in place, so a later stop is not retried
        os.makedirs(HOME_DIR, exist_ok=True)
        open(os.path.join(HOME_DIR, ".started"), "w").close()
    except OSError:
        pass
    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")
