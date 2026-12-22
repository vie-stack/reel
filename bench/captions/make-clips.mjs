// The three clips of the captions measurement, made on this machine (macOS 14 or later, ffmpeg):
// English speech, Vietnamese speech, and Vietnamese speech over music. The speech is the system's
// speech synthesizer reading the texts in texts/ (written for this measurement); the music is
// synthesized here by ffmpeg (chords and a pulse), so every sound is our own and free to use. Each
// clip gets a reference: its text and the start of every word, from the synthesizer's word markers.
//
//   node bench/captions/make-clips.mjs        -> bench/captions/out/{en,vi,vi-music}.m4a and .ref.json
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const out = here("out/");
mkdirSync(out, { recursive: true });

const CLIPS = [
  { id: "en", voice: "com.apple.voice.compact.en-US.Samantha", text: "texts/en.txt", lead: 1.5, music: false },
  { id: "vi", voice: "com.apple.voice.compact.vi-VN.Linh", text: "texts/vi.txt", lead: 1.5, music: false },
  { id: "vi-music", voice: "com.apple.voice.compact.vi-VN.Linh", text: "texts/vi-music.txt", lead: 4, music: true },
];

// Four chords of two seconds each (C, A minor, F, G) and an eighth-note pulse, as one ffmpeg expression.
const CHORDS = [
  [261.63, 329.63, 392.0],
  [220.0, 261.63, 329.63],
  [174.61, 220.0, 261.63],
  [196.0, 246.94, 293.66],
];
const chord = (i) => CHORDS[i].map((f) => `sin(2*PI*${f}*t)`).join("+");
const music = `0.12*(if(lt(mod(t,8),2),${chord(0)},if(lt(mod(t,8),4),${chord(1)},if(lt(mod(t,8),6),${chord(2)},${chord(3)}))))*(0.6+0.4*exp(-6*mod(t,0.25)))+0.25*sin(2*PI*55*t)*exp(-12*mod(t,0.5))`;

for (const c of CLIPS) {
  const voice = `${out}${c.id}-voice.wav`;
  const json = `${out}${c.id}-voice.json`;
  execFileSync("swift", [here("tts.swift"), c.voice, here(c.text), voice, json], { stdio: "inherit" });
  const tts = JSON.parse(readFileSync(json, "utf8"));
  const seconds = tts.samples / tts.sampleRate;
  const total = c.lead + seconds + 2;
  const speech = `[0:a]aresample=48000,adelay=${Math.round(c.lead * 1000)}:all=1,apad=whole_dur=${total}[s]`;
  const graph = c.music
    ? `${speech};aevalsrc='${music}':s=48000:d=${total},volume=0.5[m];[s][m]amix=inputs=2:duration=first:normalize=0[a]`
    : `${speech};[s]anull[a]`;
  execFileSync("ffmpeg", ["-y", "-hide_banner", "-loglevel", "error", "-i", voice, "-filter_complex", graph, "-map", "[a]", "-ac", "1", "-c:a", "aac", "-b:a", "128k", `${out}${c.id}.m4a`]);
  const words = tts.words.map((w) => ({ text: w.text, start: c.lead + w.frame / tts.sampleRate }));
  writeFileSync(`${out}${c.id}.ref.json`, JSON.stringify({ id: c.id, voice: tts.voice, seconds: total, speechStart: c.lead, text: tts.text, words }, null, 1));
  console.log(`${c.id}: ${total.toFixed(1)} s, ${words.length} words`);
}
