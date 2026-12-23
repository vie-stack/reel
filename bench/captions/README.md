# Captions measurement

How fast and how right the studio's captions from speech are, per model and per setup: the first
load, the load from the cache, the speed against the clip's length, the word error rate, the drift
of word times and the browser's memory. Results and method: [RESULTS.md](RESULTS.md); the raw
numbers, with every run's words: `results.json`.

## Clips

Three clips made on the machine that measures, so nothing here belongs to anyone else, and nothing
but their recipe is committed (they go to `out/`, ignored):

| Clip | Length | Speech | Background |
| --- | --- | --- | --- |
| `en` | 36 s | `texts/en.txt` read by the system's English voice (Samantha, compact) | none |
| `vi` | 44 s | `texts/vi.txt` read by the system's Vietnamese voice (Linh, compact) | none |
| `vi-music` | 45 s | `texts/vi-music.txt`, the same voice | music synthesized by ffmpeg (chords and a pulse), about 6 dB under the voice, 4 s alone first |

The texts were written for this measurement. `tts.swift` speaks a text with macOS's speech
synthesizer (AVSpeechSynthesizer) into a WAV file and writes the start of every word from the
synthesizer's word markers; `make-clips.mjs` adds the lead silence and the music and encodes AAC.

## Run

```sh
pnpm build:studio:static                      # the static studio, apps/studio/dist-static
node bench/captions/make-clips.mjs            # out/{en,vi,vi-music}.m4a and .ref.json (macOS 14+, ffmpeg)
node bench/captions/run.mjs                   # every setup and model: results.json
node bench/captions/table.mjs                 # the tables of RESULTS.md
```

`run.mjs` serves the static build under `/reel-studio/` as the online studio is served (its service
worker makes the page cross-origin isolated, and the models download from the model hub through
it), opens it in Chrome (`--chrome`, or Chrome's usual place on macOS; WebGPU on), and runs the
captions client (`window.__studioCaptions`) on each clip with an empty model cache first. Options:
`--setups gpu,cpu,phone`, `--models tiny,base,small,turbo`, `--clips en,vi,vi-music`, `--threads n`
(the desktop's WebAssembly threads), `--site dir`, `--out file`. Runs are merged into the output
by setup, model and clip.

## Screens

`screens/`: the dialog on the static studio at 1440×900 and on a 390×844 phone (the speech step,
the words, the captions inserted), and `sample-words.gif`, six seconds of the word-by-word style
made from the English clip with Whisper small.
