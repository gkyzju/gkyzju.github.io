# gkyzju.github.io

个人学习笔记站。Jekyll + GitHub Pages，文章都是 `_posts/` 下的 Markdown。

---

## 一、让它上线（大约 3 分钟）

### 1. 在 GitHub 建仓库

打开 <https://github.com/new>：

- **Repository name** 必须填 `gkyzju.github.io`（一字不差，仓库名决定域名）
- 选 **Public**（Private 仓库的 Pages 要付费）
- **不要**勾选 "Add a README file"，保持空仓库

### 2. 把本地代码推上去

本地仓库、`main` 分支和 remote 都已经配好了，直接推：

```bash
cd /Users/thomasgao/WorkBuddy/2026-12-08-10-31-18/gkyzju.github.io
git push -u origin main
```

### 关于认证（remote 已配成 SSH，这一步只为换机或排查参考）

当前 remote 是 `git@github.com:gkyzju/gkyzju.github.io.git`，走 SSH 公钥，首次 push 不需要输任何密码。

**如果换台机器要重新配**：

```bash
ssh-keygen -t ed25519 -C "gkyzju@gmail.com"    # 一路回车
cat ~/.ssh/id_ed25519.pub                       # 整行复制
```

粘贴到 <https://github.com/settings/ssh/new> → Add SSH key，然后 `ssh -T git@github.com` 验证，看到 `Hi gkyzju!` 就成了。

**如果想改成 HTTPS + Token**（`git remote set-url origin https://github.com/gkyzju/gkyzju.github.io.git`），注意三点：

1. **Username 填 `gkyzju`，不要填邮箱** —— 填 `gkyzju@gmail.com` 会报 `Invalid username or token`。
2. 密码处填 **token**，不是 GitHub 登录密码。注意终端里粘贴密码不回显，容易多带一个空格或换行，报 `Invalid username or token` 多半是这个原因。
3. 用 **fine-grained token** 时，除了生成 token，还必须在 token 页面的 **Repository access** 里把这个仓库加进去，并在 **Permissions → Repository permissions → Contents** 设为 **Read and write**。少了这步会报 `Permission to gkyzju/gkyzju.github.io.git denied to gkyzju`（403）。
   最省事的是用 **Tokens (classic)** 勾一个 `repo` 就够。

### 3. 打开 Pages

仓库 → **Settings** → 左侧 **Pages**：

- **Source** 选 `Deploy from a branch`
- **Branch** 选 `main`，目录选 `/ (root)`
- 点 **Save**

等 1–2 分钟，访问 <https://gkyzju.github.io>。

> 每次 `git push` 后 GitHub 会自动重新构建，通常 30–60 秒生效。构建状态在仓库的 **Actions** 标签里能看到。

---

## 二、写一篇新笔记

在 `_posts/` 下新建文件，**文件名必须是 `YYYY-MM-DD-英文短标题.md`**：

```bash
touch _posts/2026-12-10-my-new-note.md
```

内容开头是 front matter：

```markdown
---
title: "笔记标题"
subtitle: "一句话副标题，可省略"
date: 2026-12-10
tags: [transformer, retrieval]
---

正文从这里开始。
```

然后 push 就行，不用本地编译——GitHub 那边会构建。

### 正文支持的写法

| 想要 | 写法 |
| --- | --- |
| 二级标题（会进目录） | `## 标题` |
| 公式（行内） | `$d_k$` |
| 公式（独立成行） | `$$ ... $$` |
| 代码块 | 三个反引号 + 语言名，如 ```` ```python ```` |
| 脚注 | 正文写 `[^1]`，文末写 `[^1]: 脚注内容` |
| 图片 | `![说明](/assets/images/foo.png)`，图片放 `assets/images/` |
| 表格 | 标准 Markdown 表格 |
| 引用 | `> 一句话` |

### 如果某篇不想渲染公式

有些文章会出现美元金额（`$5`、`$10`），会被 MathJax 误当成公式。在 front matter 加一行关掉：

```yaml
---
title: "关于定价的笔记"
math: false
---
```

---

## 三、本地预览（可选）

改了样式想先看效果再 push 的时候用。

```bash
cd /Users/thomasgao/WorkBuddy/2026-12-08-10-31-18/gkyzju.github.io
bundle exec jekyll serve
```

然后打开 <http://127.0.0.1:4000>。改文件会自动刷新，`Ctrl+C` 停止。

首次运行需要先装依赖：

```bash
export PATH="/opt/homebrew/opt/ruby@3.3/bin:$PATH"
bundle install
```

---

## 四、改成你自己的

| 想改什么 | 改哪个文件 |
| --- | --- |
| 站点标题、简介、邮箱、GitHub 用户名 | `_config.yml` |
| 首页大标题和自我介绍 | `index.html` |
| 导航栏文字 | `_config.yml` 里的 `nav` |
| 关于页 | `about.md` |
| 配色、字号、宽度 | `assets/css/main.css` 顶部的 `:root` 变量 |
| 首页显示几篇笔记 | `_layouts/home.html` 里的 `limit=6` |

配色只改 `:root` 里那几个变量就够，深浅色是两套独立变量，改完自然对应。

---

## 五、目录结构

```
.
├── _config.yml          # 站点配置（标题、作者、导航）
├── _posts/              # 所有文章，一篇一个 md 文件
├── _layouts/            # 页面骨架
│   ├── default.html     # 公共外壳（头部+页脚）
│   ├── home.html        # 首页
│   ├── page.html        # 内页（Notes/Tags/About）
│   └── post.html        # 文章页
├── _includes/           # 可复用片段（头部、页脚、文章列表）
├── assets/
│   ├── css/main.css     # 全部样式
│   └── js/main.js       # 目录、复制按钮、深浅色切换
├── index.html           # 首页
├── notes.md             # 全部笔记列表（/notes/）
├── tags.md              # 标签页（/tags/）
├── about.md             # 关于（/about/）
└── 404.html             # 404 页
```

---

## 六、几个容易踩的坑

- **文件名日期就是文章日期**，`date` 只用于显示和排序；两者不一致时以 front matter 为准。
- **正文里出现 `{{` 或 `{%`** 会被 Jekyll 当成模板语法执行。写代码示例时用 `{% raw %}` 包起来，或者把这段代码放进带语言标记的代码块里（代码块内不会被解析）。
- **中文标签**可以直接用，锚点会保留中文，链接能正常跳转。
- **改完 `_config.yml` 需要重启** `jekyll serve`，其他文件不用。
- **构建失败**时去仓库 Actions 看报错，最常见原因是 front matter 的 YAML 引号没配对（标题里含 `:` 或 `"` 时要用英文引号包住整个标题）。
