---
layout: page
title: About
subtitle: 关于这个站点，以及我。
permalink: /about/
---
## 这个站点是干什么的

一个公开的学习笔记本。写在这里的内容有三类：

- **论文笔记**：把一篇论文的核心想法压成一页，写清它解决了什么、怎么做的、我信不信。
- **工程记录**：踩过的坑、做过的取舍，以及当时为什么那样选。
- **概念梳理**：某个反复困惑我的东西，终于想通之后写下来。

写作原则很简单：**能被三个月后的自己读懂**。所以宁可啰嗦一点，也要把前提和推理写出来。

## 怎么写出来的

站点是 [Jekyll](https://jekyllrb.com) 生成的静态页面，托管在 GitHub Pages 上。所有文章都是 `_posts/` 下的 Markdown 文件，`git push` 之后自动构建上线。

数学公式用 MathJax 渲染，代码块用 Rouge 高亮，深浅色跟随系统。

## 联系我

- GitHub: [@{{ site.author.github }}](https://github.com/{{ site.author.github }})
{% if site.author.email %}- Email: [{{ site.author.email }}](mailto:{{ site.author.email }}){% endif %}

> 这一段建议你改成自己的介绍——打开 `about.md` 直接编辑就行。
