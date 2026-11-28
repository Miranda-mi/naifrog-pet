#!/usr/bin/env python3
"""最小 asar 打包器（只用于在无 Node 环境里替换 asar 内个别文件）。

用法: python3 asar_patch.py <in.asar> <out.asar> <zip-internal-path>=<local file> [...]

- 保留原始 JSON 树、键顺序、unpacked 标记
- 只替换指定文件，重算 size / offset / integrity(sha256 + 4MiB blocks)
- 其余文件字节原样保留
"""
import hashlib
import json
import struct
import sys

BLOCK = 4194304


def integrity(data):
    blocks = [hashlib.sha256(data[i:i + BLOCK]).hexdigest() for i in range(0, len(data), BLOCK)] or \
             [hashlib.sha256(b"").hexdigest()]
    return {"algorithm": "SHA256", "hash": hashlib.sha256(data).hexdigest(),
            "blockSize": BLOCK, "blocks": blocks}


def load(path):
    d = open(path, "rb").read()
    magic, header_size, json_payload_len, json_len = struct.unpack("<4I", d[:16])
    if magic != 4:
        raise SystemExit("unexpected asar magic %r" % magic)
    tree = json.loads(d[16:16 + json_len].decode("utf-8"))
    base = 8 + header_size
    return tree, d[base:]


def split_data(node, raw, pref="", out=None):
    """按树的顺序把数据区切成 {path: bytes}。"""
    if out is None:
        out = {}
    for name, ent in node.get("files", {}).items():
        path = pref + "/" + name
        if "files" in ent:
            split_data(ent, raw, path, out)
        elif ent.get("unpacked"):
            continue
        else:
            off = int(ent["offset"])
            out[path] = raw[off:off + int(ent["size"])]
    return out


def repack(tree, files):
    """按树的顺序重算 offset，返回 bytes。"""
    blobs = []

    def walk(node, pref=""):
        for name, ent in node.get("files", {}).items():
            path = pref + "/" + name
            if "files" in ent:
                walk(ent, path)
                continue
            if ent.get("unpacked"):
                continue
            data = files[path]
            ent["size"] = len(data)
            ent["offset"] = str(sum(len(b) for b in blobs))
            ent["integrity"] = integrity(data)
            blobs.append(data)

    walk(tree)
    data = b"".join(blobs)

    js = json.dumps(tree, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    payload = struct.pack("<I", len(js)) + js
    payload += b"\0" * ((4 - len(payload) % 4) % 4)
    pickle_b = struct.pack("<I", len(payload)) + payload
    return struct.pack("<II", 4, len(pickle_b)) + pickle_b + data


def main(argv):
    if len(argv) < 4:
        raise SystemExit(__doc__)
    src, dst = argv[1], argv[2]
    tree, raw = load(src)
    files = split_data(tree, raw)
    for spec in argv[3:]:
        path, local = spec.split("=", 1)
        if not path.startswith("/"):
            path = "/" + path
        if path not in files:
            raise SystemExit("asar 里没有 %s" % path)
        files[path] = open(local, "rb").read()
        print("replaced %-20s %6d bytes" % (path, len(files[path])))
    out = repack(tree, files)
    open(dst, "wb").write(out)
    print("wrote %s (%d bytes, %d files)" % (dst, len(out), len(files)))


if __name__ == "__main__":
    main(sys.argv)
