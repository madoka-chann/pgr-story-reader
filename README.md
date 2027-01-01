# 战双剧情阅读器

[English](README.en.md)

《战双帕弥什》剧情的网页阅读器。在浏览器里打开，手机和电脑都能用。

> 这是玩家自己做的非官方项目，和库洛游戏没有关系。**仓库里没有游戏素材**，不含剧情正文、图片、音乐、配音和影片，也不提供下载。没有素材时，网站自动用一段自己写的示例章，可以直接跑起来改代码。

## 有什么

- **沉浸式**：像在游戏里一样逐句播放，有立绘、配音、选项和影片，能自动播放、快进和回顾。
- **小说**：把一节剧情排成连续的正文，可以调字号、纸色和排版，也能听书。
- **3D 目录和关卡地图**：按章节顺序往下走，读到哪里一眼看得到。
- **找剧情**：按章节、人物、地点和台词搜索，能加书签，还有世界年表。
- **五种语言**：简中、繁中、日、韩、英。界面能换，剧情能读一种，也能两种对照。

## 跑起来

要 Node.js 24 以上。

```powershell
npm ci
npm run dev
```

打开 http://127.0.0.1:8788/ ，目录会停在“示例章：雾港来信”。改了源码，服务会自动重启，刷新页面就能看到。端口被占时用 `npm run dev -- --port 8800`。

要提交代码的，再执行一次 `git config core.hooksPath .githooks`，提交时会自动检查。

## 没有素材时能做什么

| 能用 | 用不了 |
| --- | --- |
| 目录、沉浸式、小说、选项、听书、搜索、书签、进度、设置、换界面语言 | 正式剧情、关卡地图的原画、3D 中央模型、战斗影片、特效、Spine 动画 |

- 缺图片时画一张写着“缺图”的占位图，缺声音时跳过，文字照常能读。
- 目录里会列出正式章节的名字，没有素材的写“本库未收录”，点了不会进。
- 想试自己的剧情，改 [sample/story.cjs](sample/story.cjs)，格式写在文件开头。

## 接入自己的素材

素材放在 Git 以外的 `private/`，或者放在别处，把 `.env.example` 复制成 `.env`，写上位置。素材包的格式、怎么和 `assets.lock.json` 对上，见 [docs/资源与接入.md](docs/资源与接入.md)。

- 没写位置、`private/` 里也没有：用示例章。
- 写了位置却找不到，或者和 `assets.lock.json` 对不上：报错停下，不会悄悄换成示例章。
- 有素材时也想看示例章：`npm run dev:sample`。

请自己确认有权使用接入的素材。不要把素材提交进来，提交检查会拦下图片、音视频和模型文件。

## 检查

```powershell
npm run check
```

这些不用素材，提交和提 PR 前跑，GitHub 上也会跑。其中 `npm run check:leaks` 查有没有混进素材、密钥、邮箱和本机路径；电脑上有正式素材时，还会比有没有照抄剧情台词。

```powershell
npm run check:assets
```

这些要正式素材，没有就会停下说明原因。其余 `test:*` 是浏览器测试，要正式素材、Edge 和 Playwright（`npm install --no-save playwright`）。没有素材的贡献者不用跑，提 PR 时写明没跑就行。参与方法见 [CONTRIBUTING.md](CONTRIBUTING.md)。

## 代码在哪

| 位置 | 内容 |
| --- | --- |
| `src/components/reader` | 小说和沉浸式的阅读界面（React） |
| `engine/runtime` | 目录、地图、舞台演出。全站的颜色、圆角和动画在 `site-design.css` |
| `engine/shell` | 网站外壳：剧情数据、书架、搜索和最底层的舞台。`ui.js`、`ui.css` 由 `engine/shell/ui` 构建，用 `pnpm install`、`pnpm build` |
| `engine/i18n` | 界面译文 |
| `sample` | 示例章 |
| `scripts` | 构建、本地服务、检查 |
| `clients` | Windows 和安卓客户端，打包要正式素材 |

界面规矩在 [DESIGN.md](DESIGN.md)，产品约定在 [docs/product-rules.md](docs/product-rules.md)。

## 一起来做

发现问题就提 [issue](https://github.com/madoka-chann/pgr-story-reader/issues)，写清是哪一页、用的什么设备。想改代码的，在自己的分支上改完，跑过 `npm run check` 再提 PR，写明改了什么、哪些没试过。界面上的新字只写简中也行，在 PR 里说一声，译文可以一起补。

## 贡献者

<a href="https://github.com/madoka-chann/pgr-story-reader/graphs/contributors"><img src="https://contrib.rocks/image?repo=madoka-chann/pgr-story-reader" alt="贡献者头像"></a>

## 许可

本项目自己写的代码和示例内容用 [MIT](LICENSE)。许可不包括《战双帕弥什》的剧情、名称、美术、音乐、配音、影片和商标，这些属于各自的权利人，详见 [NOTICE](NOTICE)。第三方组件见 [THIRD-PARTY.md](THIRD-PARTY.md)。
