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
├── admin/               # 发布台界面（/admin/），server.py 只在本地跑
├── 写文章.command        # 双击启动本机发布台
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

---

## 七、日常操作速查

### 发布：永远是这三条

```bash
cd /Users/thomasgao/WorkBuddy/2026-12-08-10-31-18/gkyzju.github.io
git add -A
git commit -m "简述这次改了什么"
git push
```

push 走 SSH 公钥，**不会再问账号密码**。推完 30–60 秒线上生效，进度看仓库 **Actions** 标签。

> 建议养成习惯：每次动手前先 `git pull`。如果你在网页上改过文件，本地不 pull 就 push 会被拒。

### 新建一篇

```bash
cp _posts/2025-11-02-why-public-notes.md _posts/2026-12-10-my-note.md
```

拿一篇现成的当模板，改 front matter 和正文。文件名必须是 `YYYY-MM-DD-英文短标题.md`，**短标题会成为 URL**（`/notes/英文短标题/`），所以用英文、小写、连字符。

想先写草稿、不想立刻公开：放进 `_drafts/my-note.md`（没有日期前缀），本地 `bundle exec jekyll serve --drafts` 能看效果，GitHub 永远不会发布它。要发布时改成 `_posts/2026-12-10-my-note.md` 再 push。

### 修改已有文章

| 你想改 | 怎么做 | 副作用 |
| --- | --- | --- |
| 正文内容、错字、补一段 | 直接编辑那个 `.md` | 无 |
| 标题（显示用） | 改 front matter 的 `title` | 无，URL 不变 |
| 副标题、标签 | 改 `subtitle` / `tags` | 标签页会自动重排 |
| 发布日期、排序位置 | 改 `date` | 列表顺序跟着变 |
| URL | **改文件名** | ⚠️ 旧链接会 404，一般别改 |

改完照上面的三条命令 push 即可。

### 删除一篇文章

```bash
git rm _posts/2026-11-15-rag-constraints.md
git commit -m "删除某篇"
git push
```

它的 URL 会变成 404（正常现象）。

### 插入图片

1. 把图片放进 `assets/images/`（没有就 `mkdir -p assets/images`）
2. 正文里写 `![截图说明](/assets/images/foo.png)`

路径以 `/` 开头，不要写相对路径，否则文章页（多层目录）会找不到图。

不会命令行也能传：在 GitHub 网页打开 `assets/images/` → **Add file → Upload files** → 拖进去 → Commit。提交后点开图片，右键复制地址，把 `blob/main` 改成 `raw/main` 再粘进 md。

### 完全不想碰终端的时候

GitHub 网页上可以直接改：打开仓库 → 点进任意 `.md` → 右上角**铅笔图标** → 改 → 底部 **Commit changes**。等于帮你完成了一次提交和 push，Actions 会自动重新部署。

适合改错别字、调标题这类小修。**大段写作还是本地改**，网页的编辑框没有预览公式的能力。

### 只想看看效果，不发布

```bash
cd /Users/thomasgao/WorkBuddy/2026-12-08-10-31-18/gkyzju.github.io
export PATH="/opt/homebrew/opt/ruby@3.3/bin:$PATH"
bundle exec jekyll serve --drafts
```

打开 <http://127.0.0.1:4000>，存盘自动刷新，`Ctrl+C` 停止。这一步完全在本地，不 push 就没人看得见。

---

## 八、发布台（图形界面，不用敲命令）

有一套可视化编辑器，左中右三栏：文章列表 / Markdown 编辑 / 实时预览。预览里的公式、代码高亮、表格和线上最终效果一致，截图可以直接 `Cmd+V` 粘进来。

两个入口，共用同一套界面：

| 入口 | 地址 | 谁提交 |
| --- | --- | --- |
| 本机 | 双击仓库根目录的 **`写文章.command`** | 你 Mac 上的 git + SSH 公钥，**不需要 token** |
| 在线 | <https://gkyzju.github.io/admin/> | 浏览器直连 GitHub API，需要一次 token |

### 本机入口（推荐日常用）

双击 `写文章.command`，会自动弹出终端并打开 `http://127.0.0.1:4321/admin/`。用完关掉终端窗口即可。

- 「存草稿」→ 写进 `_drafts/`，只是本地文件，**不提交、不公开**
- 「发布」→ 写入 `_posts/`、顺手删掉对应草稿、然后 `git commit` + `git push`
- 图片拖进来或粘贴，自动存进 `assets/images/` 并插入正确的 Markdown 链接
- 列表里悬停某篇，右侧出现 `×` 可以删除（删除不立即提交，下次发布时一起提交）

### 在线入口（手机、iPad、别的电脑）

打开 <https://gkyzju.github.io/admin/>，第一次会要求填 token：

1. <https://github.com/settings/personal-access-tokens/new>
2. **Repository access** 选 `Only select repositories` → 勾 `gkyzju.github.io`（这一步漏了就会 403）
3. **Permissions → Repository permissions → Contents** 设成 `Read and write`
4. 生成后复制，粘进发布台的「设置」，点「测试连接」，看到“有写权限”就好了

token 只存在那个浏览器的 localStorage 里，换浏览器要重新填。**别在公用电脑上填。**

在线模式下每次「存草稿」也会产生一次提交（因为写入必须经过 GitHub API），草稿存在 `_drafts/`，GitHub Pages 不会发布它。

### 快捷键

| 键 | 作用 |
| --- | --- |
| `Cmd+S` | 存草稿 |
| `Cmd+Enter` | 发布 |
| `Tab` | 在正文里插入两个空格 |

### 两个入口的差别

| | 本机 | 在线 |
| --- | --- | --- |
| 需要 token | 不需要 | 需要 |
| 存草稿是否产生提交 | 否 | 是 |
| 离线可用 | 可以 | 不行 |
| 手机上能用 | 不行 | 可以 |

> 发布台是纯静态页面，`/admin/` 谁都能打开，但**没有 token 只能看不能改**。真正能提交的只有你填了 token 的那个浏览器，以及你这台 Mac。
