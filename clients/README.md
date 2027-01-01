# 剧情阅读器客户端

两个客户端都是外壳，网页代码只有一份，仍在 `src/` 和 `engine/`。

## 选型

| 端 | 采用 | 比较过的方案 |
| --- | --- | --- |
| Windows | Electron 45.8.2（MIT，Chromium 156、Node 24.24），用 `@electron/packager` 20.3.1（BSD-2）出免安装版 | Tauri 2（MIT/Apache）外壳更小，但要装 Rust，并要另带一份 Node 或把现有服务用 Rust 重写。现有服务是 Node 写的，Electron 能原样使用。`electron-builder` 能出安装程序，但要多下载 NSIS 等工具；一个人本机使用，解压即用就够 |
| 安卓 | 系统 WebView 加一个薄的 Java 外壳，AGP 9.5.3、Gradle 9.6.0，不引入第三方运行库 | Capacitor 9（MIT）的长处是现成插件，但它自带的本地文件服务只认安装包里的目录。这里要的是“安装包、手机文件夹、电脑”三处取资源，还要自己处理分段请求，用它就得替换掉核心部分。`WebViewAssetLoader` 的接口拿不到 Range 请求头，视频不能拖动 |

三个官方来源：Electron `protocol.handle`、AGP 9.5 兼容表、`WebViewClient.shouldInterceptRequest`。

## 目录

| 位置 | 内容 |
| --- | --- |
| `clients/shared` | 两端共用：资源包查找、静态导出、按章资源清单、进度导入导出、注入页面的小脚本、检查 |
| `clients/windows` | Electron 主进程、服务进程、启动页、打包脚本 |
| `clients/android` | Gradle 工程，Java 源码 |

安装包、APK、导出的剧情数据和测试签名都不进 Git。

## 资源怎么放、怎么取

- 页面地址两端都固定为 `https://pgr.localhost`。进度按地址保存，地址不变，进度就不会丢。
- **Windows**：安装目录里只有程序，不带游戏素材。第一次运行从程序所在位置往上找 `private/releases`，找不到就让用户选文件夹。现有的 `site-server.cjs` 跑在单独进程里，通过命名管道通信，不开网络端口。
- **安卓**：构建时用同一个 `openRelease` 把页面、脚本、目录、全部剧情和搜索数据导出成静态文件放进 APK，另带几章的图片和声音。其余资源依次从这些地方找：安装包、已下载、用户选的手机文件夹、用户填的电脑地址。
- **按章下载**：导出时为每章生成一份“文件名、大小、SHA-256”清单。下载就是按清单逐个 GET，再校验哈希。清单第一项“目录与地图素材”（约 400 MB）是所有关卡地图的图片；不下载也能读剧情，只是离线时部分地图缺图。

## 对网页代码的改动

- `scripts/assemble.cjs`：三个需要 esbuild 的片段可以提前编译后传入，客户端就不用带编译器。网页版不传，行为不变。
- `scripts/site-server.cjs`：`openRelease` 多返回组装好的文件表，供导出使用。

## 构建

工具和成品放在仓库外面：`<主仓库的上一级>/client-tools` 与 `client-builds`。用 `PGR_CLIENT_TOOLS`、`PGR_CLIENT_BUILDS` 可以换位置。需要 Node 24 以上、仓库已执行 `npm ci`，以及 `assets.lock.json` 指定的资源包。

Windows：

```powershell
node clients/windows/install-tools.cjs   # 只需一次
node clients/windows/build.cjs
```

成品是 `client-builds/windows/战双剧情文库-win32-x64` 文件夹，双击里面的 `战双剧情文库.exe`。整个文件夹可以移动。没有代码签名，拷到别的电脑时 Windows 可能提示“未知发布者”。

安卓：

```powershell
node clients/android/install-tools.cjs --jdk "<JDK 17 以上的目录>" --accept-android-sdk-license   # 只需一次
node clients/android/build.cjs            # 日常使用的 APK
node clients/android/build.cjs --debug    # 自动测试用的 APK
```

`--chapters pgr-1000,pgr-1001` 指定内置章节，`--keep-export` 只改了 Java 时跳过导出。IntelliJ IDEA 自带的 JDK（安装目录里的 `jbr`）可以用。首次打包约 6 分钟，之后不到 1 分钟；调试版和日常版各算一次首次。

APK 用构建时在 `client-builds/android` 生成的本地测试密钥签名。**密钥文件丢了就不能覆盖安装旧版**，只能卸载重装，手机上的进度要先导出。

## 更新

1. 拉取新代码；资源包有新版本时，照 `assets.lock.json` 放好。
2. 重新执行对应的 `build.cjs`。
3. Windows：退出程序，用新文件夹替换旧文件夹。安卓：直接安装新 APK 覆盖。

进度不在程序文件夹里：Windows 在 `%APPDATA%\PGR Story`，安卓在应用自己的数据里。两端都能导出和导入同一种进度文件，也可以互相搬。

## 检查

| 命令 | 内容 | 需要 |
| --- | --- | --- |
| `node clients/windows/check.cjs` | 服务进程、管道、分段请求、共享配对码、进度文件 | 资源包 |
| `node clients/windows/test-app.cjs` | 真实程序：启动、目录、地图、声音、全屏、退出再续读、内存、截图 | 已打包，Playwright |
| `node clients/shared/check-export.cjs <client-builds>/android/assets` | 按章清单与播放器实际请求对照；用 Edge 模拟手机走一遍 | 已导出，Playwright |
| `node clients/android/test-app.cjs <adb 设备号>` | 真实 APK：声音、视频跳播、返回键、横竖屏、刘海、全屏、切后台、连接电脑、按章下载、手机文件夹、进度文件、省电画质 | 调试版 APK 已安装，**会清空该设备上本应用的数据** |

## 手机端须知

- 需要 Android 8 以上。系统 WebView 建议 111 以上；110 实测能用，程序会提示一次。
- 客户端设置：在目录首页按返回键，或长按桌面图标。
- 内存小于约 3.5 GB 的手机自动用省电画质，也可以在客户端设置里手动选。
- 连接电脑：Windows 客户端“资源 → 共享给手机”，在手机上填地址和 8 位配对码。只接受局域网地址，内容不加密，请只在自己家的网络里用。
