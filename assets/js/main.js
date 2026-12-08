/* ==========================================================================
   gkyzju.github.io — 交互脚本
   1. 深浅色切换  2. 目录生成 + 滚动高亮  3. 代码复制
   4. 阅读时长  5. 标题锚点  6. 回顶按钮
   ========================================================================== */

(function () {
  'use strict';

  var root = document.documentElement;

  /* ---------- 1. 深浅色 ---------- */
  function initTheme() {
    var btn = document.querySelector('.theme-toggle');
    if (!btn) return;
    btn.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', next);
      try {
        localStorage.setItem('theme', next);
      } catch (e) {}
    });
  }

  /* ---------- 2. 目录 ---------- */
  function buildToc() {
    var content = document.getElementById('post-content');
    if (!content) return;

    var headings = Array.prototype.filter.call(
      content.querySelectorAll('h2, h3'),
      function (h) {
        var ignored = h.closest('.footnotes, .no-toc');
        return !ignored && h.textContent.trim().length > 0;
      }
    );

    if (headings.length < 2) return;

    // 补 id + 加锚点链接
    var used = {};
    headings.forEach(function (h, i) {
      if (!h.id) {
        h.id = 'section-' + (i + 1);
      }
      var id = h.id;
      used[id] = (used[id] || 0) + 1;
      if (used[id] > 1) {
        h.id = id + '-' + used[id];
      }
      if (!h.querySelector('.anchor')) {
        var a = document.createElement('a');
        a.className = 'anchor';
        a.href = '#' + h.id;
        a.setAttribute('aria-hidden', 'true');
        a.textContent = '#';
        h.insertBefore(a, h.firstChild);
      }
    });

    // 组装列表（h2/h3 平铺，h3 用缩进区分层级）
    var frag = document.createDocumentFragment();
    var topList = document.createElement('ol');

    headings.forEach(function (h) {
      var li = document.createElement('li');
      li.className = h.tagName === 'H3' ? 'toc-h3' : 'toc-h2';
      var a = document.createElement('a');
      a.href = '#' + h.id;
      a.textContent = h.textContent.replace(/^#\s*/, '').trim();
      li.appendChild(a);
      topList.appendChild(li);
      li.dataset.target = h.id;
    });

    frag.appendChild(topList);

    var side = document.getElementById('toc-side');
    if (side) {
      var label = document.createElement('p');
      label.className = 'toc-label';
      label.textContent = '目录';
      side.innerHTML = '';
      side.appendChild(label);
      side.appendChild(frag.cloneNode(true));
      side.hidden = false;
    }

    var inlineWrap = document.getElementById('toc-inline-wrap');
    var inline = document.getElementById('toc-inline');
    if (inlineWrap && inline) {
      inline.appendChild(frag.cloneNode(true));
      inlineWrap.hidden = false;
    }

    scrollSpy(headings);
  }

  function scrollSpy(headings) {
    var links = {};
    document
      .querySelectorAll('.toc-side a, .toc-inline a')
      .forEach(function (a) {
        var id = a.getAttribute('href').slice(1);
        (links[id] = links[id] || []).push(a);
      });

    var activeId = null;
    var ticking = false;

    function update() {
      var threshold = 120;
      var current = headings[0].id;
      for (var i = 0; i < headings.length; i++) {
        if (headings[i].getBoundingClientRect().top <= threshold) {
          current = headings[i].id;
        } else {
          break;
        }
      }
      if (current === activeId) return;
      activeId = current;

      Object.keys(links).forEach(function (id) {
        var isOn = id === current;
        links[id].forEach(function (a) {
          a.classList.toggle('is-active', isOn);
        });
      });
    }

    window.addEventListener(
      'scroll',
      function () {
        if (ticking) return;
        ticking = true;
        requestAnimationFrame(function () {
          update();
          ticking = false;
        });
      },
      { passive: true }
    );
    update();
  }

  /* ---------- 3. 代码复制 ---------- */
  function initCopyButtons() {
    document.querySelectorAll('.highlight').forEach(function (block) {
      var code = block.querySelector('pre code, pre');
      if (!code) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'copy-btn';
      btn.textContent = 'Copy';

      btn.addEventListener('click', function () {
        var text = code.innerText;
        var done = function () {
          btn.textContent = 'Copied';
          btn.classList.add('is-copied');
          setTimeout(function () {
            btn.textContent = 'Copy';
            btn.classList.remove('is-copied');
          }, 1600);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done, function () {});
        } else {
          var ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          try {
            document.execCommand('copy');
            done();
          } catch (e) {}
          document.body.removeChild(ta);
        }
      });

      block.appendChild(btn);
    });
  }

  /* ---------- 4. 阅读时长（中文按字数，英文按词数） ---------- */
  function initReadingTime() {
    var el = document.querySelector('[data-reading-time]');
    var content = document.getElementById('post-content');
    if (!el || !content) return;

    // 排除代码块，代码读得快但不是重点内容
    var clone = content.cloneNode(true);
    clone.querySelectorAll('pre, .highlight, script, style').forEach(function (n) {
      n.remove();
    });

    var text = (clone.textContent || '').replace(/\s+/g, ' ');
    var cjk = (text.match(/[\u3400-\u4dbf\u4e00-\u9fff]/g) || []).length;
    var latin = (
      text
        .replace(/[\u3400-\u4dbf\u4e00-\u9fff]/g, ' ')
        .match(/[A-Za-z0-9][A-Za-z0-9'’\-_.]*/g) || []
    ).length;

    var minutes = Math.max(1, Math.round(cjk / 400 + latin / 220));
    el.textContent = '≈ ' + minutes + ' min';
  }

  /* ---------- 5. 顶部状态 + 回顶 ---------- */
  function initScrollUI() {    var header = document.querySelector('.site-header');
    var toTop = document.querySelector('.to-top');

    function onScroll() {
      var y = window.scrollY || window.pageYOffset;
      if (header) header.classList.toggle('is-scrolled', y > 8);
      if (toTop) toTop.classList.toggle('is-visible', y > 700);
    }

    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();

    if (toTop) {
      toTop.addEventListener('click', function () {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    }
  }

  /* ---------- 6. 公式排版 ----------
     MathJax 配置里关了自动排版，这里在目录生成之后再统一触发，
     这样目录标题里的公式也能被正确渲染。 */
  function typesetMath() {
    if (!window.MathJax || !window.MathJax.startup || !window.MathJax.typesetPromise) {
      return;
    }
    window.MathJax.startup.promise
      .then(function () {
        return window.MathJax.typesetPromise();
      })
      .catch(function () {});
  }

  /* ---------- 启动 ---------- */
  function boot() {
    initTheme();
    initScrollUI();
    initCopyButtons();
    initReadingTime();
    buildToc();
    typesetMath();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
