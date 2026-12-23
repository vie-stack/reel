# Captions measurement: results

The studio's captions from speech (Whisper through transformers.js on ONNX Runtime Web, in the
browser), measured on three clips of our own with `run.mjs` on the static studio under
`/reel-studio/`, as it is served online. Setup and commands: [README.md](README.md). Every run's
words, spans and timings: `results.json`.

Machine: Apple M2, 8 cores, 16 GB; Chrome/159.0.8154.110.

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

## What it says

- **Vietnamese needs a large model.** tiny gets a quarter of the Vietnamese words wrong (40% over
  music), base 14 to 21%, small 8 to 18%, large-v3-turbo 2 to 5%. English is right with every model
  but tiny (1 to 2% wrong, mostly "7" for "seven").
- **On the GPU large-v3-turbo is still fast**: 3.3 to 3.8 times faster than real time, about as fast
  as small, with 566 MB to download once. On the CPU it is slower than real time (0.6 to 0.7×), so
  without a GPU small is the best Vietnamese choice (2.8 to 3.0×).
- **tiny and base are no faster on the GPU** than on the CPU (11.6× and 7.4× on the CPU against
  10.4× and 7.2× on the GPU) and download three times as much there (fp32 encoders), so the studio
  runs them on the CPU.
- **Four WebAssembly threads beat seven** on this 8-core laptop (4 fast cores and 4 slow ones):
  base read 5.7× real time on 7 threads and 7.4× on 4, small 2.4× and 2.8×. The studio uses half the
  cores, at most 4.
- **Word times are good enough for word-by-word captions**: about 150 ms after the reference with
  base and up (90% of words within 200 to 310 ms), most of which is a constant offset between where
  the synthesizer marks a word and where its sound starts; tiny drifts twice as much.
- **The voice detector keeps music out**: over music no model wrote words where only music played;
  the errors there are words of the speech misheard.
- **Language detection** was right in every run.
- **Downloads work on the online studio's isolated page**: the page is cross-origin isolated by its
  service worker (COEP `require-corp`), and the model hub's files come with CORS headers, so they
  download and cache as on any page.

## Recommended model

| Device | English | Vietnamese, or detect |
| --- | --- | --- |
| Desktop with WebGPU and half precision | small (412 MB, 4×, 1% wrong) | large-v3-turbo (566 MB, 3.5×, 2 to 5% wrong) |
| Desktop, CPU only | base (79 MB, 7×, 2% wrong) | small (251 MB, 3×, 8 to 18% wrong) |
| Phone or tablet | base (79 MB) | base (79 MB) |

This is what the studio marks *recommended* (`defaultCaptionModel` in
`apps/studio/src/model/captions.ts`). On phones it stays with base until it is measured on real
phones: small would read about twice real time on the stand-in, but needs 251 MB and about 2.7 GB of
memory in this browser, more than many phones give a page.

## Method and limits

- **Clips.** Speech from macOS's speech synthesizer reading texts written for this; music
  synthesized by ffmpeg. Synthesized speech is cleaner than a person in a room, so real recordings
  will have more errors; the order of the models should hold.
- **Word error rate**: substitutions, deletions and insertions over the reference's words, after
  lowercasing, Unicode NFC and removing punctuation (`wordErrorRate`).
- **Drift**: recognized words paired with the reference's by their text (longest common
  subsequence), then the mean and 90th percentile of the start differences (`timingDrift`).
- **Speed**: the clip's length over the time from the decoded sound to the words (voice detector,
  language detection and recognition), with the model loaded.
- **First load**: from an emptied cache to a model ready, the download from the model hub
  included, on a fast connection; **load from cache**: a new worker, the files kept.
- **Memory**: the growth at the peak of the resident size of every Chrome process, sampled every
  250 ms. It counts memory the GPU driver maps, so it is an upper bound; the page's own measure
  (`measureUserAgentSpecificMemory`) gave nothing in this headless browser.
- **Phone-sized stand-in**: 390×844 with touch and 2 WebAssembly threads, on the same laptop. The
  browser's CPU slowdown (`Emulation.setCPUThrottlingRate`) did not slow the WebAssembly threads
  measurably (base read as fast slowed four times as not), so it is not used. No real phone was
  reachable (no Android device or adb on this machine), so these rows only show the effect of
  fewer threads; a real mid-range phone will be several times slower and may run out of memory
  with small and large-v3-turbo.
