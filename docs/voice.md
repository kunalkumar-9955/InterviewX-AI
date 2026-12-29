# Real-Time Voice & Speech Guide (Phase 4)

## Overview
Phase 4 extends the Phase 3 Dynamic AI Interview Engine (`apps.interviews`) with real-time voice conversation over Django Channels + Daphne ASGI (`apps.voice`), separating Speech-to-Text (`STTProviderFactory`) and Text-to-Speech (`TTSProviderFactory`) into modular adapters.

---

## Speech Providers & Evaluation Benchmarks

### Speech-to-Text (STT)
| Provider | Key | Mode & Privacy | Observed Benchmark & Trade-offs |
| --- | --- | --- | --- |
| **Local Offline Vosk** (Default) | `local_vosk` | 100% offline CPU streaming (`vosk-model-small-en-us-0.15`) inside Django; **no audio leaves localhost** | Streams real `PartialResult` & `Result` over 16kHz PCM16 WebSocket frames (~`3.2s` cold-load test, ~`100–300ms` streaming updates once cached). Small offline model (~40 MB) can phonetically split uncommon proper nouns (`PostgreSQL`), so the final transcript is preserved verbatim and editable before submit. |
| **Browser Web Speech API** | `browser_web_speech` | Browser-native `SpeechRecognition` normalized via `BrowserSTTAdapter` | Fast English technical punctuation when supported by Chromium/Edge/Chrome; relies on browser vendor speech service and requires `webkitSpeechRecognition` support. |

### Text-to-Speech (TTS)
| Provider | Key | Mode & Privacy | Observed Benchmark & Trade-offs |
| --- | --- | --- | --- |
| **Edge Neural TTS** (Default) | `edge_tts` | Free neural English voices mapped by persona (`en-US-JennyNeural`, `en-US-AriaNeural`, `en-US-GuyNeural`, `en-US-AndrewMultilingualNeural`) | Natural human-like English prosody with exact `WordBoundary` millisecond cues for progressive AI transcript sync (`~2.2s` measured on `en-US-GuyNeural`). Sends **only** AI interviewer prompt text (never candidate audio or PII); cached in bounded LRU memory (`48` entries) for `0ms` replay on **Repeat Question**. |
| **Local Windows SAPI** (Automatic Fallback) | `local_sapi` | 100% offline Windows `System.Speech` RIFF WAV synthesis (`Microsoft Zira Desktop` / `Microsoft David Desktop`) | Guaranteed offline operation (`~937ms` measured); more synthetic voice prosody than neural `edge_tts`; uses proportional word-boundary estimation. |

> **Python 3.15 Compatibility Note**: During dependency evaluation on Python `3.15.2`, `faster-whisper`, `piper-tts`, and `kokoro-onnx` failed wheel resolution (`ResolutionImpossible` for `ctranslate2` / `onnxruntime`), whereas `channels[daphne]`, `edge-tts`, and `vosk` provide native Python `3.15` Windows wheels.

---

## Local Qwen3:4B Performance Considerations
- `qwen3:4b` runs locally on Ollama (`OLLAMA_THINK=False`) at ~`3s–17s` per turn (observed average `~9.5s` in multi-turn Phase 3 benchmarks).
- Because turn inference runs asynchronously on the WebSocket (`asyncio.create_task`), the UI stays responsive, displays `Interviewer Thinking`, preserves audio/transcript state, and supports cancellation via `Stop Audio`, `Pause`, or `End Interview`.

---

## Permissions, Browser Compatibility & Troubleshooting

### Browser Requirements
- Chrome / Microsoft Edge / Chromium (desktop & Android) with `MediaDevices.getUserMedia` and Web Audio API (`AudioContext`).
- Speech recognition uses `local_vosk` (all Web Audio + WebSocket browsers) or `SpeechRecognition` / `webkitSpeechRecognition` when selected.

### Troubleshooting
- **Microphone Denied / Not Found**: Click **Check Mic & Speakers** or allow microphone permission in browser site settings; typed answer fallback (`Your interview answer` + **Submit Answer**) always remains functional.
- **Browser Autoplay Blocked Audio**: Click **Repeat Question** to trigger playback from a direct user gesture.
- **WebSocket Reconnecting**: Temporary drops trigger exponential backoff (`1s`..`8s`); completed candidate answers also fall back automatically to Phase 3 HTTP `/api/v1/interviews/{id}/answer/` so no answer is lost.
- **Offline / Restricted Network**: Set `VOICE_TTS_PROVIDER=local_sapi` and `VOICE_TTS_ALLOW_EXTERNAL_PROVIDER=False` in `backend/.env` for 100% offline voice operation.
