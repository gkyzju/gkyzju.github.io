---
layout: page
title: Tags
subtitle: 按主题翻笔记。
permalink: /tags/
---
{% assign sortedTags = site.tags | sort %}

<div class="tag-cloud">
  {% for tag in sortedTags %}
    {% assign slug = tag[0] | slugify %}
    <a class="tag-pill" href="#{{ slug }}">{{ tag[0] }}<span class="tag-count">{{ tag[1].size }}</span></a>
  {% endfor %}
</div>

{% for tag in sortedTags %}
  {% assign slug = tag[0] | slugify %}
  {% assign tagposts = tag[1] %}
  <section class="tag-section" id="{{ slug }}">
    <h2 class="tag-section-title">{{ tag[0] }}<span class="tag-section-count">{{ tag[1].size }} 篇</span></h2>
    {% include post-list.html posts=tagposts %}
  </section>
{% endfor %}
