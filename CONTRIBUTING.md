# 参与指南

[English summary](#english-summary)

欢迎报问题、提建议、改代码、补译文。这里由一个人业余维护，回复可能要等几天。

## 不能带进来的东西

仓库里没有游戏素材，以后也不收。代码、issue、PR 和附件里都不要放：

- 游戏的图片、音乐、配音、影片、模型和解包文件，也不要贴下载地址。
- 成段的剧情原文。报问题时引用出错的那一句就够了。

可以贴阅读器出错那一页的截图，把问题拍清楚就行。

## 报问题、提建议

到 [issue 页面](https://github.com/madoka-chann/pgr-story-reader/issues/new/choose)选一张表单填。安全漏洞不要公开发，看 [SECURITY.md](SECURITY.md)。

## 改代码

1. 改动大的先开 issue 说一声，免得白做。小修小补直接提 PR。
2. 复制（fork）仓库，按 [README](README.md) 跑起来。不用素材，网站会用示例章。
3. 执行一次 `git config core.hooksPath .githooks`，提交时会自动检查。
4. 在自己的分支上改，一个 PR 只做一件事。改界面前先看 [DESIGN.md](DESIGN.md)。想改现有的行为，先在 [docs/product-rules.md](docs/product-rules.md) 里搜一下，写着“用户决定”的要先开 issue 问。
5. 跑 `npm run check`，再提 PR，写明改了什么、怎么试的、哪些没试。

`npm run check:assets` 和多数浏览器测试要正式素材，你跑不了没关系，由维护者合并前跑。界面的新字只写简中也行，译文可以一起补。

第一次来的人提了 PR，要等维护者点同意，GitHub 上的检查才会开始。合并时会压成一个提交，用 PR 的标题。

## 提交和 PR 的格式

PR 标题和进 `main` 的提交用同一种写法，分支上自己的提交随意：

```text
类型(范围): 中文写的具体结果
```

```text
fix(reader): 手机横屏时选项不再被底栏挡住
feat(maps): 地图可以双指缩放
docs: 参与指南写清提交格式
refactor(storage)!: 书签换成新格式，旧书签打开时自动转换
```

| 类型 | 用在 |
| --- | --- |
| `feat` | 读者能用到的新东西 |
| `fix` | 修好一个问题 |
| `perf` | 更快、更省内存或流量 |
| `style` | 只改界面的样子 |
| `refactor` | 整理代码，读者看不出变化 |
| `docs` | 说明文档、公告 |
| `test` | 只改测试 |
| `build` | 依赖、构建、打包 |
| `ci` | GitHub 上的自动检查 |
| `chore` | 其他杂事 |
| `revert` | 撤回以前的提交 |

- 范围写改的是哪一块，用英文小写，可以不写。常用的有 `reader`、`stage`、`library`、`maps`、`voice`、`i18n`、`clients`。
- 标题写改完以后的结果，不超过 60 个字，末尾不加句号。
- 旧链接、书签、阅读进度或素材格式会受影响的，在冒号前加 `!`，正文写怎么过渡。
- 正文和标题空一行，只写从改动里看不出来的原因。对应的 issue 写 `Fixes #编号`。
- 提交和 PR 用中文写。不会中文就用英文，类型照写，合并时由维护者把标题改成中文。

格式不对时，检查只提醒，不会拦。

## 用 AI 写的

可以用 AI，由你负责：

- 在 PR 里写一句用了什么工具、用在哪里。不要写进提交信息，那里不留 AI 署名。
- 每处改动你都看过、看得懂，也自己跑过。说明和回复用自己的话写。
- 不收没有人看过、由 AI 自动提交的 issue 和 PR。

## 许可

你提交的内容按本仓库的 [MIT 许可](LICENSE)发布，你要有权这样做。用了别人的代码，写明出处和许可。

## 维护者收 PR 时

1. 先看完代码，再在自己的电脑上运行。外来代码能读到电脑上的文件。
2. 改了 `.github`、`.githooks`、`AGENTS.md`、`CLAUDE.md`、`package.json` 或锁文件的，这几处单独看。
3. 在有素材的电脑上跑 `npm run check:changed`。
4. 压成一个提交合并，标题照[上面的格式](#提交和-pr-的格式)，删掉正文里的 AI 署名。

## English summary

Issues and pull requests in English are welcome.

- Never include game assets, extracted files, download links or long passages of story text, in code or in attachments. A screenshot of the broken page is fine.
- Open an issue before a large change. Keep each pull request to one thing.
- You do not need the game assets: the site falls back to a sample chapter. Run `npm run check` before opening a pull request and say what you did not test.
- AI tools are allowed. Say in the pull request which one you used, understand and test every change yourself, and leave AI attribution lines out of commit messages. Unreviewed, fully automated submissions are closed.
- Report security problems privately, see [SECURITY.md](SECURITY.md). Contributions are released under the [MIT license](LICENSE).
