#!/bin/bash
# ---------------------------------------------------------------
# 修复 NaiFrogPet.app 在 macOS 上提示「已损坏 / is damaged」的问题
#
# 根因（两处，缺一不可）：
#   1) app bundle 没有重新签名：主可执行文件里只剩 Electron 自带的
#      linker ad-hoc 签名（Info.plist=not bound，Sealed Resources=none），
#      但 bundle 里却有 _CodeSignature。于是 codesign 校验失败：
#      "code has no resources but signature indicates they must be present"
#      Gatekeeper 把这种「签名损坏」直接报成「应用已损坏」。
#   2) Info.plist 里 ElectronAsarIntegrity 记录的 app.asar 哈希与
#      实际 app.asar 不一致（asar 在打包后又被替换过）。签名修好后
#      Electron 会真正启用 asar 完整性校验，哈希不对会启动失败。
#
# 本脚本做：清 quarantine/扩展属性 → 校正 asar 哈希 → ad-hoc 深度重签名
#          → 校验
#
# 用法： ./fix_mac_bundle.sh /path/to/NaiFrogPet.app
# ---------------------------------------------------------------
set -euo pipefail

APP="${1:-}"
if [ -z "$APP" ] || [ ! -d "$APP" ]; then
  echo "用法: $0 /path/to/NaiFrogPet.app" >&2
  exit 64
fi
APP="${APP%/}"
echo "==> 目标: $APP"

# 1) 清掉下载解压带来的 quarantine 与其它扩展属性
xattr -cr "$APP"

# 2) 校正 ElectronAsarIntegrity 哈希
python3 - "$APP" <<'PY'
import plistlib, hashlib, sys, os
app = sys.argv[1]
plist_path = os.path.join(app, 'Contents', 'Info.plist')
asar = os.path.join(app, 'Contents', 'Resources', 'app.asar')
if not os.path.exists(asar):
    sys.exit('找不到 Contents/Resources/app.asar，这不是 Electron 应用？')
with open(plist_path, 'rb') as f:
    p = plistlib.load(f)
actual = hashlib.sha256(open(asar, 'rb').read()).hexdigest()
node = p.setdefault('ElectronAsarIntegrity', {}).setdefault('Resources/app.asar', {})
old = node.get('hash')
node['hash'] = actual
node.setdefault('algorithm', 'SHA256')
with open(plist_path, 'wb') as f:
    plistlib.dump(p, f, fmt=plistlib.FMT_BINARY, sort_keys=False)
print(f"    asar 哈希: {old} -> {actual}" + ("  (无需改动)" if old == actual else "  (已修正)"))
PY

# 3) 由内到外 ad-hoc 重签名
echo "==> 签名内嵌原生模块"
find "$APP" -name "*.node" -print0 | while IFS= read -r -d '' n; do
  codesign --force --sign - --timestamp=none "$n" >/dev/null 2>&1 || true
done

echo "==> 深度签名 app bundle"
codesign --force --deep --sign - --timestamp=none "$APP"

# 4) 校验
echo "==> 校验"
codesign --verify --deep --strict --verbose=1 "$APP"
echo "    ✅ 签名有效（ad-hoc，未公证）"
echo
echo "提示：ad-hoc 签名不等于苹果公证。首次打开仍需："
echo "      右键 App → 打开 → 再点「打开」；"
echo "      或终端执行： xattr -dr com.apple.quarantine \"$APP\""
