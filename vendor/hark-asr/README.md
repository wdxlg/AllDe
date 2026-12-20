# allde-voice v2 (SenseVoiceSmall + Silero VAD + Edge Neural TTS)

AllDe's unified voice service (Chat microphone, FloatBall Live Voice & dictation, Collaboration voice, Web Remote) runs on `http://127.0.0.1:8765`:

- **ASR (`POST /v1/audio/transcriptions` & `/v1/stream/*`)**: Alibaba FunAudioLLM `SenseVoiceSmall` (int8 ONNX via `sherpa-onnx`, ~228 MB, ~35 ms inference, native `zh/en/ja/ko/yue` bilingual code-switching + ITN punctuation, zero Whisper hallucinations).
- **Neural VAD**: `Silero VAD` (ONNX via `sherpa-onnx`, filters keyboard/mouse/ambient noise in <1 ms).
- **Neural TTS (`POST /v1/audio/speech` & `GET /v1/tts`)**: Streaming Microsoft Edge Neural voices (`zh-CN-XiaoxiaoNeural`, `zh-CN-YunxiNeural`, `zh-CN-XiaoyiNeural`, `zh-CN-YunjianNeural`, `en-US-AvaMultilingualNeural`) with in-memory phrase cache.
