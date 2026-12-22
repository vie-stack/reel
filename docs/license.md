# License

reel is dual licensed: the **GNU Affero General Public License, version 3 only** (AGPL-3.0), or a
**commercial license** from vie-stack. Copyright vie-stack.

## What is yours

- **The videos you render.** A video, still or sheet made with reel belongs to you. The license
  covers reel's code, not its output: use your videos however you like, commercially included.
- **Your compositions.** The files `reel init` copies into your project (the templates) and the
  repository's examples are under **MIT-0** (MIT No Attribution): change them, ship them, keep
  them closed, with no notice to keep. A composition you write yourself is yours under any license
  you pick; rendering it with the reel CLI does not put it under the AGPL.

## The AGPL-3.0

Free of charge, for everyone. If you distribute reel or a program built on it, or let people use
such a program over a network, you must offer them its complete source code under the AGPL-3.0.
The full text is in [LICENSE](https://github.com/vie-stack/reel/blob/main/LICENSE).

## The commercial license

For companies that cannot meet those terms: a closed product that ships reel, or a service built
on it (rendering for your users, an editor in the browser) whose source you do not publish. Open
an issue or a discussion on [vie-stack/reel](https://github.com/vie-stack/reel) titled
**"Commercial license"**; the details are in
[COMMERCIAL-LICENSE.md](https://github.com/vie-stack/reel/blob/main/COMMERCIAL-LICENSE.md).

## Contributing

Contributions are accepted under the AGPL-3.0, with a grant that lets vie-stack also offer them
under the commercial license. [CONTRIBUTING.md](https://github.com/vie-stack/reel/blob/main/CONTRIBUTING.md)
has the exact wording.

## What the studio's captions run

[Captions from speech](guides/captions.md) runs software and models made by others, under their
own licenses, which reel's license does not change:

| What | License | Where it comes from |
| --- | --- | --- |
| Whisper (the speech models: tiny, base, small, large-v3-turbo), Copyright (c) 2022 OpenAI | MIT | Their ONNX conversions on the model hub (`onnx-community/whisper-*_timestamped`), downloaded by the browser when captions are made |
| Silero VAD (the voice detector), Copyright (c) 2020-present Silero Team | MIT | Its ONNX conversion on the model hub (`onnx-community/silero-vad`) |
| transformers.js (`@huggingface/transformers`) | Apache-2.0 | Bundled into the studio's captions worker |
| ONNX Runtime Web (`onnxruntime-web`), Copyright (c) Microsoft Corporation | MIT | Bundled into the captions worker; its WebAssembly is a file of the studio's build |

The model files are never part of reel or of the studio's build: the browser downloads them from
huggingface.co and keeps them in its own storage.

## MIT-0, the license of templates and examples

```text
MIT No Attribution

Copyright vie-stack

Permission is hereby granted, free of charge, to any person obtaining a copy of this
software and associated documentation files (the "Software"), to deal in the Software
without restriction, including without limitation the rights to use, copy, modify,
merge, publish, distribute, sublicense, and/or sell copies of the Software, and to
permit persons to whom the Software is furnished to do so.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED,
INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A
PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION
OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE
SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
