# 打字没反应？三步解决

> 适用于 **1.0.2 及以后**。如果你装的是 1.0.1 或更早，先换 1.0.2（旧版提示指向了错误的设置页）。

## 结论

奶蛙收不到打字，**几乎一定是没给「辅助功能」权限**——不是「输入监控」。

| 你给的是 | 结果 |
| --- | --- |
| 输入监控 | ❌ 一个键都收不到（旧文档写错了） |
| 辅助功能 | ✅ 正常 |
| 两个都给 | ✅ 正常（多给一个无害） |

## 为什么（不是猜的）

`uiohook-napi` 底层是 libuiohook，源码在
`app.asar.unpacked/node_modules/uiohook-napi/libuiohook/src/darwin/input_hook.c`：

- **第 1176 行**：`CGEventTapCreate(..., kCGEventTapOptionDefault, ...)`
  —— 建的是**主动 tap**，不是 `kCGEventTapOptionListenOnly`
- **第 1271–1272 行**：起循环前先 `if (is_accessibility_enabled())`，
  实现是 `AXIsProcessTrustedWithOptions(kAXTrustedCheckOptionPrompt)`
- 不通过就返回 `UIOHOOK_ERROR_AXAPI_DISABLED`，stderr 打印
  `hook_run [1405]: Accessibility API is disabled!`

macOS 的规则：**主动 tap 要「辅助功能」，「输入监控」只对 listen-only tap 有效。**

还有一个坑：`uIOhook.start()` 是异步的，**失败也不抛异常**。所以应用必须自己判断
AX 状态，否则界面会显示"已开启"但实际什么都没收到。1.0.2 已经改成先判断再启动。

## 操作

### 1. 只留一份 App，放在固定位置

TCC 是按 **代码签名 + 路径** 认应用的。同时有好几份 `NaiFrogPet.app`
（Downloads 里一份、解压目录又一份）时，你给 A 授权、跑的是 B，就永远不生效。

```bash
# 建议：统一放到 /Applications，其余副本删掉
mv ~/Downloads/奶蛙桌宠-交付包/mac/NaiFrogPet.app /Applications/ 2>/dev/null
```

### 2. 开「辅助功能」

系统设置 → 隐私与安全性 → **辅助功能** → 勾选 `NaiFrogPet`

入口也可以从奶蛙右键菜单点「打开辅助功能设置…」。

**列表里要是看不到它**：手动点 `+` 添加 `/Applications/NaiFrogPet.app`。

**列表里有、勾着、但还是不行**：这份授权是给旧签名准备的（重新打包后 cdhash 变了）。
先把这条 `−` 删掉，关掉设置窗口，再重新打开奶蛙、按提示重新授权一次。

### 3. 不用重启 App

1.0.2 每 2 秒轮询一次权限，勾上后**最多 2 秒**自动挂上键盘钩子：
顶部那条提示会消失，右键菜单变成「键盘监听：已开启」。

## 自己验证（不用猜）

应用会把 hook 状态写进它自己的配置文件：

```bash
cat ~/Library/Application\ Support/naifrog-desktop-pet/naifrog-pet.json
```

```jsonc
{
  "hookOk": false,
  "hookMsg": "需要「辅助功能」权限：系统设置 → 隐私与安全性 → 辅助功能 → 勾选 NaiFrogPet"
}
```

- `hookOk: false` + 上面这条 → 权限没给（或给到了另一份副本）
- `hookOk: true` → 钩子已挂上；这时打字还不跟手，才需要往别处查（比如窗口被别的 App 抢焦点、或者你打的字落在一个不做键盘事件的输入法里）

## 还是不行？

按顺序看：

1. 右键菜单第一行状态是「键盘监听：已开启」还是「未开启」
2. 上面那个 json 的 `hookOk`
3. 把 App 从 `/Applications` 挪出去再放回来（强制刷新 TCC 记录），重新授权

如果 `hookOk: true` 但奶蛙仍然不动，那就是别的问题，把 json 内容发给维护者。
