<div align="center">

# PGR Story Reader

The story of *Punishing: Gray Raven*, on the web. Read it as a novel, watch it with voices and animation, or put on headphones and listen.

**[Read online](https://pgr.050818.xyz/)** · **[Run it yourself](#run-it)** · **[Contribute](CONTRIBUTING.md)**

[简体中文](README.md) · [繁體中文](README.zh-TW.md) · English · [日本語](README.ja.md) · [한국어](README.ko.md)

<img src="docs/readme/home.webp" alt="Dragging the slider at the bottom from the prologue to the last chapter" width="100%">

</div>

> An unofficial fan project, not affiliated with Kuro Games. **The repository does not include the game's asset packs.** The clips on this page only show what the site does, and the rights to them belong to their owners. Without assets the site falls back to a sample chapter written for this project, so you can still run it and change the code.

## What it does

### Immersive: like watching it in the game

Character art, camera moves and voices play together. Press Auto-play and keep watching, at up to 3× speed.

<img src="docs/readme/theater.webp" alt="Immersive mode on auto-play: characters speak and the scene changes" width="100%">

### Every visual effect recreated

Light, fire, debris and transitions are drawn live in the browser to match the game. They are not recorded video.

<img src="docs/readme/effects.webp" alt="A wall of story scenes scrolling up, each one playing an effect from the game" width="100%">

### Novel: read a chapter in one go

Change the text size, the paper color or switch to night. Jump to Immersive at any time and carry on from the same line.

<img src="docs/readme/novel.webp" alt="Scrolling through the novel, switching to night, then to Immersive" width="100%">

### Listen: the line being read lights up

Set the speed, or a timer to stop.

<img src="docs/readme/listen.webp" alt="The line being read aloud grows and brightens" width="100%">

### Search: characters, chapters, places and lines together

Anything you have not read yet stays covered, so nothing is spoiled.

<img src="docs/readme/find.webp" alt="Searching for Lucia, then showing the results as pictures" width="100%">

### Characters: start from one person

Every chapter a character appears in is laid out on one line, along with their own stories.

<img src="docs/readme/who.webp" alt="Browsing the character list and opening Liv's page" width="100%">

### Stage maps: follow the original route

Drag around the whole map or switch to a list. Every section has a short description.

<img src="docs/readme/map.webp" alt="Dragging the chapter 7 stage map, then opening the section list" width="100%">

### Every language

- **Simplified Chinese, Traditional Chinese, Japanese, Korean and English**: both the interface and the story can be switched. The story uses the game's official translations, and you can show two languages one above the other.
- **Any other language**: use your browser's built-in translation. The story is real text, not pictures, so it can be translated directly. "More" under "Language" explains how to turn it on.
- **Voices**: the original Chinese, Japanese and English voices, chosen separately from the text.

<img src="docs/readme/lang.webp" alt="Switching the novel to Japanese in the reading options" width="100%">

### The same on your phone

Add it to your home screen and it opens like an app.

<p align="center">
<img src="docs/readme/phome.webp" alt="The directory on a phone" width="32%">
<img src="docs/readme/pnovel.webp" alt="Reading the novel on a phone" width="32%">
<img src="docs/readme/pstage.webp" alt="Immersive mode on a phone" width="32%">
</p>

There are also bookmarks, reading progress, a world timeline, story recaps and single-line replay.

## How it works

- **Story playback**: reads the game's own action records and follows the branch you choose. Lines, camera, character art and sound share one clock, so you can pause, skip and change speed.
- **Visual effects**: particle and shader parameters are exported and computed in the browser with WebGL. Idle textures are released promptly to save memory on phones.
- **Animated characters**: played with Spine, with blinking, expressions and lips that follow the voice. Everyone on screen shares one canvas.
- **3D directory**: three.js with bloom, fog and weather. On slower devices the resolution drops automatically, but no features are removed.
- **Sound**: voices, music and background sound have separate volumes. Voices can be panned to where the speaker stands.
- **Languages**: the source is written in Chinese and turned into lookups at build time. All four translations cover the 2,600+ interface strings.
- **Loading**: file names carry a content hash, so unchanged files are not downloaded again. Text is compressed with Brotli; films and sound are fetched in parts as needed. The program and pictures you have seen stay on the device, so it opens faster next time.
- **Interface**: React 19, TypeScript and Base UI. The directory and the stage use plain scripts, so animation frames do not go through React.
- **Apps**: the same web page, in Electron on Windows and in the system WebView on Android.
- **Checks**: every commit is checked for types, interface rules, and stray assets or keys. A set of browser tests covers phone layout, missing translations and story branches.

```text
Game assets ---- version check --+
                                 +-- assemble -- site -- browser
This repository's code ----------+
```

Without assets, the top left is replaced by the built-in sample chapter. The rest of the code is the same.

## Run it

You need Node.js 24 or later. No assets are required.

```shell
git clone https://github.com/madoka-chann/pgr-story-reader
cd pgr-story-reader
npm ci
npm run dev
```

Open http://127.0.0.1:8788/ and the directory stops at the sample chapter, "示例章：雾港来信". The server restarts when you change the source; reload the page to see the result. If the port is taken, use `npm run dev -- --port 8800`.

If you plan to commit, also run `git config core.hooksPath .githooks` once, so that commits are checked automatically.

## What works without assets

| Works | Does not work |
| --- | --- |
| Directory, Immersive, Novel, choices, listening, search, bookmarks, progress, settings, interface languages | The real story, original stage map art, the 3D centre model, battle films, effects, Spine animation |

- A missing picture is replaced by a placeholder and a missing sound is skipped. The text stays readable.
- The directory still lists the real chapters. Those without assets say "Not in this library" and cannot be opened.
- To try a story of your own, edit [sample/story.cjs](sample/story.cjs). The format is described at the top of the file.

## Connect your own assets

Put assets in `private/`, which Git ignores, or keep them elsewhere: copy `.env.example` to `.env` and fill in the location. The pack format, and how it is matched with `assets.lock.json`, is described in [docs/资源与接入.md](docs/资源与接入.md) (Chinese).

- No location set and nothing in `private/`: the sample chapter is used.
- A location is set but nothing is found, or it does not match `assets.lock.json`: it stops with an error and does not quietly fall back to the sample.
- To see the sample chapter when you do have assets: `npm run dev:sample`.

Make sure you have the right to use the assets you connect. Do not commit them. The commit check blocks pictures, audio, video and model files.

## Checks

```powershell
npm run check
```

This needs no assets. Run it before you commit or open a pull request; GitHub runs it too. Its `npm run check:leaks` step looks for assets, keys, email addresses and local paths. If you have the real assets, it also checks that no story lines were copied.

```powershell
npm run check:assets
```

This needs the real assets, and stops with a reason if they are missing. The other `test:*` commands are browser tests and need the real assets, Edge and Playwright (`npm install --no-save playwright`). If you have no assets, skip them and say so in the pull request. See [CONTRIBUTING.md](CONTRIBUTING.md) (Chinese) for how to take part.

## Where the code is

| Location | Contents |
| --- | --- |
| `src/components/reader` | The reading interface for Novel and Immersive (React) |
| `engine/runtime` | Directory, maps and stage playback. Site-wide colors, corners and motion are in `site-design.css` |
| `engine/shell` | The site shell: story data, library, search and the lowest layer of the stage. `ui.js` and `ui.css` are built from `engine/shell/ui` with `pnpm install` and `pnpm build` |
| `engine/i18n` | Interface translations |
| `sample` | The sample chapter |
| `scripts` | Build, local server and checks |
| `clients` | Windows and Android apps. Packaging needs the real assets |

Interface rules are in [DESIGN.md](DESIGN.md), product decisions in [docs/product-rules.md](docs/product-rules.md), and updating assets and releasing in the [developer handbook](docs/开发手册.md). All three are in Chinese.

## Join in

To change something, add a translation or report a problem, start with the [contributing guide](CONTRIBUTING.md) (Chinese). Issues and pull requests in English are welcome.

## Contributors

<a href="https://github.com/madoka-chann/pgr-story-reader/graphs/contributors"><img src="https://contrib.rocks/image?repo=madoka-chann/pgr-story-reader" alt="Contributor avatars"></a>

## License

The code and sample content written for this project are under the [MIT license](LICENSE). The license does not cover the story, names, art, music, voices, films or trademarks of *Punishing: Gray Raven*, which belong to their respective owners. See [NOTICE](NOTICE). For third-party components, see [THIRD-PARTY.md](THIRD-PARTY.md).
