<div align="center">

# 战双剧情阅读器

把《战双帕弥什》的剧情搬到网页上。能当小说读，能看带配音的演出，也能戴上耳机听。

**[在线阅读](https://pgr.050818.xyz/)** · **[在自己电脑上跑](#跑起来)** · **[参与开发](CONTRIBUTING.md)**

简体中文 · [繁體中文](README.zh-TW.md) · [English](README.en.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

<img src="docs/readme/home.webp" alt="拖动底部的滑块，从序章一路翻到最后" width="100%">

</div>

> 玩家自己做的非官方项目，和库洛游戏没有关系。**仓库里没有游戏素材包**，这一页的演示画面只用来说明功能，权利属于原权利人。没有素材时，网站自动用一章自己写的示例剧情，照样能跑起来改代码。

## 能做什么

### 沉浸式：像在游戏里看剧情

立绘、镜头、配音一起演。点“自动播放”就能一直看下去，最快 3 倍。

<img src="docs/readme/theater.webp" alt="沉浸式自动播放，人物说话，场景跟着切换" width="100%">

### 视觉特效全部还原

光、火、碎片、转场，都照游戏里的样子在网页上实时放出来，不是录好的影片。

<img src="docs/readme/effects.webp" alt="一整面剧情画面往上滚，每一格都在放游戏里的特效" width="100%">

### 小说：一口气读完一章

字号、纸色、夜间都能调，随时切到沉浸式，接着刚才那一句。

<img src="docs/readme/novel.webp" alt="往下读小说，换成夜间，再切到沉浸式" width="100%">

### 听书：念到哪，亮到哪

可以调语速，也可以定时停。

<img src="docs/readme/listen.webp" alt="听小说时，正在念的那一句变大变亮" width="100%">

### 搜索：人物、章节、地点、台词一起找

还没读到的内容会先盖住，不怕被剧透。

<img src="docs/readme/find.webp" alt="搜索露西亚，结果换成画面显示" width="100%">

### 人物：从一个人读起

每个人出场的章节排成一条线，角色剧情也在这里。

<img src="docs/readme/who.webp" alt="翻角色列表，打开丽芙的页面" width="100%">

### 关卡地图：沿着原来的路线走

可以拖着看整张地图，也可以换成列表，每一节都有简介。

<img src="docs/readme/map.webp" alt="拖动第 7 章的关卡地图，再打开小节列表" width="100%">

### 支持所有语言

- **简中、繁中、日文、韩文、英文**：界面和剧情都能换，剧情用游戏官方译文，还能两种语言上下对照。
- **其他语言**：用浏览器自带的翻译，正文是真正的文字，不是图片，所以能直接翻。“语言”里的“更多”写着怎么打开。
- **配音**：中文、日文、英文原声，可以和文字分开选。

<img src="docs/readme/lang.webp" alt="在阅读选项里把小说换成日文" width="100%">

### 手机上也一样

可以装到主屏幕，像应用一样打开。

<p align="center">
<img src="docs/readme/phome.webp" alt="手机上的目录" width="32%">
<img src="docs/readme/pnovel.webp" alt="手机上读小说" width="32%">
<img src="docs/readme/pstage.webp" alt="手机上看沉浸式" width="32%">
</p>

还有书签、阅读进度、世界年表、剧情回顾和单句重听。

## 技术细节

- **剧情演出**：读游戏原来的动作记录，按选项的分支往下走。台词、镜头、立绘和声音跟着同一个时钟，能暂停、跳句、变速。
- **视觉特效**：导出粒子和着色器的参数，用 WebGL 在浏览器里算出来。空闲的贴图会及时放掉，给手机省内存。
- **动态立绘**：用 Spine 播放，有眨眼和表情，口型跟着配音动。同屏的人共用一块画布。
- **3D 目录**：three.js，带泛光、雾和天气。设备跟不上时自动降低清晰度，不减功能。
- **声音**：人声、音乐、背景声音分开调。可以让人声按站位偏左右。
- **多语言**：源码里直接写中文，构建时自动换成查译表。界面的 2600 多条文字，四种译文都齐。
- **加载**：文件名带内容摘要，没变的不重新下载。文字用 Brotli 压缩，影片和声音按需分段下载。程序和看过的图片会存在设备上，再打开更快。
- **界面**：React 19、TypeScript、Base UI。目录和演出用不带框架的脚本，避免每一帧都经过 React。
- **客户端**：同一份网页，Windows 用 Electron，安卓用系统自带的 WebView。
- **检查**：每次提交自动查类型、界面规矩，以及有没有混进素材和密钥。另有一组浏览器测试，查手机排版、漏译和剧情分支。

```text
游戏素材 ─ 核对版本 ─┐
                    ├─ 组装 ─ 网站 ─ 浏览器
本仓库的代码 ────────┘
```

没有素材时，左上角那份换成自带的示例章，走的是同一套代码。

## 跑起来

要 Node.js 24 以上，不用素材。

```shell
git clone https://github.com/madoka-chann/pgr-story-reader
cd pgr-story-reader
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

这些要正式素材，没有就会停下说明原因。其余 `test:*` 是浏览器测试，要正式素材和 Edge。只有 `npm run test:sample-browser` 不用素材，它用示例章在浏览器里走一遍，GitHub 上也会跑。没有素材的贡献者不用跑，提 PR 时写明没跑就行。参与方法见 [CONTRIBUTING.md](CONTRIBUTING.md)。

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

界面规矩在 [DESIGN.md](DESIGN.md)，产品约定在 [docs/product-rules.md](docs/product-rules.md)，更新素材和发布看[开发手册](docs/开发手册.md)。

## 一起来做

想改一处、补一句译文或者报个问题，先看[参与指南](CONTRIBUTING.md)。

## 贡献者

<a href="https://github.com/madoka-chann/pgr-story-reader/graphs/contributors"><img src="https://contrib.rocks/image?repo=madoka-chann/pgr-story-reader" alt="贡献者头像"></a>

## 许可

本项目自己写的代码和示例内容用 [MIT](LICENSE)。许可不包括《战双帕弥什》的剧情、名称、美术、音乐、配音、影片和商标，这些属于各自的权利人，详见 [NOTICE](NOTICE)。第三方组件见 [THIRD-PARTY.md](THIRD-PARTY.md)。
