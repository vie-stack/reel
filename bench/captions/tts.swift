// Speaks a text with the system's speech synthesizer (macOS 14 or later) into a WAV file and writes
// the time of every word, from the synthesizer's own word markers: the reference the captions
// measurement compares the recognizer's word times with.
//
//   swift bench/captions/tts.swift <voice id or language> <text file> <out.wav> <out.json> [rate]
import AVFoundation
import Foundation

let args = CommandLine.arguments
guard args.count >= 5 else {
  FileHandle.standardError.write("usage: tts.swift <voice|lang> <text> <out.wav> <out.json> [rate]\n".data(using: .utf8)!)
  exit(2)
}
let text = try String(contentsOfFile: args[2], encoding: .utf8).trimmingCharacters(in: .whitespacesAndNewlines)
let utterance = AVSpeechUtterance(string: text)
utterance.voice = AVSpeechSynthesisVoice(identifier: args[1]) ?? AVSpeechSynthesisVoice(language: args[1])
if args.count >= 6, let rate = Float(args[5]) { utterance.rate = rate }
guard let voice = utterance.voice else {
  FileHandle.standardError.write("no voice \(args[1])\n".data(using: .utf8)!)
  exit(1)
}

let synth = AVSpeechSynthesizer()
var file: AVAudioFile?
var frames: AVAudioFramePosition = 0
var sampleRate = 22050.0
var bytesPerFrame: UInt32 = 4
var words: [[String: Any]] = []
var last = Date()
var started = false
/** The output frame the current part of the speech starts at: its markers' offsets count from there. */
var segmentStart: AVAudioFramePosition = 0
let ns = text as NSString

synth.write(utterance, toBufferCallback: { buffer in
  last = Date()
  guard let pcm = buffer as? AVAudioPCMBuffer else { return }
  // An empty buffer ends a part of the speech; the next part's markers count from where it starts.
  if pcm.frameLength == 0 {
    segmentStart = frames
    return
  }
  started = true
  if file == nil {
    sampleRate = pcm.format.sampleRate
    bytesPerFrame = pcm.format.streamDescription.pointee.mBytesPerFrame
    file = try? AVAudioFile(forWriting: URL(fileURLWithPath: args[3]), settings: pcm.format.settings, commonFormat: pcm.format.commonFormat, interleaved: pcm.format.isInterleaved)
  }
  try? file?.write(from: pcm)
  frames += AVAudioFramePosition(pcm.frameLength)
}, toMarkerCallback: { markers in
  for m in markers where m.mark == .word {
    // The offset counts bytes (4 a frame of mono 32-bit floats) from the start of its part of the
    // speech (checked against the pauses).
    words.append(["text": ns.substring(with: m.textRange), "frame": segmentStart + AVAudioFramePosition(m.byteSampleOffset / Int(bytesPerFrame))])
  }
})
// The callbacks come on the main queue: run it until no buffer has come for two seconds (an empty
// buffer comes between sentences too, so it does not mark the end).
while !started || Date().timeIntervalSince(last) < 2 { RunLoop.main.run(until: Date(timeIntervalSinceNow: 0.05)) }
let out: [String: Any] = ["voice": voice.identifier, "language": voice.language, "sampleRate": sampleRate, "samples": frames, "text": text, "words": words]
try JSONSerialization.data(withJSONObject: out, options: [.prettyPrinted]).write(to: URL(fileURLWithPath: args[4]))
print("\(voice.identifier) \(Double(frames) / sampleRate) s, \(words.count) words")
