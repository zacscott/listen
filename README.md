# listen

On device speech to text that runs entirely in a webbrowser.

100% offline once models are loaded.

The models run on your device, with WebGPU where the browser has it and WebAssembly where it doesn't.

## Features

- Live transcription from microphone, with voice activation detection.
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

## Install

The quickest way is to open <https://listen.zacscott.net> and install it from the browser's menu. Once it has loaded, it works without a network.

To run your own copy, pick one of these.

### Download a release

Each [release](https://github.com/zacscott/listen/releases) has the built site, models included, as `listen-<version>-site.tar.gz` and `listen-<version>-site.zip`, about 280 MB. The *Source code* archives that GitHub adds to each release hold only the repository, without the models.

```bash
tar -xzf listen-v0.1.1-site.tar.gz
cd listen-v0.1.1
python3 -m http.server 9246
```

Then open <http://localhost:9246>. Any static web server works in place of Python (see [Host it](#host-it)). Opening `index.html` as a file does not work, because browsers don't run the app's workers from a `file://` page.

### Run the container

```bash
docker run --rm -p 9246:8080 ghcr.io/zacscott/listen
```

Then open <http://localhost:9246>. The image is nginx with the built site, for `linux/amd64` and `linux/arm64`. Tags follow the releases: `latest`, `0.1.0` and `0.1`.

### Build from source

You need Node.js 22.18 or later.

```bash
git clone https://github.com/zacscott/listen.git
cd listen
npm install
npm run dev
```

Then open <http://localhost:9246>. The first run downloads about 300 MB of models into `public/models/`, and later runs reuse them. `docker build -t listen .` builds the container instead.

The microphone needs a secure page: `localhost` or HTTPS. To use it from another device, put the app behind HTTPS.

## Host it

`npm run build` writes the site to `dist/`. The folder in a release download is the same, so either can be uploaded to a server or bucket as it is. It is a static site that any web server or object store can host, under any path. Three things matter to the server:

- A missing file must return 404, not `index.html`. Transformers.js asks for optional model files and reads whatever comes back.
- `.wasm` files must be served as `application/wasm`, and `.mjs` files as JavaScript.
- `index.html`, `service-worker.js` and `manifest.webmanifest` should not be cached, so that a new release reaches people on their next visit. Everything in `assets/` has a hash in its name and can be cached forever.

[`docker/nginx.conf`](docker/nginx.conf) does all three. `npm start` builds and serves `dist/` on port 9246, to check a build.

## Development

```bash
npm test           # the unit tests
npm run typecheck  # TypeScript, without a build
```

See [CONTRIBUTING.md](CONTRIBUTING.md).
