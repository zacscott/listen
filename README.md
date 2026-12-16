# listen

Speech to text that runs in your browser.

`listen` transcribes the microphone as you speak, or an audio or video file you pick. The models run on your device, with WebGPU where the browser has it and WebAssembly where it doesn't. No audio and no text leave the page.

## Features

- Live transcription from the microphone, with pause and resume.
- Transcription of an audio or video file. A video is also scanned for slides, and each new slide is kept as an image at its place in the transcript.
- Speakers are told apart by voice. Click a speaker's name to rename them everywhere.
- Export as Markdown, as WebVTT subtitles, or as a `.zip` that holds both and the slide images.
- The transcript stays in the browser after a reload.
- Installs as an app and starts without a network once loaded.

## Models

| Use | Model |
| --- | --- |
| Transcription | [Moonshine Tiny](https://huggingface.co/onnx-community/moonshine-tiny-ONNX) or [Moonshine Base](https://huggingface.co/onnx-community/moonshine-base-ONNX) |
| Speech detection | [Silero VAD](https://huggingface.co/onnx-community/silero-vad) |
| Speaker detection | [WeSpeaker ResNet34](https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM) |

They run with [Transformers.js](https://huggingface.co/docs/transformers.js) and the ONNX runtime. The build downloads them once from Hugging Face and serves them with the app, so the page requests nothing from another site. Each model keeps the licence of its own repository.

## Run it

You need Node.js 22.18 or later.

```bash
git clone https://github.com/zacscott/listen.git
cd listen
npm install
npm run dev
```

Then open <http://localhost:9246>. The first run downloads about 300 MB of models into `public/models/`, and later runs reuse them.

The microphone needs a secure page: `localhost` or HTTPS.

## Deploy it

```bash
npm run build
```

`dist/` is then a static site that any web server can host, under any path. Two things matter to the server:

- A missing file must return 404, not `index.html`. Transformers.js asks for optional model files and reads whatever comes back.
- `.wasm` files must be served as `application/wasm`, and `.mjs` files as JavaScript.

`npm start` builds and serves `dist/` on port 9246, to check a build.

## Development

```bash
npm test           # the unit tests
npm run typecheck  # TypeScript, without a build
```

See [CONTRIBUTING.md](CONTRIBUTING.md).
