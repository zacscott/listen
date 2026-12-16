# Contributing

## Set up

Install Node.js 22.18 or later and clone the repository. Then install the dependencies:

```sh
npm install
```

`npm run dev` downloads the models into `public/models/` on its first run, and serves the app on <http://localhost:9246>.

## Checks

A change must pass all of these before it merges:

```sh
npm test
npm run typecheck
npm run build
```

Add a test for each behaviour change. The tests run in Node and need no models. Try a change that touches audio, the models or the page in a real browser too, with the microphone and with a file.

## Pull requests

Keep each pull request to one coherent change. Describe what the change does and why, and include the commands you ran to check it. If the change alters what `listen.transcript` in local storage holds, make sure a transcript saved by the old version still loads, or is ignored.

## Releasing

1. Choose the new version number. The project uses [Semantic Versioning](https://semver.org/). Before 1.0, a minor release may change behaviour.
2. Set `version` in `package.json` to the new number, with `npm version <number> --no-git-tag-version`, which updates `package-lock.json` too.
3. Move the entries in `CHANGELOG.md` from `Unreleased` to a section for the new version, with today's date.
4. Commit the files.
5. Tag the commit with `v` and the version, then push the tag:

   ```sh
   git tag v0.1.0
   git push origin v0.1.0
   ```

The release workflow runs the tests and builds the site once, in the `Dockerfile`. It attaches the site to the GitHub Release as `listen-<tag>-site.tar.gz` and `.zip` with their SHA-256 checksums, and pushes the image to `ghcr.io/zacscott/listen`. The workflow stops if the tag and `package.json` disagree.

