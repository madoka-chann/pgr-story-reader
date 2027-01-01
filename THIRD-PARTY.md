# 第三方组件 / Third-party components

各组件用各自的许可证，不受本仓库 MIT 许可影响。Each component keeps its own license.

## 已经在仓库里的代码 / Included in this repository

许可证全文在 [THIRD-PARTY-LICENSES.txt](THIRD-PARTY-LICENSES.txt)。Full texts are in that file.

| 组件 Component | 许可证 License | 在哪里 Where |
| --- | --- | --- |
| React、React DOM、Scheduler、use-sync-external-store | MIT | `engine/shell/ui.js` |
| Base UI、Floating UI、Babel runtime、Reselect | MIT | `engine/shell/ui.js` |
| shadcn/ui 组件、cn、clsx、tailwind-merge、Sonner | MIT | `engine/shell/ui.js`、`engine/shell/ui` |
| class-variance-authority | Apache-2.0 | `engine/shell/ui.js` |
| Lucide | ISC（部分图标 some icons: MIT, Feather） | `engine/shell/ui.js` |
| Tailwind CSS、tw-animate-css | MIT | `engine/shell/ui.css` |
| Phosphor Icons 2.1.1 | MIT | `engine/runtime/icons.json` |
| daisyUI 5.8.3（窗口和手机外框的样式 mockup styles） | MIT | `engine/runtime/game-directory.css` |

## 安装时由 npm 下载的 / Downloaded by npm

| 组件 Component | 许可证 License |
| --- | --- |
| React、React DOM、Base UI、Floating UI、Reselect、three.js、Workbox、@khmyznikov/pwa-install、inapp-spy | MIT |
| Lit、@lit/react、@lit/reactive-element、@lit-labs/ssr-dom-shim | BSD-3-Clause |
| idb | ISC |
| esbuild（只在构建时用 build only） | MIT |
| TypeScript（只在构建时用 build only） | Apache-2.0 |

完整清单和版本在 `package-lock.json`。客户端外壳另有 `clients/windows/package-lock.json`。
The full list with versions is in `package-lock.json`; the desktop client has its own lock file.

## 不在仓库里的 / Not included

演出模块能播放 Spine 动画，但仓库里没有 Spine Runtimes。要用 Spine 动画，请自己取得运行库，并遵守 [Spine Runtimes License](https://esotericsoftware.com/spine-runtimes-license)。
The stage can play Spine animations, but the Spine Runtimes are not included. To use them, obtain the runtime yourself and follow its license.
