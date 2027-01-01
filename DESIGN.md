---
version: alpha
name: 战双剧情阅读器
description: 全站用“细线”这一套。没有底板，只有字和线，选中的画一道红线。
---

# 界面规矩

格式照 [Google 的 DESIGN.md](https://github.com/google-labs-code/design.md/blob/main/docs/spec.md)，章节名留英文，工具靠它认。

数值以 `engine/runtime/site-design.css` 为准。下面 `yaml` 里每行 `#` 后面是它在样式里的名字。改数先改样式，再改这里；两边对不上，提交时会拦。

## Overview

读者来这里是为了看剧情和画面，界面要让开。所以整站用“细线”（用户 2026-12-26 选定）：没有底板，只有字和线，选中的画一道红线。

- 手机和电脑用同一个组件，只换摆法。
- 新样式写变量名，不写死颜色、圆角和快慢。

用户要“重新设计”、出几版来挑时，新的几版先不受这份约束，只要看得清、点得到 44、三种屏幕都能用。选中以后再照这里统一。

## Colors

深色的底，浅色的字，只有一种强调色。

- **强调色**只给选中的、开着的、滑块拉到的地方，和主要的那个键。多半画成一道线；整块垫强调色的，只有搜索里选中的条件和筛选的数量这类小标记。
- **按钮**平时没有底色，指到或展开着才浮出一层浅白。
- **浮在内容上面的**菜单和小窗口要有不透明的底，用面板的底色。
- 字和底的对比度：标题和正文 17.5，次要的字 9.4，强调色的字 6.2，都是在面板上量的。强调色底上的白字只有 3.1，字小时不好认。

```yaml
colors:
  primary: "#ff5a4f"        # --u-accent 强调色
  on-primary: "#ffffff"     # --u-on-accent 强调色上的字和图标
  surface: "#0d1115"        # --u-panel 面板、弹窗、提示条的底
  on-surface: "#f4f6f7"     # --u-ink 标题和正文
  muted: "#b0b8bf"          # --u-soft 说明、数量、没选中的分类
  line: "#ffffff2e"         # --u-line 行和行之间的线
  raise: "#ffffff00"        # --u-raise 面板里的一行、卡片、输入框
  lift: "#ffffff14"         # --u-lift 指到的那一行
  key: "#ffffff00"          # --u-key 按钮的底
  on-key: "#f4f6f7"         # --u-key-ink 按钮的字和图标
  key-hover: "#ffffff1f"    # --u-key-hover 指到或展开着的按钮
  box: "#2a3037"            # --u-box 几选一、加减这一条的底
  off: "#6f7a84"            # --u-off 关着的开关、滑块没拉到的那段
  focus: "#67d9ff"          # --lab-focus 键盘选中时的描边
```

## Typography

界面用系统自带的黑体 `--lab-font`，大标题用 `--lab-title`。小说正文的字体和大小由读者自己选，不归这里管。

常用的是下面几档，新写的从里面挑。现有样式里还有不少别的大小，改到哪里再收到哪里。顶上的键用 `--key-font`，在大屏幕上会跟着变大。

```yaml
typography:
  title:                    # 面板标题
    fontSize: 18px
    fontWeight: 600
    lineHeight: 1.3
  name:                     # 图的名字
    fontSize: 16px          # --u-cap-size
    fontWeight: 600
  body:                     # 设置、按钮、列表
    fontSize: 15px
    fontWeight: 400
  note:                     # 说明
    fontSize: 14px
    fontWeight: 400
  small:                    # 数量、角标
    fontSize: 12px
    fontWeight: 400
```

## Layout

三种屏幕都要看：手机竖着、手机横着、电脑。

| 屏幕 | 搜索和面板里的写法 |
| --- | --- |
| 手机竖着 | `(max-width:700px)` |
| 手机横着 | `(orientation:landscape) and (max-height:500px)` |
| 电脑 | `(min-width:861px) and (min-height:501px)` |

各页的分界没有统一，目录用的是 760。改哪一页就跟那一页原来的分界，不另加新的数。

- 手指点的地方，宽和高都不小于 44。例外：小说纸色的圆点是 36。
- 贴着屏幕边的内容，用 `env(safe-area-inset-*)` 让开刘海。
- 手机要另一个数的，在 `engine/runtime/site-design.css` 里给小屏幕另写一份。

```yaml
spacing:
  side: 12px                # --u-side 内容离左右两边，电脑上自动再宽一点
  part: 16px                # --u-part 两块内容之间
  head: 6px                 # --u-head 小标题下面
  cell: 8px                 # --u-cell 图和图之间
  row: 5px                  # --u-row 一章、一句台词，每行上下各留多少
  key-gap: 5px              # --u-gap 顶上和小说底栏的键之间
  cap-gap: 8px              # --u-cap-gap 名字和图之间；名字压在图上时，是离图底边
  face: 68px                # --u-face 搜索里的头像，电脑上小一档，手机上是 69
  knob: 18px                # --u-knob 开关和滑块的圆钮
  rail: 3px                 # --u-rail 滑轨，也是选中那道线的粗细
  cols: 4                   # --u-cols 电脑上一行几张图
  cols-flat: 4              # --u-cols-flat 手机横着一行几张
  cols-up: 2                # --u-cols-up 手机竖着一行几张
  side-column: 232px        # --u-col 手机横着，搜索左边那一栏
  filter: 44px              # --u-filter 手机上筛选键的高度
  tab: 44px                 # --u-tab 手机上分类的高度
  tab-gap: 2px              # --u-tab-gap 手机上分类之间
```

## Elevation & Depth

不靠底板和厚影子分层，靠线和不透明的底：

- 面板里一行和一行之间画线，不给每行垫底。
- 面板浮在内容上面时，底不透明，外面一圈 1px 的细边。
- 顶上的键没有底板，所以后面垫一道从上往下的压暗，浅色的地图上也看得清。
- `--u-blur`（毛玻璃）和 `--u-cut`（斜切）现在都是 0，没有启用。

## Shapes

圆角很小，只分四种用途。

- 只画一条下划线的键圆角写 0，不然线的两头会弯。
- 贴着屏幕边的整块面板，挨着边的角是直的。
- 头像、单选点和圆钮是正圆，不跟着这几个数变。

```yaml
rounded:
  key: 3.33px               # --u-key-round 按钮
  panel: 5px                # --u-panel-round 面板、弹窗、提示条
  box: 3.33px               # --u-box-round 外框和输入框
  picture: 3.33px           # --u-pic-round 图
```

## Motion

从哪边出来，就往哪边收回去（用户 2026-12-27 同意）。收起比打开快一点，不耽误接着点。

| 什么在动 | 用哪个 | 怎么动 |
| --- | --- | --- |
| 贴边的面板、工具栏、换一节 | `--go-far`、`--out-far` | 整块滑进来，按原路退回。换一节只滑正文 |
| 中间的窗口、小菜单 | `--go`、`--out` | 从 0.96 倍放大，同时淡入 |
| 开关、分类、按钮 | `--tap` | 变色，圆钮滑过去 |

- 只动 `transform`、`translate`、`scale` 和 `opacity`，面板高矮跟着内容变时例外。
- 关掉就拿走的面板，把名字加进 `engine/runtime/panel-leave.mjs` 的 `PANELS`，才有收起的动作。收起时带 `data-leaving`，查“面板开着没有”要排除它。
- 面板滑动时不用 `scrollIntoView`，它会连整页一起横着滚。
- 不写“减少动效”的判断，这一条和 Google 的建议不同，是有意的。

```yaml
motion:
  surface-enter:            # --go
    duration: 200ms         # --u-show
    timingFunction: cubic-bezier(.2,.8,.2,1)    # --ease
  surface-exit:             # --out
    duration: 160ms         # --u-hide
    timingFunction: cubic-bezier(.4,0,1,1)      # --ease-out
  edge-enter:               # --go-far
    duration: 340ms         # --far-in
    timingFunction: cubic-bezier(.32,.72,0,1)   # --ease-far
  edge-exit:                # --out-far
    duration: 272ms         # --far-out
    timingFunction: cubic-bezier(.32,.72,0,1)   # --ease-far
  state-change:             # --tap
    duration: 160ms         # --u-tap
    timingFunction: cubic-bezier(.2,.8,.2,1)    # --ease
```

中间的窗口除了放大，还会滑 `--u-slide`（24px）的三分之一。

## Voice & Content Strategy

界面的字写简中，说读者看得懂的话，键上写点了会怎样。叫法和各处的固定写法在 [docs/product-rules.md](docs/product-rules.md)，这里不重抄。

## Iconography

图标从 `engine/runtime/icons.json` 取，缺的从 Phosphor 的 duotone 补，不自己画。

## Components

已有的组件和它们的写法，清单是 `scripts/ui-check.cjs` 的 `PARTS`。

### 要不要新写一个

动手前列出要用哪些已有组件、缺什么。按这个次序，前一条行就停：

1. 直接用已有的。
2. 只差大小或主次，给它加一种。
3. 几个拼起来。
4. 用途不同而且以后还会用到，才新写，并加进 `PARTS`。只用一次的留在那一页。

### 选哪一个

| 要做的事 | 用 |
| --- | --- |
| 点了会发生一件事 | 按钮 |
| 开和关 | 开关 |
| 两到四个里选一个 | 几选一 |
| 换一类内容看 | 分类 |
| 一格一格地调 | 加减 |
| 连着调，像音量 | 滑块 |
| 说一声就走，不用回答 | 提示条 |

### 按钮的状态

| 状态 | 样子 |
| --- | --- |
| 平时 | 没有底，只有图标或字 |
| 指到、展开着 | `--u-key-hover` 的浅底 |
| 开着、选中 | 底边一道 `--u-rail` 粗的强调色线 |
| 主要的那个 | 也是底边一道强调色线；并排的另一个用 1px 的灰线 |
| 键盘选中 | 2px 描边，顶上的键用 `--lab-focus`。不要去掉 |

```yaml
components:
  button:
    backgroundColor: "{colors.key}"
    textColor: "{colors.on-key}"
    rounded: "{rounded.key}"
    height: 44px
  button-hover:
    backgroundColor: "{colors.key-hover}"
  search-tag:               # 搜索里选中的条件
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.key}"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.on-surface}"
    rounded: "{rounded.panel}"
  segmented:
    backgroundColor: "{colors.box}"
    rounded: "{rounded.box}"
```

## Do's and Don'ts

- 先找已有的组件和变量，再动手写。
- 手机竖着、手机横着、电脑都看一遍。
- 不给按钮和列表的每一行垫底板。
- 不把强调色用在装饰上。
- 真有理由写死颜色或圆角的，在同一行或上一行写“规矩例外：原因”。
