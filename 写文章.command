#!/bin/bash
# 双击这个文件就能打开本机发布台。
# 关掉终端窗口（或按 Ctrl+C）即停止。

cd "$(dirname "$0")" || exit 1

# Jekyll 相关的 ruby 在 PATH 里才能本地构建，发布台本身不需要，但留着方便
export PATH="/opt/homebrew/opt/ruby@3.3/bin:$PATH"

clear
echo "──────────────────────────────────"
echo "  gkyzju 发布台"
echo "──────────────────────────────────"

if ! command -v python3 >/dev/null 2>&1; then
  echo "找不到 python3，请先安装（brew install python3）。"
  read -r -p "按回车关闭…"
  exit 1
fi

python3 admin/server.py
STATUS=$?

echo
echo "发布台已退出（code $STATUS）。"
read -r -p "按回车关闭窗口…"
