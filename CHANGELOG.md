# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2026-12-16

### Changed

- The release download is named `listen-<version>-site`, comes as a `.zip` too, and no longer holds a stray `provenance.json`.

## [0.1.0] - 2026-12-16

### Added

- Live transcription from the microphone with Moonshine Tiny or Base, on WebGPU or WebAssembly.
- Transcription of audio and video files, with the slides of a video kept as images.
- Speaker detection by voice, and renaming of speakers.
- Export as Markdown, WebVTT, or a `.zip` with both and the slide images.
- The transcript is kept in local storage, and the app works offline once loaded.
- Releases include the built site as a download, and a container image on GitHub Container Registry.

[0.1.1]: https://github.com/zacscott/listen/releases/tag/v0.1.1
[0.1.0]: https://github.com/zacscott/listen/releases/tag/v0.1.0
