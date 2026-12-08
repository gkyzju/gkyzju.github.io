---
layout: page
title: Notes
subtitle: 按时间倒序排列的全部笔记。
permalink: /notes/
---
{% assign postsByYear = site.posts | group_by_exp: "post", "post.date | date: '%Y'" %}
{% assign total = site.posts | size %}

<p class="archive-count">共 <strong>{{ total }}</strong> 篇 · 持续更新中</p>

{% for year in postsByYear %}
{% assign yearposts = year.items %}
<section class="archive-year">
  <h2 class="archive-year-title">{{ year.name }}</h2>
  {% include post-list.html posts=yearposts %}
</section>
{% endfor %}

{% if total == 0 %}
<p class="empty-note">还没有笔记。写第一篇的方法见 README。</p>
{% endif %}
