# 奶蛙桌宠 · NaiFrog Pet

一只住在桌面上的奶蛙：你打字它跟着敲键盘，鼠标靠近它会整身转过来看你，连续打字久了会疲惫、生气，闲置一会儿就坐着打盹，点它的头顶可以摸头。

同一个渲染核心（`src/pet.js`）同时驱动两种形态：

| 形态 | 位置 | 说明 |
| --- | --- | --- |
| 桌面版 | `app/` → 下文「下载」 | Electron：透明置顶窗口 + 全局键盘感知 + 托盘菜单 |
| 单文件演示页 | [`demo/奶蛙桌宠-演示.html`](demo/奶蛙桌宠-演示.html) | 双击即看，离线零依赖，右侧面板可强制预览各状态 |
| Codex 宠物包 | [`codex-pet/`](codex-pet/) | `pet.json` + 帧表，可直接放进 Codex App |

![十种状态](docs/previews/十种状态.jpg)

---

## 下载

| 平台 | 文件 | 版本 | 大小 |
| --- | --- | --- | --- |
| macOS（Apple 芯片 M1/M2/M3/M4） | [**NaiFrogPet-1.0.2-arm64-mac.zip**](https://github.com/Miranda-mi/naifrog-pet/releases/download/v1.0.2/NaiFrogPet-1.0.2-arm64-mac.zip) | 1.0.2 | 119.5 MB |
| Windows（64 位） | [**NaiFrogPet-1.0.0-win.zip**](https://github.com/Miranda-mi/naifrog-pet/releases/download/v1.0.2/NaiFrogPet-1.0.0-win.zip) | 1.0.0 | 150.7 MB |
| Linux（x86_64） | [**NaiFrogPet-1.0.2-linux-x86_64.AppImage**](https://github.com/Miranda-mi/naifrog-pet/releases/download/v1.0.2/NaiFrogPet-1.0.2-linux-x86_64.AppImage) | 1.0.2 | 125 MB |
| Linux（x86_64，免 AppImage） | [**NaiFrogPet-1.0.2-linux-x64.tar.gz**](https://github.com/Miranda-mi/naifrog-pet/releases/download/v1.0.2/NaiFrogPet-1.0.2-linux-x64.tar.gz) | 1.0.2 | 119 MB |

也可以直接去 [Releases](../../releases) 页。安装包不进 git（GitHub 单文件 100MB 限制），只挂 Release。

```
88da334b3e229d9b974fe0696d3755787204e84e8e5616eb98ef4a8951399973  NaiFrogPet-1.0.2-arm64-mac.zip
589e50738470bd2b20f91de6469891767847d48f7eb498f837477f71e80536d2  NaiFrogPet-1.0.0-win.zip
```

> Windows 包仍是 1.0.0：那一版没有 mac 的签名/权限问题，静态校验无异常，未做改动。

## 安装

### macOS（三步）

1. 解压 `NaiFrogPet-1.0.2-arm64-mac.zip`，把 `NaiFrogPet.app` 拖进「应用程序」
2. 清除隔离属性（未公证，只需做一次）：

   ```bash
   xattr -dr com.apple.quarantine /Applications/NaiFrogPet.app
   ```

   或者：右键 App → **打开** → 再点「打开」
3. **授予「辅助功能」权限**：系统设置 → 隐私与安全性 → **辅助功能** → 勾选 `NaiFrogPet`

   > ⚠️ 是「辅助功能」，**不是**「输入监控」。给错了打字不会有任何反应——原因见下文。
   > 奶蛙右键菜单里有「打开辅助功能设置…」可直接跳转。授权后 2 秒内自动生效，不用重启。

没授权时奶蛙照样会显示、跟随鼠标、能摸头，只是不会对打字有反应。

### Windows

整包解压到固定文件夹（**不要**只把 exe 单独拷出来，同目录 dll / resources 必须一起），双击 `NaiFrogPet.exe`；SmartScreen 拦截时点「更多信息 → 仍要运行」。托盘区会出现奶蛙图标。

### Linux（x86_64）

**方式一：AppImage（推荐，免安装）**

```bash
chmod +x NaiFrogPet-1.0.2-linux-x86_64.AppImage
./NaiFrogPet-1.0.2-linux-x86_64.AppImage
```

如果提示 `The SUID sandbox helper binary was found, but is not configured correctly`（Ubuntu 24.04+ 常见），加参数即可：

```bash
./NaiFrogPet-1.0.2-linux-x86_64.AppImage --no-sandbox
```

**方式二：tar.gz（解压即用）**

```bash
tar -xzf NaiFrogPet-1.0.2-linux-x64.tar.gz
cd NaiFrogPet-1.0.2-linux-x64
./naifrog-pet
```

若要避免 `--no-sandbox`，修好沙箱权限：

```bash
sudo chown root:root chrome-sandbox && sudo chmod 4755 chrome-sandbox
./naifrog-pet
```

**Linux 注意**：需要 X11（或 XWayland）——键盘钩子走 XRecord，**原生 Wayland 会话下抓不到其它应用的按键**；透明窗口依赖合成器，没有合成器时背景会变黑。托盘图标在部分桌面环境需要 `libappindicator3`。

---

## 怎么玩

| 操作 | 反应 | 阈值 |
| --- | --- | --- |
| 任意软件里打字 | 抱出迷你键盘跟着敲，键帽气泡 + 身体轻压 | — |
| 连续打字 ≥ 5s | 累瘫：慢敲、眼皮耷拉、流汗 | `tiredAt: 5` |
| 连续打字 ≥ 10s | 生气：边敲边瞪你，头上两枚 💢 | `angryAt: 10` |
| 停手 8s | 情绪回落 | `calmAfter: 8` |
| 闲置 45s | 坐着打盹，头顶飘小 z | `sleepAt: 45` |
| 鼠标靠近 | 整身跟随光标转（±90°，左右镜像），远离回正 | `yaw` 弹簧 + `nearHold` |
| 点头顶 | 摸头：闭眼微笑 + 爱心，约 2.4s | `petHead(2.4)` |
| 闲置时点身体 | 蹦起 → 落成侧身，约 2.6s | `clickHold: 2.6` |
| 打字中点身体 | 不蹦跳，歪一下 + 「?」气泡 | — |
| 按住拖动 | 换位置，会记住 | — |
| 右键 / 托盘图标 | 菜单、大小（75/100/125/150%）、显隐、退出 | — |

阈值都在 [`src/pet.js`](src/pet.js) 顶部的 `CFG`。「连续」= 两次按键间隔 ≤ 3 秒。

---

## 为什么是「辅助功能」而不是「输入监控」

这是最容易踩的坑，也是 1.0.2 修掉的问题。看依赖库源码就能确认：

- `uiohook-napi` 底层是 libuiohook，`libuiohook/src/darwin/input_hook.c:1176` 创建事件监听用的是 **`kCGEventTapOptionDefault`（主动 tap）**，不是 `kCGEventTapOptionListenOnly`
- `input_hook.c:1272` 起循环前先调 `is_accessibility_enabled()` → `AXIsProcessTrustedWithOptions()`
- 校验不过直接返回 `UIOHOOK_ERROR_AXAPI_DISABLED`，日志打印 `hook_run [1405]: Accessibility API is disabled!`

主动 tap 要的是 **辅助功能** TCC 项；只给「输入监控」一个键都收不到。旧版文档和提示都指向输入监控，就出现了"给了权限还是没反应"。

此外 `uIOhook.start()` 是异步的、**失败也不抛异常**，所以应用必须自己判断 AX 状态，否则界面会显示"已开启"却什么都没挂上。1.0.2 已改为：先判断再启动、顶部常驻提示直到授权、授权后轮询 2 秒自动挂钩子。

**自查**（不用猜）：

```bash
cat ~/Library/Application\ Support/naifrog-desktop-pet/naifrog-pet.json
```

`"hookOk": false` → 权限没给，或给到了另一份 App 副本；`true` → 钩子已挂上。

---

## 从源码运行 / 打包

```bash
cd app
npm install
npm start            # 开发运行（需要 Node 18+）

npm run dist:mac     # 在 macOS 上执行，产出 arm64 zip / dir
npm run dist:win     # 建议在 Windows 上执行
npm run dist:linux   # AppImage + tar.gz（可在 macOS 交叉打 x64）
```

打包前 `app/pet.js` 要同步：`cp ../src/pet.js ./pet.js`；演示页由 `python3 tools/build_demo.py` 重新生成。

改阈值：`src/pet.js` 顶部 `CFG`。

## 目录结构

```
├── app/                    Electron 桌面版（main / preload / renderer + pet.js）
│   ├── assets/             打包进 app.asar 的素材副本
│   └── build/              图标（icon.png / tray.png）
├── src/                    共用核心：pet.js（渲染 + 物理 + 状态机）、演示页
├── demo/                   演示页构建产物（单文件、离线）
├── codex-pet/              Codex App 宠物包（pet.json + 帧表）
├── assets/                 帧表 + 视频抽帧 + 情绪静帧
├── tools/                  prep_assets / grade_assets / build_demo / selftest / fix_mac_bundle / asar_patch
├── docs/                   演示页副本、预览图、排查文档
└── 素材/gen/               原始视频（Wan3 生成）
```

## 自测

```bash
node tools/selftest.js       # 状态机 16 项断言
```

## 历史修复记录

| 版本 | 修了什么 |
| --- | --- |
| 1.0.2 | **打字不跟手**：根因是要「辅助功能」权限而非「输入监控」；改为授权后自动生效、状态落盘可自查 |
| 1.0.1 | **macOS 提示「已损坏」**：bundle 未重新签名（`codesign` 报 `code has no resources but signature indicates they must be present`）+ `ElectronAsarIntegrity` 哈希与 `app.asar` 不符。修复脚本见 [`tools/fix_mac_bundle.sh`](tools/fix_mac_bundle.sh)，细节见 [`docs/`](docs/) |

## 已知限制

- macOS 包仅 arm64；Intel Mac 需 `npm run dist:mac -- --x64`
- Linux 包仅 x86_64（AppImage + tar.gz）；deb / rpm 需在 Linux 主机上打（macOS 缺 GNU tar，fpm 跑不起来）
- 未做苹果公证：首次打开要走上面第 2 步
- **换新版本后要重新授权一次**：macOS 按代码签名认应用，ad-hoc 重签后 cdhash 变了，旧授权失效。列表里若已有 `NaiFrogPet` 但没反应，先 `−` 删掉再重新添加
- 打字检测依赖系统级键盘钩子，个别安全软件 / 游戏反作弊会拦截
- 帧表的转身是**整身转**，不是只转头（素材本身如此）
- 视频素材自带键盘，逐键亮起失效，只剩键帽气泡

## 使用限制
本项目**仅限个人自用，请勿商用或二次分发**。
