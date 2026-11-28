# hark-asr (bundled local speech recognition)

OpenCode's dictation (Chat microphone, collaboration voice, terminal dictation, web remote) talks to
this local OpenAI-compatible faster-whisper service on http://127.0.0.1:8765.

- Shipped as `resources/app/extensions/opencode/runtime/hark-asr`; started hidden through `hark-asr.vbs`.
- First use: the bundled `uv` installs Python 3.11 and the pinned packages (CUDA libraries too when an
  NVIDIA driver is present), and the server downloads faster-whisper-large-v3-turbo (about 1.6 GB,
  ModelScope first, then Hugging Face, resumable) into `%LOCALAPPDATA%\OpenCode\hark-asr\models`.
  Log: `%LOCALAPPDATA%\OpenCode\hark-asr\asr.log`.
- `HARK_ASR_DIR` points OpenCode at a separately installed service instead (a folder with `hark-asr.vbs`).
  `HARK_ASR_MODEL` uses an existing model folder; `HARK_ASR_HOME` moves the data folder;
  `HARK_ASR_DEVICE` = auto | cuda | cpu.
