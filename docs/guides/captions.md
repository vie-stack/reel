# Captions from speech

Reel Studio can turn the speech of a sound or a video into captions, and insert them into the scene
as code. The speech is recognized on your device, in the browser: the sound is never uploaded. This
is a prototype; how to use it is in [the studio guide](studio.md#captions-from-speech). This page
says how it works, what it downloads, how fast and how right it is, and whose work it runs.

## How it works

Nothing of it loads until you press **Generate captions**. Then the studio starts a worker (a
background thread of the page) and, in it:

1. decodes the file's sound and mixes it to one channel at 16 kHz;
2. finds the stretches of speech with a voice detector (Silero VAD, 2 MB), so music and silence
   between them are not read;
3. detects the language from the first stretch, unless you chose one;
4. reads the speech with a Whisper model through transformers.js on ONNX Runtime Web, in windows of
   at most 28 seconds cut at pauses, with the time of every word;
5. groups the words into lines of at most about 32 characters, ending a line at a sentence's end, a
   pause of 0.7 s or 5 s of speech, and keeping a lone last word with the one before it.

The models run on the GPU with WebGPU where the browser has it and the GPU computes in half
precision (`shader-f16`), and on the CPU with WebAssembly (a thread per two cores, at most four) otherwise.
Whisper tiny and base always run on the CPU: there they are as fast as on the GPU (see below), with
a third of the download and less memory.

The models come from the model hub (huggingface.co) the first time a model is used, never from
reel or the studio's site, and stay in the browser's storage, which the studio asks the browser to
keep. **Delete models** in the dialog removes them. On a metered connection the studio asks before
it downloads. The hub's files are served with cross-origin headers, so they download in the online
studio too, whose page is cross-origin isolated (a measured fact: the measurement below runs on the
static build under `/reel-studio/` with its service worker).

## Models

| Model | Download, CPU | Download, GPU | Where it runs |
| --- | --- | --- | --- |
| Whisper tiny | 43 MB | – | CPU |
| Whisper base | 79 MB | – | CPU |
| Whisper small | 251 MB | 412 MB | GPU with half precision, else CPU |
| Whisper large-v3-turbo | 762 MB | 566 MB | GPU with half precision, else CPU |

Each download includes the 2 MB voice detector. The weights are quantized: 8 bits on the CPU (4 for
large-v3-turbo), half precision and 4 bits on the GPU.

## What the studio picks

The model marked *recommended* comes from the measurement below:

| Device | English | Vietnamese, or detect |
| --- | --- | --- |
| Desktop with WebGPU and half precision | small | large-v3-turbo |
| Desktop, CPU only | base | small |
| Phone or tablet (a coarse pointer or a narrow screen) | base | base |

large-v3-turbo is far better at Vietnamese (2 to 5% of words wrong, against 8 to 18% for small)
and still reads 3.5 times faster than real time on the GPU, but it is slower than real time on the
CPU. English is easy for every model but tiny.

## Measurement

Measured on an 8-core laptop (4 fast cores, 4 slower ones, 16 GB) in Chrome 159, in December 2026.

### Desktop, WebGPU

| Model | First load (download) | Load from cache | Speed (× real time) en / vi / vi+music | WER en / vi / vi+music | Word start drift, mean (p90) | Chrome memory growth |
| --- | --- | --- | --- | --- | --- | --- |
| tiny | 15.8 s (121.9 MB) | 0.9 s | 10.4× / 8.8× / 9.6× | 4.3% / 24.0% / 40.3% | 316 ms (425 ms) | 2.1 GB |
| base | 14.4 s (208.4 MB) | 1.2 s | 7.2× / 6.6× / 6.6× | 1.7% / 14.7% / 17.6% | 148 ms (260 ms) | 2.4 GB |
| small | 25.8 s (412.1 MB) | 3.1 s | 4.1× / 3.6× / 3.6× | 0.9% / 7.8% / 11.8% | 161 ms (271 ms) | 3.4 GB |
| large-v3-turbo | 65.5 s (565.8 MB) | 29.4 s | 3.3× / 3.6× / 3.8× | 1.7% / 2.3% / 5.0% | 159 ms (305 ms) | 2.8 GB |

### Desktop, WebAssembly

| Model | First load (download) | Load from cache | Speed (× real time) en / vi / vi+music | WER en / vi / vi+music | Word start drift, mean (p90) | Chrome memory growth |
| --- | --- | --- | --- | --- | --- | --- |
| tiny | 5.8 s (43.1 MB) | 0.7 s | 11.6× / 11.9× / 12.2× | 4.3% / 27.1% / 41.2% | 337 ms (441 ms) | 1.5 GB |
| base | 8.3 s (79.1 MB) | 0.9 s | 7.4× / 7.4× / 7.8× | 1.7% / 14.0% / 21.0% | 154 ms (271 ms) | 1.6 GB |
| small | 13.3 s (251.3 MB) | 1.5 s | 2.8× / 2.9× / 3.0× | 1.7% / 7.8% / 17.6% | 160 ms (260 ms) | 2.7 GB |
| large-v3-turbo | 59.6 s (761.5 MB) | 48.9 s | 0.6× / 0.7× / 0.7× | 1.7% / 3.1% / 5.0% | 160 ms (305 ms) | 3.1 GB |

### Phone-sized stand-in, WebAssembly on 2 threads

| Model | First load (download) | Load from cache | Speed (× real time) en / vi / vi+music | WER en / vi / vi+music | Word start drift, mean (p90) | Chrome memory growth |
| --- | --- | --- | --- | --- | --- | --- |
| tiny | 4.9 s (43.1 MB) | 0.7 s | 10.0× / 10.1× / 10.3× | 4.3% / 27.1% / 41.2% | 337 ms (441 ms) | 1.2 GB |
| base | 6.6 s (79.1 MB) | 0.8 s | 5.5× / 5.6× / 6.0× | 1.7% / 14.0% / 21.0% | 154 ms (271 ms) | 1.6 GB |
| small | 16.5 s (251.3 MB) | 1.4 s | 1.8× / 1.9× / 2.0× | 1.7% / 7.8% / 17.6% | 160 ms (260 ms) | 2.7 GB |
| large-v3-turbo | 47.5 s (761.5 MB) | 39.9 s | 0.4× / 0.4× / 0.4× | 1.7% / 3.1% / 5.0% | 160 ms (305 ms) | 3.9 GB |

The language was detected right in every run (English for en, Vietnamese for vi and vi-music).

Whisper tiny and base were measured on the GPU too, but the studio runs them on the CPU, where they
are as fast or faster with a third of the download. large-v3-turbo's slow load from the cache is
the browser reading 0.6 to 0.8 GB back from its storage and preparing the model again.

How it was measured, and its limits:

- **Clips.** Three clips made for this measurement, so nothing in it belongs to anyone else: an
  English text (36 s), a Vietnamese text (44 s) and another Vietnamese text over synthesized music
  (45 s, the music about 6 dB under the voice). The texts were written for it; the system's speech
  synthesizer read them and gave the start of every word, which is the reference for the drift.
  Synthesized speech is cleaner than a person talking in a room, so real recordings will have more
  errors.
- **Word error rate** compares the recognized words with the text, lowercased and without
  punctuation. A number written as digits ("7" for "seven") counts as an error.
- **Drift** is how far each recognized word's start is from the reference, for words that match.
  About 150 ms of it is constant (the reference marks where the synthesizer starts a word, Whisper
  where its sound is heard), so the spread matters more than the mean.
- **Speed** is the clip's length divided by the time from the decoded sound to the words, the voice
  detector included, with the model already loaded. **First load** is from an empty cache to a model
  ready to run, the download included, on a fast connection; **load from cache** is the next time.
- **Memory** is how much the browser's processes grew at their peak, measured from outside: an
  upper bound, as it counts the memory the GPU driver maps too.
- **Phone-sized** is the same browser at 390×844 with touch and two WebAssembly threads. No real
  phone was reachable for this run, so it is only a stand-in: a phone's cores are slower than this
  laptop's (the browser's own CPU slowdown did not slow the WebAssembly threads, so it was not
  used), and a phone's memory limit, which may stop small and large-v3-turbo, is not part of it.

The numbers, the clips' recipe and the scripts are in
[bench/captions](https://github.com/vie-stack/reel/tree/main/bench/captions):
`node bench/captions/make-clips.mjs && node bench/captions/run.mjs` measures again (macOS, after
`pnpm build:studio:static`).

## Licenses

Captions run software and models made by others, under their own licenses: Whisper (MIT), Silero
VAD (MIT), transformers.js (Apache-2.0) and ONNX Runtime Web (MIT). Their notices are in
[License](../license.md#what-the-studios-captions-run).
