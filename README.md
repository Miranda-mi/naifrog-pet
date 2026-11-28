# 奶蛙桌宠 · NaiFrog Pet

桌面宠物（Electron + Canvas 2D）。它会跟着你的鼠标转头、你打字时抱出小键盘、连续打字久了开始疲惫和生气、闲置后打盹、摸头会闭眼享受。

同一套渲染与状态机核心（`src/pet.js`）同时驱动两个形态：

| 形态 | 位置 | 说明 |
| --- | --- | --- |
| 单文件演示页 | [`demo/奶蛙桌宠-演示.html`](demo/奶蛙桌宠-演示.html) | 双击即看，离线、零依赖，右侧面板可强制预览各状态 |
| 桌面版 | [`app/`](app/) | Electron，透明置顶窗口 + 全局键盘感知 + 托盘菜单 |
| Codex 宠物包 | [`codex-pet/`](codex-pet/) | `pet.json` + 帧表，可直接放进 Codex App 当宠物 |

![十种状态](docs/previews/十种状态.jpg)

## 下载

安装包统一放在 [`naifrog-pet-download`](https://github.com/Miranda-mi/naifrog-pet-download)：

| 平台 | 文件 | 说明 |
| --- | --- | --- |
| macOS（Apple 芯片） | [`NaiFrogPet-1.0.2-arm64-mac.zip`](https://github.com/Miranda-mi/naifrog-pet-download/releases/latest) | 首次打开需解除隔离 + 授予「辅助功能」，见下文 |
| Windows x64 | [`NaiFrogPet-1.0.0-win.zip`](https://github.com/Miranda-mi/naifrog-pet-download/releases/latest) | 免安装，整包解压后双击 exe |
| 不想装 | [`demo/奶蛙桌宠-演示.html`](demo/奶蛙桌宠-演示.html) | 双击即看 |

---

## 快速开始

### 只看效果（不用装任何东西）

双击 `demo/奶蛙桌宠-演示.html`：在页面里随便打字，键盘会出现在手下面；点它的头是摸头，点身体会蹦一下；右侧面板可切换 75% / 100% / 125% / 150%，勾「10× 加速」可以快速看到 5 / 10 / 45 秒的情绪切换。

![演示页总览](docs/previews/演示页总览.png)

### 从源码跑桌面版

```bash
cd app
npm install
npm start
```

### 打包

```bash
cd app
npm run dist:mac     # 在 macOS 上执行，产出 arm64 zip / dir
npm run dist:win     # 建议在 Windows 上执行
```

打包前 `app/pet.js` 需要是最新的：`cp ../src/pet.js ./pet.js`（渲染核心双份存放，演示页由 `python3 tools/build_demo.py` 重新生成）。

---

## 行为与阈值

阈值都在 [`src/pet.js`](src/pet.js) 顶部的 `CFG`。

| 触发 | 表现 | 参数 |
| --- | --- | --- |
| 任意位置打字 | 26 帧循环，抱着奶油色小键盘敲，键帽气泡 + 身体轻压 | `assets/typing.webp` |
| 连续打字 ≥ 5s | 疲惫：慢敲、眼皮耷拉、有汗滴 | `tiredAt: 5` |
| 连续打字 ≥ 10s | 愤怒：边敲边生气，叠加 💢 + 蒸汽 + 抖动 | `angryAt: 10` |
| 停手 8s | 愤怒 / 疲惫回落待机 | `calmAfter: 8` |
| 闲置 45s | 打瞌睡：坐着呼吸，头顶飘小 z | `sleepAt: 45` |
| 鼠标靠近 | 整身跟随光标转（-90°~+90°，左右镜像），远离回正 | `yaw` 弹簧 + `nearHold` 滞回 |
| 点头顶 | 摸头：闭眼微笑 + 爱心星星，约 2.4s | `petHead()` |
| 闲置时点身体 | 蹦起 → 落地侧身，约 2.6s 后回待机 | `clickHold: 2.6` |
| 打字中点身体 | 不蹦跳，歪一下 + 「?」气泡 | — |

「连续」的定义：两次按键间隔 ≤ 3 秒算连续，超过 3 秒清零重计（`CFG.gap`）。

## 操作

- **拖动**：按住身体拖动换位置，位置会记住
- **右键**：菜单（大小 / 回右下角 / 键盘监听状态 / 打开辅助功能设置 / 退出）
- **托盘图标**：单击隐藏 / 显示
- **macOS 权限**：系统设置 → 隐私与安全性 → **辅助功能** → 勾选 `NaiFrogPet`。没授权时桌宠仍会显示、跟随鼠标、能摸头，但**完全不会对打字有反应**。给了权限还是不动，看 [docs/troubleshooting-typing.md](docs/troubleshooting-typing.md)

### 为什么是「辅助功能」而不是「输入监控」

容易踩的坑。看一眼依赖库的实际实现就清楚了：

- `uiohook-napi` 底层是 libuiohook，`input_hook.c:1176` 创建事件监听用的是 **`kCGEventTapOptionDefault`（主动 tap）**，不是 `kCGEventTapOptionListenOnly`
- `input_hook.c:1272` 在起循环前先调 `is_accessibility_enabled()`，也就是 `AXIsProcessTrustedWithOptions(kAXTrustedCheckOptionPrompt)`
- 校验不过就直接返回 `UIOHOOK_ERROR_AXAPI_DISABLED` 并打印 `hook_run [1405]: Accessibility API is disabled!`

主动 tap 要的是 **辅助功能**；只用「输入监控」是收不到任何键的——旧文档写错成输入监控，就是"给了权限还是没反应"的直接原因。

而且 `uIOhook.start()` 是异步的、**失败也不抛异常**，所以应用必须自己用 `systemPreferences.isTrustedAccessibilityClient(false)` 判断。本项目已按这个逻辑处理：没权限时顶部常驻一条可点击的提示、托盘显示「键盘监听：未开启」、点击直接跳到**辅助功能**页；用户在设置里勾上之后**不用重启**，最多 2 秒自动挂上钩子。

---

## 已知问题与修复：macOS 提示「已损坏」

**症状**：从 zip 解压后双击 `NaiFrogPet.app`，系统提示「应用已损坏，你应该将它移到废纸篓」，右键「打开」也无效。

**根因**（两处，必须一起修）：

1. **bundle 没有重新签名。** 主可执行文件里只剩 Electron 自带的 linker ad-hoc 签名，`Info.plist=not bound`、`Sealed Resources=none`，但 `_CodeSignature` 却存在。于是 `codesign` 校验直接失败：

   ```
   $ codesign --verify --deep --strict NaiFrogPet.app
   NaiFrogPet.app: code has no resources but signature indicates they must be present
   ```

   这种「签名结构损坏」被 Gatekeeper 统一报成「已损坏」，而不是「无法验证开发者」——所以右键「打开」也没有用。

2. **`ElectronAsarIntegrity` 记录的哈希与实际 `app.asar` 不一致**（asar 在打包后被替换过）。签名修好之后 Electron 才会真正启用 asar 完整性校验，哈希不对就会直接启动失败。

**修复**：仓库内提供可复现脚本 [`tools/fix_mac_bundle.sh`](tools/fix_mac_bundle.sh)。

```bash
./tools/fix_mac_bundle.sh /Applications/NaiFrogPet.app
```

它做四件事：清 quarantine / 扩展属性 → 把 `Info.plist` 里的 asar 哈希改成实际值 → 由内到外 ad-hoc 深度重签名 → 校验。

**修复后**：

```
$ codesign --verify --deep --strict NaiFrogPet.app
NaiFrogPet.app: valid on disk
NaiFrogPet.app: satisfies its Designated Requirement

$ spctl --assess --type execute NaiFrogPet.app
NaiFrogPet.app: rejected        # 未公证，但不再是「已损坏」
```

此时首次打开会落到正常的「无法验证开发者」流程：右键 App → **打开** → 再点「打开」；或直接清除隔离：

```bash
xattr -dr com.apple.quarantine /Applications/NaiFrogPet.app
```

> 彻底摆脱这一步只有一个办法：用 Apple Developer ID 证书签名并公证（`codesign --deep --options runtime` + `notarytool submit`）。本仓库的构建默认是 ad-hoc 签名。

## Windows

`NaiFrogPet-1.0.0-win.zip` 是 x64 免安装包：整包解压到固定目录后双击 `NaiFrogPet.exe`（不要只拷 exe 出来）。首次运行 SmartScreen 会拦，点「更多信息 → 仍要运行」。

## 已知限制

- 打字检测依赖 `uiohook-napi` 的低层键盘钩子，个别安全软件 / 游戏反作弊会拦截
- 视频素材自带键盘，逐键亮起失效，只剩键帽气泡
- 帧表的转身是**整身转**，不是只转头
- macOS 包仅 arm64；Intel Mac 需要 `npm run dist:mac -- --x64`
- 未做代码签名与公证，见上节
- **ad-hoc 签名会让 TCC 授权失效**：每次重新签名 cdhash 都变，macOS 认的是签名，所以升级安装包后要**重新授权一次**（先在列表里删掉旧的 `NaiFrogPet` 再重新勾选）。要彻底避免，得用固定的自签名证书或 Developer ID 签名
- **素材有两份且不完全一致**：`app/assets` 与 `assets` 里 `angry/hype/side/tired` 四个 webp 是不同版本（宽度差 1~2px），打包进 app 的是 `app/assets` 那份。改素材时注意不要只改一处

---

## 目录结构

```
.
├── app/                    Electron 桌面版（main / preload / renderer + pet.js）
│   ├── assets/             打包进 app.asar 的素材副本
│   └── build/              图标（icon.png / tray.png）
├── src/                    共用核心：pet.js（渲染 + 物理 + 状态机）、演示页
├── demo/                   演示页构建产物（单文件、离线）
├── codex-pet/              Codex App 宠物包（pet.json + 帧表）
├── assets/                 帧表 + 视频抽帧 + 情绪静帧
├── tools/                  prep_assets / grade_assets / build_demo / selftest / fix_mac_bundle
├── docs/                   演示页副本、预览图
└── 素材/gen/                Wan3 生成的原始视频
```

## 自测

```bash
node tools/selftest.js       # 状态机 16 项断言
```

---

## 素材与许可

- 交互 / 物理 / 输入架构参考 [KuroCat](https://github.com/chanke17/KuroCat)（MIT）
- 奶蛙帧表来自 [Nitrogen216/awesome_pets](https://github.com/Nitrogen216/awesome_pets)，该仓库**未声明许可证**
- 四张情绪图来自小红书，带原作者水印（已清理）；打字 / 愤怒 / 疲惫 / 睡觉视频由用户提供或通过百炼 Wan3 生成

**代码**（`app/`、`src/`、`tools/`）按 MIT 授权，见 [LICENSE](LICENSE)。
**素材不在代码许可范围内**：帧表与图片权利状态不明，视频为自用生成物，因此本项目**仅建议个人自用，不要商用或二次分发**。详见 [ASSETS-NOTICE.md](ASSETS-NOTICE.md)。
