#!/usr/bin/env python3
"""
本机发布服务 —— 只监听 127.0.0.1，不发到公网。

职责：
  1. 把仓库根目录当静态站点服务（这样 /admin/ 和 /assets/ 都能正常加载）
  2. 提供 /api/* 接口，用本机的 git + SSH 完成提交推送

用法：python3 admin/server.py [--port 4321] [--no-open]
"""

import argparse
import base64
import json
import os
import re
import subprocess
import sys
import threading
import webbrowser
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse, parse_qs, unquote

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 4321

POSTS_DIR = "_posts"
DRAFTS_DIR = "_drafts"
IMAGES_DIR = os.path.join("assets", "images")

SAFE_PATH = re.compile(r"^(_posts|_drafts)/[A-Za-z0-9\u4e00-\u9fa5._-]+\.md$")
SAFE_IMAGE = re.compile(r"^[A-Za-z0-9._-]+\.(png|jpg|jpeg|gif|webp)$")


# ---------------------------------------------------------------- git helpers

def git(*args, timeout=120):
    p = subprocess.run(
        ["git"] + list(args),
        cwd=ROOT,
        capture_output=True,
        text=True,
        timeout=timeout,
    )
    return p.returncode, (p.stdout or "") + (p.stderr or "")


def repo_info():
    _, remote = git("remote", "get-url", "origin", timeout=20)
    _, branch = git("rev-parse", "--abbrev-ref", "HEAD", timeout=20)
    _, dirty = git("status", "--porcelain", timeout=30)
    _, origin_url = git("remote", "get-url", "origin", timeout=20)

    name = os.path.basename(ROOT)
    site = ""
    if name.endswith(".github.io"):
        site = "https://" + name

    return {
        "ok": True,
        "backend": "local",
        "repo": name,
        "branch": (branch or "").strip() or "main",
        "remote": (origin_url or "").strip(),
        "dirty": bool((dirty or "").strip()),
        "site": site,
    }


# ------------------------------------------------------------ front matter

def read_front_matter(path):
    try:
        with open(path, "r", encoding="utf-8") as fh:
            text = fh.read()
    except OSError:
        return {}

    m = re.match(r"^---\r?\n(.*?)\r?\n---", text, re.S)
    if not m:
        return {}

    fm = {}
    for line in m.group(1).splitlines():
        if not line.strip() or line.lstrip().startswith("#"):
            continue
        if ":" not in line:
            continue
        key, _, val = line.partition(":")
        key = key.strip()
        val = val.strip()
        if not val:
            continue
        if val.startswith("["):
            fm[key] = [
                s.strip().strip("'\"")
                for s in val.strip("[]").split(",")
                if s.strip()
            ]
        else:
            fm[key] = val.strip("'\"")
    return fm


def list_posts():
    out = []

    for folder, is_draft in ((POSTS_DIR, False), (DRAFTS_DIR, True)):
        full = os.path.join(ROOT, folder)
        if not os.path.isdir(full):
            continue

        for name in sorted(os.listdir(full)):
            if not name.endswith(".md"):
                continue

            path = os.path.join(full, name)
            if not os.path.isfile(path):
                continue

            fm = read_front_matter(path)
            slug = re.sub(r"^\d{4}-\d{2}-\d{2}-", "", name)[:-3]
            stat = os.stat(path)

            out.append({
                "path": folder + "/" + name,
                "slug": slug,
                "draft": is_draft,
                "title": fm.get("title") or slug,
                "date": str(fm.get("date") or "")[:10],
                "size": stat.st_size,
                "mtime": int(stat.st_mtime),
            })

    out.sort(key=lambda x: (x["draft"], x["date"], x["path"]), reverse=True)
    return out


# ------------------------------------------------------------------- server

class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    # 静音默认日志
    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    # ---------------------------------------------------------- 响应工具

    def send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        length = int(self.headers.get("Content-Length") or 0)
        if not length:
            return {}
        raw = self.rfile.read(length)
        try:
            return json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError):
            return {}

    def abs_safe(self, rel, pattern):
        if not rel or not pattern.match(rel):
            raise ValueError("路径不合法")
        full = os.path.abspath(os.path.join(ROOT, rel))
        if not full.startswith(ROOT + os.sep):
            raise ValueError("路径越界")
        return full

    # -------------------------------------------------------------- GET

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/status":
            return self.send_json(repo_info())

        if path == "/api/posts":
            return self.send_json({"posts": list_posts()})

        if path == "/api/file":
            rel = parse_qs(parsed.query).get("path", [""])[0]
            try:
                full = self.abs_safe(unquote(rel), SAFE_PATH)
            except ValueError as exc:
                return self.send_json({"error": str(exc)}, 400)

            if not os.path.isfile(full):
                return self.send_json({"error": "文件不存在"}, 404)

            with open(full, "r", encoding="utf-8") as fh:
                return self.send_json({"content": fh.read()})

        # 其它一律走静态文件
        return super().do_GET()

    # ------------------------------------------------------------- POST

    def do_POST(self):
        parsed = urlparse(self.path)
        route = parsed.path
        data = self.read_json()

        try:
            if route == "/api/save":
                return self.api_save(data)
            if route == "/api/delete":
                return self.api_delete(data)
            if route == "/api/upload":
                return self.api_upload(data)
            if route == "/api/publish":
                return self.api_publish(data)
        except ValueError as exc:
            return self.send_json({"error": str(exc)}, 400)
        except subprocess.TimeoutExpired:
            return self.send_json({"error": "git 执行超时"}, 500)

        return self.send_json({"error": "未知接口"}, 404)

    # ---------------------------------------------------------- 具体动作

    def api_save(self, data):
        rel = data.get("path", "")
        content = data.get("content", "")
        full = self.abs_safe(rel, SAFE_PATH)

        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w", encoding="utf-8") as fh:
            fh.write(content)

        return self.send_json({"ok": True, "path": rel, "bytes": len(content.encode("utf-8"))})

    def api_delete(self, data):
        rel = data.get("path", "")
        full = self.abs_safe(rel, SAFE_PATH)

        if os.path.isfile(full):
            os.remove(full)
            return self.send_json({"ok": True, "deleted": rel})

        return self.send_json({"ok": True, "deleted": None, "note": "文件本来就不存在"})

    def api_upload(self, data):
        name = data.get("name", "")
        if not SAFE_IMAGE.match(name or ""):
            raise ValueError("图片名不合法")

        raw = base64.b64decode(data.get("data", ""))
        if len(raw) > 12 * 1024 * 1024:
            raise ValueError("图片超过 12MB")

        folder = os.path.join(ROOT, IMAGES_DIR)
        os.makedirs(folder, exist_ok=True)
        full = os.path.join(folder, name)
        with open(full, "wb") as fh:
            fh.write(raw)

        return self.send_json({"ok": True, "url": "/assets/images/" + name, "bytes": len(raw)})

    def api_publish(self, data):
        message = (data.get("message") or "更新笔记").strip()[:120]

        git("add", "-A")

        code, out = git("status", "--porcelain")
        if not out.strip():
            return self.send_json({
                "ok": True, "committed": False, "pushed": False,
                "output": "没有需要提交的改动",
            })

        code, out = git("commit", "-m", message)
        if code != 0:
            return self.send_json({"error": "提交失败: " + out[-500:]}, 500)

        code, out = git("push", timeout=180)
        if code != 0:
            return self.send_json({
                "ok": False,
                "committed": True,
                "pushed": False,
                "error": "已提交但推送失败：" + out[-500:],
            }, 500)

        return self.send_json({"ok": True, "committed": True, "pushed": True, "output": out[-500:]})


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--port", type=int, default=PORT)
    parser.add_argument("--no-open", action="store_true")
    args = parser.parse_args()

    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    url = "http://127.0.0.1:%d/admin/" % args.port

    print("发布台已启动： " + url)
    print("仓库目录： " + ROOT)
    print("按 Ctrl+C 停止。")

    if not args.no_open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n已停止。")
        server.shutdown()


if __name__ == "__main__":
    main()
