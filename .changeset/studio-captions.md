---
"@js-stack/reel": minor
---

Reel Studio makes captions from speech, on the device (a prototype): **Captions from speech** (the Assets header, or the Ask AI panel) recognizes the speech of a sound or video with a Whisper model run in the browser (transformers.js on ONNX Runtime Web, WebGPU or WebAssembly, in a worker, after a voice detector), lists the words with their times to edit (text, start, end; lines split and joined) and inserts them as code in two styles, a big centered line or word by word. The model downloads once from the model hub and stays in the browser (download progress, a question first on a metered connection, **Delete models**); the sound never leaves the device. Nothing of it loads before Generate captions is pressed.
