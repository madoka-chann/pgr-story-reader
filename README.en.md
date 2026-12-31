# PGR Story Reader

[简体中文](README.md)

A web reader for the story of *Punishing: Gray Raven*: a 3D chapter directory, an immersive stage that plays line by line, a continuous novel mode, read-aloud, search, bookmarks and a world timeline. The interface comes in Simplified and Traditional Chinese, Japanese, Korean and English.

> This is an unofficial fan project and is not affiliated with Kuro Games. **The repository contains no game assets**: no story text, pictures, music, voices or films, and no links to them. Without assets the site uses a short sample chapter written for this project, so you can run it and work on the code right away.

## Run it

You need Node.js 22.18 or later.

```powershell
npm ci
npm run dev
```

Open http://127.0.0.1:8788/ . The directory opens on the sample chapter. The server restarts when the source changes; reload the page to see the result. If the port is taken, use `npm run dev -- --port 8800`.

If you plan to commit, run `git config core.hooksPath .githooks` once to turn on the commit checks.

## What works without assets

| Works | Needs assets |
| --- | --- |
| Directory, immersive mode, novel mode, choices, read-aloud, search, bookmarks, progress, settings, interface languages | The real story, original map art, the 3D centre model, battle films, effects, Spine animations |

- A missing picture is replaced by a placeholder and a missing sound is skipped. The text stays readable.
- The directory still lists the names of the real chapters, marked as not included.
- To try a story of your own, edit [sample/story.cjs](sample/story.cjs). The format is described at the top of the file.

## Connect your own assets

Keep assets in `private/`, which Git ignores, or anywhere else: copy `.env.example` to `.env` and fill in the paths. The format is described in [docs/资源与接入.md](docs/资源与接入.md) (Chinese).

- No path set and nothing in `private/`: the sample chapter is used.
- A path is set but holds nothing, or does not match `assets.lock.json`: the server stops with an error.
- To see the sample while you have assets: `npm run dev:sample`.

Make sure that you have the right to use the assets you connect. Do not commit them; the commit checks reject pictures, audio, video and models.

## Checks

- `npm run check` needs no assets. Run it before you open a pull request. GitHub runs the same checks.
- `npm run check:assets` and the browser tests (`test:*`) need the full assets. The browser tests also need Edge and Playwright. If you have no assets, skip them and say so in the pull request.

## License

The project's own code and the sample content are under the [MIT License](LICENSE). The license does not cover the story, names, art, music, voices, films or trademarks of *Punishing: Gray Raven*, which belong to their respective owners. See [NOTICE](NOTICE). Third-party components are listed in [THIRD-PARTY.md](THIRD-PARTY.md).
