/* ==========================================================================
   gkyzju 发布台
   一套编辑器，两种落盘方式：
     local  — 本机 Python 服务，用 git + SSH 提交
     github — 浏览器直连 GitHub Contents API，token 存 localStorage
   ========================================================================== */

(function () {
  'use strict';

  var LS = {
    token: 'adm-token',
    repo: 'adm-repo',
    branch: 'adm-branch',
    theme: 'adm-theme'
  };

  var DEFAULT_REPO = 'gkyzju/gkyzju.github.io';
  var DEFAULT_BRANCH = 'main';

  var state = {
    backend: null,          // 'local' | 'github'
    info: null,             // local: 仓库信息
    posts: [],              // 列表
    listError: null,        // 列表读取失败的原因
    current: null,          // { path, draft, sha, cached }
    dirty: false,
    remote: ''              // 线上地址前缀
  };

  /* ---------------- 基础工具 ---------------- */

  function $(sel) { return document.querySelector(sel); }
  function $$(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var toastTimer = null;
  function toast(msg, isErr) {
    var el = $('#toast');
    el.textContent = msg;
    el.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.className = 'toast'; }, isErr ? 6000 : 2600);
  }

  function debounce(fn, wait) {
    var t = null;
    return function () {
      var args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(function () { fn.apply(self, args); }, wait);
    };
  }

  function b64encodeUnicode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  }

  function b64decodeUnicode(b64) {
    var bin = atob(String(b64).replace(/\s/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function today() {
    var d = new Date();
    var m = String(d.getMonth() + 1).padStart(2, '0');
    var day = String(d.getDate()).padStart(2, '0');
    return d.getFullYear() + '-' + m + '-' + day;
  }

  function nowStamp() {
    var d = new Date();
    return today().replace(/-/g, '') + '-' +
      String(d.getHours()).padStart(2, '0') +
      String(d.getMinutes()).padStart(2, '0') +
      String(d.getSeconds()).padStart(2, '0');
  }

  function normalizeSlug(s) {
    return String(s || '')
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .replace(/-{2,}/g, '-');
  }

  /* ---------------- front matter ---------------- */

  function parseFrontMatter(text) {
    var m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*\r?\n?/.exec(text || '');
    if (!m) return { fm: {}, body: text || '' };

    var fm = {};
    m[1].split(/\r?\n/).forEach(function (line) {
      if (!line.trim() || /^\s*#/.test(line)) return;
      var i = line.indexOf(':');
      if (i < 0) return;
      var key = line.slice(0, i).trim();
      var val = line.slice(i + 1).trim();
      if (!val) return;

      if (val.charAt(0) === '[') {
        fm[key] = val.replace(/^\[/, '').replace(/\]$/, '')
          .split(',')
          .map(function (s) { return s.trim().replace(/^["']|["']$/g, ''); })
          .filter(Boolean);
      } else if (val === 'false' || val === 'true') {
        fm[key] = val === 'true';
      } else {
        fm[key] = val.replace(/^["']|["']$/g, '');
      }
    });

    return { fm: fm, body: text.slice(m[0].length) };
  }

  function buildFrontMatter(fm) {
    var lines = ['---'];
    lines.push('title: ' + JSON.stringify(fm.title || ''));
    if (fm.subtitle) lines.push('subtitle: ' + JSON.stringify(fm.subtitle));
    if (fm.date) lines.push('date: ' + fm.date);
    if (fm.tags && fm.tags.length) lines.push('tags: ' + JSON.stringify(fm.tags));
    if (fm.math === false) lines.push('math: false');
    lines.push('---');
    return lines.join('\n') + '\n\n';
  }

  function currentDoc() {
    var tagsRaw = $('#f-tags').value.trim();
    var tags = tagsRaw
      ? tagsRaw.split(/[,，]/).map(function (t) { return t.trim(); }).filter(Boolean)
      : [];

    return {
      fm: {
        title: $('#f-title').value.trim(),
        subtitle: $('#f-subtitle').value.trim(),
        date: $('#f-date').value || today(),
        tags: tags,
        math: $('#f-math').checked
      },
      body: $('#body').value
    };
  }

  function composeText() {
    var doc = currentDoc();
    return buildFrontMatter(doc.fm) + doc.body.replace(/^\n+/, '');
  }

  /* ---------------- 预览 ---------------- */

  var mjReady = null;

  function waitMathJax() {
    if (mjReady) return mjReady;
    mjReady = new Promise(function (resolve) {
      var tries = 0;
      var timer = setInterval(function () {
        tries++;
        if (window.MathJax && window.MathJax.typesetPromise) {
          clearInterval(timer);
          resolve(true);
        } else if (tries > 80) {
          clearInterval(timer);
          resolve(false);
        }
      }, 100);
    });
    return mjReady;
  }

  function typeset(el) {
    if (!$('#f-math').checked) return Promise.resolve();
    return waitMathJax().then(function (ok) {
      if (!ok || !window.MathJax) return;
      try {
        if (MathJax.typesetClear) MathJax.typesetClear([el]);
      } catch (e) { /* 老版本没有 typesetClear */ }
      return MathJax.typesetPromise([el]).catch(function () { });
    });
  }

  function renderPreview() {
    var md = $('#body').value;
    var preview = $('#preview');

    if (!md.trim()) {
      preview.innerHTML = '<p class="empty-hint">预览会出现在这里。</p>';
      return;
    }

    var html;
    try {
      html = marked.parse(md);
    } catch (e) {
      preview.innerHTML = '<p class="empty-hint">Markdown 解析出错：' + escapeHtml(e.message) + '</p>';
      return;
    }

    preview.innerHTML = html;

    preview.querySelectorAll('pre code').forEach(function (el) {
      try { hljs.highlightElement(el); } catch (e) { }
    });

    typeset(preview);
  }

  var schedulePreview = debounce(renderPreview, 260);

  function updateCounts() {
    var text = $('#body').value;
    var n = text.replace(/\s/g, '').length;
    var mins = Math.max(1, Math.round(n / 400));
    $('#wc').textContent = n + ' 字 · 约 ' + mins + ' min';
  }

  function markDirty(on) {
    state.dirty = on;
    $('#dirty').textContent = on ? '● 未保存' : '';
  }

  /* ---------------- 本地后端 ---------------- */

  function jfetch(url, opts) {
    return fetch(url, opts).then(function (r) {
      if (!r.ok) {
        return r.text().then(function (t) {
          var msg = t;
          try { msg = JSON.parse(t).error || t; } catch (e) { }
          throw new Error(msg || ('HTTP ' + r.status));
        });
      }
      return r.json();
    });
  }

  function jpost(url, data) {
    return jfetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
  }

  var LocalAPI = {
    name: 'local',

    status: function () { return jfetch('/api/status'); },

    list: function () {
      return jfetch('/api/posts').then(function (d) { return d.posts || []; });
    },

    read: function (path) {
      return jfetch('/api/file?path=' + encodeURIComponent(path));
    },

    save: function (path, content) {
      return jpost('/api/save', { path: path, content: content });
    },

    remove: function (path) {
      return jpost('/api/delete', { path: path });
    },

    upload: function (name, b64) {
      return jpost('/api/upload', { name: name, data: b64 });
    },

    commitAndPush: function (message) {
      return jpost('/api/publish', { message: message });
    }
  };

  /* ---------------- GitHub 后端 ---------------- */

  function ghConf() {
    return {
      token: localStorage.getItem(LS.token) || '',
      repo: localStorage.getItem(LS.repo) || DEFAULT_REPO,
      branch: localStorage.getItem(LS.branch) || DEFAULT_BRANCH
    };
  }

  function ghFetch(path, opts) {
    var c = ghConf();
    if (!c.token) return Promise.reject(new Error('NO_TOKEN'));

    opts = opts || {};
    var headers = Object.assign({
      'Authorization': 'Bearer ' + c.token,
      'Accept': 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28'
    }, opts.headers || {});

    return fetch('https://api.github.com' + path, Object.assign({}, opts, { headers: headers }))
      .then(function (r) {
        if (r.status === 401) throw new Error('TOKEN_INVALID');
        if (r.status === 403) throw new Error('NO_PERMISSION');
        if (r.status === 404) return null;
        if (r.status === 204) return {};
        if (!r.ok) {
          return r.json().then(function (j) {
            throw new Error(j.message || ('HTTP ' + r.status));
          }).catch(function (e) {
            if (e instanceof Error && e.message) throw e;
            throw new Error('HTTP ' + r.status);
          });
        }
        return r.json();
      });
  }

  var GithubAPI = {
    name: 'github',

    status: function () {
      var c = ghConf();
      return ghFetch('/repos/' + c.repo).then(function (repo) {
        return {
          ok: true,
          repo: c.repo,
          branch: c.branch,
          remote: repo ? repo.html_url : '',
          hasToken: !!c.token
        };
      });
    },

    list: function () {
      var c = ghConf();
      var dirs = ['_posts', '_drafts'];

      return Promise.all(dirs.map(function (dir) {
        return ghFetch('/repos/' + c.repo + '/contents/' + dir + '?ref=' + c.branch)
          .then(function (items) { return { dir: dir, items: items || [] }; });
      })).then(function (groups) {
        var out = [];
        var tasks = [];

        groups.forEach(function (g) {
          g.items.forEach(function (it) {
            // Contents API 对文件返回 type: "file"；Git Trees API 才是 "blob"。两者都收。
            if ((it.type !== 'file' && it.type !== 'blob') || !/\.md$/.test(it.name)) return;
            tasks.push(
              ghFetch('/repos/' + c.repo + '/contents/' + it.path + '?ref=' + c.branch)
                .then(function (file) {
                  if (!file) return;
                  var text = b64decodeUnicode(file.content || '');
                  var parsed = parseFrontMatter(text);
                  out.push({
                    path: it.path,
                    slug: it.name.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, ''),
                    draft: g.dir === '_drafts',
                    date: String(parsed.fm.date || '').slice(0, 10),
                    title: parsed.fm.title || it.name,
                    sha: file.sha,
                    cached: text
                  });
                })
                .catch(function () { /* 单个文件失败不影响整表 */ })
            );
          });
        });

        return Promise.all(tasks).then(function () { return out; });
      });
    },

    read: function (path, sha) {
      var c = ghConf();
      return ghFetch('/repos/' + c.repo + '/contents/' + path + '?ref=' + c.branch)
        .then(function (file) {
          if (!file) throw new Error('文件不存在');
          return { content: b64decodeUnicode(file.content || ''), sha: file.sha };
        });
    },

    save: function (path, content, sha) {
      var c = ghConf();
      var body = {
        message: (sha ? '更新：' : '新建：') + path.split('/').pop(),
        content: b64encodeUnicode(content),
        branch: c.branch
      };
      if (sha) body.sha = sha;

      return ghFetch('/repos/' + c.repo + '/contents/' + path, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      }).then(function (r) {
        return { sha: r && r.content ? r.content.sha : null };
      });
    },

    remove: function (path) {
      var c = ghConf();
      return ghFetch('/repos/' + c.repo + '/contents/' + path + '?ref=' + c.branch)
        .then(function (file) {
          if (!file) return { ok: true };
          return ghFetch('/repos/' + c.repo + '/contents/' + path, {
            method: 'DELETE',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              message: '删除：' + path.split('/').pop(),
              sha: file.sha,
              branch: c.branch
            })
          });
        });
    },

    upload: function (name, b64) {
      var c = ghConf();
      return ghFetch('/repos/' + c.repo + '/contents/assets/images/' + name, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: '上传图片：' + name,
          content: b64,
          branch: c.branch
        })
      });
    },

    commitAndPush: function () {
      // GitHub 模式下每次写入本身就是一次提交，无需额外动作
      return Promise.resolve({ committed: true, pushed: true, noop: true });
    }
  };

  function api() {
    return state.backend === 'local' ? LocalAPI : GithubAPI;
  }

  function humanError(e) {
    var m = (e && e.message) || String(e);
    if (m === 'NO_TOKEN') return '还没有配置 token，点右上角「设置」填入后重试。';
    if (m === 'TOKEN_INVALID') return 'token 无效或已过期。';
    if (m === 'NO_PERMISSION') return 'token 没有这个仓库的写权限（需要 Contents: Read and write）。';
    if (m === 'Failed to fetch') return '网络请求失败，检查网络后重试。';
    return m;
  }

  /* ---------------- 列表渲染 ---------------- */

  function sortPosts(list) {
    return list.slice().sort(function (a, b) {
      if (a.draft !== b.draft) return a.draft ? -1 : 1;
      return String(b.date || '').localeCompare(String(a.date || '')) || b.path.localeCompare(a.path);
    });
  }

  function renderList() {
    if (state.listError) {
      $('#count-drafts').textContent = '—';
      $('#count-posts').textContent = '—';
      fillList($('#list-drafts'), [], '列表没读取出来：' + state.listError);
      fillList($('#list-posts'), [], '点「文章」旁的 ↻ 重试');
      return;
    }

    var drafts = state.posts.filter(function (p) { return p.draft; });
    var posts = state.posts.filter(function (p) { return !p.draft; });

    $('#count-drafts').textContent = drafts.length;
    $('#count-posts').textContent = posts.length;

    fillList($('#list-drafts'), drafts, '还没有草稿');
    fillList($('#list-posts'), posts, '还没有已发布的文章');
  }

  function fillList(ul, items, emptyText) {
    ul.innerHTML = '';

    if (!items.length) {
      var li = document.createElement('li');
      li.className = 'empty';
      li.style.cursor = 'default';
      li.textContent = emptyText;
      li.style.color = 'var(--text-3)';
      li.style.fontSize = '0.78rem';
      ul.appendChild(li);
      return;
    }

    items.forEach(function (p) {
      var li = document.createElement('li');
      if (state.current && state.current.path === p.path) li.className = 'on';

      var label = document.createElement('span');
      label.textContent = p.title || p.slug;
      li.appendChild(label);

      var sub = document.createElement('span');
      sub.className = 'slug';
      sub.textContent = (p.draft ? '草稿 · ' : (p.date ? p.date + ' · ' : '')) + p.slug;
      li.appendChild(sub);

      var del = document.createElement('button');
      del.className = 'del';
      del.type = 'button';
      del.title = '删除';
      del.textContent = '×';
      del.addEventListener('click', function (ev) {
        ev.stopPropagation();
        deletePost(p);
      });
      li.appendChild(del);

      li.addEventListener('click', function () { openPost(p); });
      ul.appendChild(li);
    });
  }

  function setChip() {
    var chip = $('#mode-chip');
    if (state.backend === 'local') {
      chip.textContent = '本机模式 · git';
      chip.className = 'mode-chip local';
    } else {
      var c = ghConf();
      chip.textContent = c.token ? '浏览器模式 · GitHub API' : '浏览器模式 · 未配置 token';
      chip.className = 'mode-chip github';
    }
  }

  function setSyncState(text) {
    $('#sync-state').textContent = text || '';
    $('#sync-state').title = text || '';
  }

  /* ---------------- 编辑器状态 ---------------- */

  function blankDoc() {
    return {
      path: null,
      draft: true,
      sha: null,
      slug: '',
      fm: { title: '', subtitle: '', date: today(), tags: [], math: true },
      body: ''
    };
  }

  function slugFromPath(path) {
    return String(path || '').split('/').pop().replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '');
  }

  function fillEditor(doc) {
    $('#f-title').value = doc.fm.title || '';
    $('#f-subtitle').value = doc.fm.subtitle || '';
    $('#f-slug').value = doc.slug || slugFromPath(doc.path) || '';
    $('#f-date').value = doc.fm.date || today();
    $('#f-tags').value = (doc.fm.tags || []).join(', ');
    $('#f-math').checked = doc.fm.math !== false;
    $('#body').value = doc.body || '';
    markDirty(false);
    updateCounts();
    renderPreview();
  }

  function newPost() {
    if (state.dirty && !confirm('当前内容还没保存，确定要新建吗？')) return;
    state.current = blankDoc();
    fillEditor(state.current);
    renderList();
    $('#f-title').focus();
  }

  function openPost(item) {
    if (state.dirty && !confirm('当前内容还没保存，确定要切换吗？')) return;

    var doc = {
      path: item.path,
      draft: !!item.draft,
      sha: item.sha || null,
      slug: item.slug || slugFromPath(item.path),
      fm: null,
      body: null
    };

    function apply(text, sha) {
      var parsed = parseFrontMatter(text);
      doc.fm = {
        title: parsed.fm.title || item.title || '',
        subtitle: parsed.fm.subtitle || '',
        date: String(parsed.fm.date || item.date || today()).slice(0, 10),
        tags: parsed.fm.tags || [],
        math: parsed.fm.math !== false
      };
      doc.body = parsed.body;
      if (sha) doc.sha = sha;

      state.current = doc;
      fillEditor(doc);
      renderList();
      closeDrawer();
    }

    if (item.cached != null) {
      apply(item.cached, item.sha);
      return;
    }

    setBusy(true);
    api().read(item.path).then(function (res) {
      apply(res.content, res.sha);
    }).catch(function (e) {
      toast(humanError(e), true);
    }).then(function () { setBusy(false); });
  }

  function setBusy(on) {
    ['#btn-publish', '#btn-draft', '#btn-new'].forEach(function (s) {
      $(s).disabled = !!on;
    });
  }

  /* ---------------- 保存 / 发布 ---------------- */

  function validate(forPublish) {
    var doc = currentDoc();

    if (!doc.fm.title) {
      toast('先给文章起个标题', true);
      $('#f-title').focus();
      return null;
    }

    var slug = normalizeSlug($('#f-slug').value || '');
    if (!slug) {
      slug = normalizeSlug(doc.fm.title);
    }
    if (!slug) {
      toast('URL 文件名没法从标题推出（标题是中文），请手动填一个英文短标题', true);
      $('#f-slug').focus();
      return null;
    }
    if (/[\u4e00-\u9fa5]/.test(slug) && forPublish) {
      toast('URL 里含中文会变成一长串 %E4%B8…，建议换成英文短标题', true);
      $('#f-slug').focus();
      return null;
    }
    if (!/^[a-z0-9\u4e00-\u9fa5-]+$/.test(slug)) {
      toast('URL 只能用英文小写、数字和连字符', true);
      $('#f-slug').focus();
      return null;
    }

    if (forPublish && !$('#body').value.trim()) {
      toast('正文还是空的', true);
      $('#body').focus();
      return null;
    }

    $('#f-slug').value = slug;
    return { doc: doc, slug: slug };
  }

  function targetPath(slug, doc, asDraft) {
    if (asDraft) return '_drafts/' + slug + '.md';
    return '_posts/' + (doc.fm.date || today()) + '-' + slug + '.md';
  }

  function saveDraft() {
    var v = validate(false);
    if (!v) return;

    var isPublished = state.current && !state.current.draft && state.current.path;
    var path = isPublished ? state.current.path : targetPath(v.slug, v.doc, true);
    var text = composeText();
    // 覆盖已有文件时 GitHub 必须带上 sha，否则会 422
    var sha = state.current && state.current.path === path ? state.current.sha : null;

    setBusy(true);
    api().save(path, text, sha)
      .then(function (res) {
        if (path === '_drafts/' + v.slug + '.md' || (state.current && state.current.path === path)) {
          state.current = state.current || blankDoc();
          state.current.path = path;
          state.current.draft = isPublished ? false : true;
          if (res && res.sha) state.current.sha = res.sha;
          state.current.slug = v.slug;
        }
        markDirty(false);
        return refreshList().then(function () {
          renderList();
          toast(state.backend === 'local'
            ? (isPublished ? '已写入本地文件（还没提交）' : '草稿已存在 _drafts/，不会公开')
            : (isPublished ? '已提交到 GitHub，几十秒后线上更新' : '草稿已存到 _drafts/，不会公开'));
        });
      })
      .catch(function (e) {
        if (e.message === 'NO_TOKEN') openSettings();
        toast(humanError(e), true);
      })
      .then(function () { setBusy(false); });
  }

  function publish() {
    var v = validate(true);
    if (!v) return;

    var doc = v.doc;
    var newPath = targetPath(v.slug, doc, false);
    var oldPath = state.current && state.current.path;
    var willMove = oldPath && oldPath !== newPath;
    var isDraft = !oldPath || (state.current && state.current.draft);
    var text = composeText();
    var msg = (isDraft ? '发布：' : '更新：') + doc.fm.title;
    // 原地更新已发布文章时，GitHub 需要 sha
    var sha = oldPath && oldPath === newPath && state.current && !state.current.draft
      ? state.current.sha
      : null;

    setBusy(true);

    api().save(newPath, text, sha)
      .then(function (res) {
        var chain = Promise.resolve();
        if (willMove) {
          chain = api().remove(oldPath).catch(function () { /* 旧文件删不掉不阻塞 */ });
        }
        return chain.then(function () {
          return api().commitAndPush(msg).then(function (r) { return { saved: res, push: r }; });
        });
      })
      .then(function (r) {
        state.current = {
          path: newPath,
          draft: false,
          sha: r.saved && r.saved.sha ? r.saved.sha : null,
          slug: v.slug,
          fm: doc.fm,
          body: doc.body
        };
        markDirty(false);
        return refreshList();
      })
      .then(function () {
        renderList();
        var url = state.remote + '/notes/' + v.slug + '/';
        var hint = state.backend === 'local'
          ? '已提交并推送，30–60 秒后线上可见'
          : '已提交到 GitHub，30–60 秒后线上可见';
        toast(hint);
        setSyncState('已发布 → ' + url);
        loadStatus();
      })
      .catch(function (e) {
        if (e.message === 'NO_TOKEN') openSettings();
        toast(humanError(e), true);
      })
      .then(function () { setBusy(false); });
  }

  function deletePost(p) {
    if (!confirm('确定删除「' + (p.title || p.slug) + '」？\n\n' + (state.backend === 'local' ? '文件会被删除，下次发布时一并提交。' : '会立即在仓库里删除这个文件。'))) return;

    setBusy(true);
    api().remove(p.path)
      .then(function () {
        if (state.current && state.current.path === p.path) {
          state.current = blankDoc();
          fillEditor(state.current);
        }
        return refreshList();
      })
      .then(function () {
        renderList();
        toast('已删除');
      })
      .catch(function (e) { toast(humanError(e), true); })
      .then(function () { setBusy(false); });
  }

  /* ---------------- 列表与状态刷新 ---------------- */

  function refreshList() {
    return api().list().then(function (items) {
      state.posts = sortPosts(items);
      state.listError = null;
      renderList();
      if (state.backend === 'github') {
        var c = ghConf();
        setSyncState(c.repo + ' @ ' + c.branch + ' · ' + state.posts.length + ' 篇');
      }
      return state.posts;
    }).catch(function (e) {
      // 读失败必须在列表里看得出来，否则和"仓库本来就是空的"没法区分
      state.listError = e.message === 'NO_TOKEN' ? '未配置 token' : humanError(e);
      setSyncState('列表加载失败：' + state.listError);
      renderList();
      throw e;
    });
  }

  function loadStatus() {
    if (state.backend === 'local') {
      return LocalAPI.status().then(function (s) {
        state.info = s;
        state.remote = s.site || '';
        setChip();
        setSyncState((s.dirty ? '工作区有未提交改动' : '工作区干净') + ' · ' + (s.branch || 'main'));
      }).catch(function () { });
    }

    var c = ghConf();
    state.remote = 'https://' + c.repo.split('/')[0] + '.github.io';
    setChip();
    if (!c.token) {
      setSyncState('点「设置」填入 token 后即可管理文章');
    } else {
      GithubAPI.status().then(function (s) {
        setSyncState(s.repo + ' @ ' + s.branch);
      }).catch(function (e) {
        setSyncState(humanError(e));
      });
    }
    return Promise.resolve();
  }

  /* ---------------- 图片 ---------------- */

  var IMAGE_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };

  function handleImageFile(file) {
    var ext = IMAGE_EXT[file.type];
    if (!ext) { toast('只支持 PNG / JPG / GIF / WebP', true); return; }

    var name = nowStamp() + '.' + ext;
    var reader = new FileReader();

    reader.onload = function () {
      var b64 = String(reader.result).split(',')[1];

      setBusy(true);
      api().upload(name, b64)
        .then(function () {
          var url = '/assets/images/' + name;
          insertAtCursor('\n![' + (file.name || 'image').replace(/\.\w+$/, '') + '](' + url + ')\n');
          toast(state.backend === 'local' ? '图片已存入 assets/images/' : '图片已上传，几十秒后可访问');
        })
        .catch(function (e) { toast(humanError(e), true); })
        .then(function () { setBusy(false); });
    };

    reader.readAsDataURL(file);
  }

  function insertAtCursor(text) {
    var ta = $('#body');
    var start = ta.selectionStart || 0;
    var end = ta.selectionEnd || 0;
    var val = ta.value;

    ta.value = val.slice(0, start) + text + val.slice(end);
    ta.selectionStart = ta.selectionEnd = start + text.length;
    ta.focus();

    markDirty(true);
    updateCounts();
    schedulePreview();
  }

  /* ---------------- 设置 ---------------- */

  function openSettings() {
    var local = state.backend === 'local';
    $('.scope-local').hidden = !local;
    $('.scope-github').hidden = local;

    if (local) {
      var s = state.info || {};
      $('#settings-scope').textContent = '发布由本机的 git 和 SSH 公钥完成，不需要 token。';
      $('#local-repo').textContent = s.repo || '—';
      $('#local-branch').textContent = s.branch || '—';
      $('#local-remote').textContent = s.remote || '—';
      $('#local-dirty').textContent = s.dirty ? '有未提交改动' : '干净';
    } else {
      var c = ghConf();
      $('#settings-scope').textContent = '在这个浏览器里管理文章，需要一次 token。';
      $('#s-repo').value = c.repo;
      $('#s-branch').value = c.branch;
      $('#s-token').value = c.token;
      $('#test-result').textContent = '';
      $('#test-result').className = 'dlg-hint';
      $('#btn-eye').textContent = '显示';
      $('#s-token').type = 'password';
      updateTokenShape();
    }

    var dlg = $('#dlg-settings');
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', '');
  }

  function saveSettings() {
    if (state.backend === 'local') return;
    var repo = $('#s-repo').value.trim() || DEFAULT_REPO;
    var branch = $('#s-branch').value.trim() || DEFAULT_BRANCH;
    var token = $('#s-token').value.trim();

    var shape = checkTokenShape(token);
    if (token && !shape.ok) {
      var out = $('#test-result');
      out.className = 'dlg-hint err';
      out.textContent = shape.msg;
      updateTokenShape();
      return false;
    }

    localStorage.setItem(LS.repo, repo);
    localStorage.setItem(LS.branch, branch);
    if (token) localStorage.setItem(LS.token, token);
    else localStorage.removeItem(LS.token);

    setChip();
    loadStatus();
    refreshList().catch(function () { });
  }

  /* token 形状检查：fine-grained 是 github_pat_ 开头共 93 位；classic 是 gh[pousr]_ 开头共 40 位。
     粘贴不完整时 GitHub 只会回一个 401，看不出原因，所以先在本地量一下长度。 */
  function checkTokenShape(t) {
    t = (t || '').trim();
    if (!t) return { ok: false, msg: '还没有填入 token。' };
    if (/^github_pat_/.test(t)) {
      if (t.length === 93) return { ok: true, msg: '已粘贴 ' + t.length + ' 位，格式正确。' };
      return {
        ok: false,
        msg: '已粘贴 ' + t.length + ' 位，但 fine-grained token 应该是 93 位 —— 没复制完整，回生成页面重新复制一次。'
      };
    }
    if (/^gh[pousr]_/.test(t)) {
      if (t.length === 40) return { ok: true, msg: '已粘贴 ' + t.length + ' 位，格式正确（classic token）。' };
      return { ok: false, msg: '已粘贴 ' + t.length + ' 位，但 classic token 应该是 40 位 —— 没复制完整。' };
    }
    if (t.length < 20) {
      return {
        ok: false,
        msg: '已粘贴 ' + t.length + ' 位，只够开头几个字符 —— 复制时被截断了。点右边「显示」核对一下，或回生成页面重新复制。'
      };
    }
    return {
      ok: false,
      msg: '已粘贴 ' + t.length + ' 位，但不像 GitHub token（应以 github_pat_ 或 ghp_ 开头）。'
    };
  }

  function updateTokenShape() {
    var el = $('#token-shape');
    if (!el) return;
    var v = $('#s-token').value;
    if (!v.trim()) {
      el.className = 'dlg-hint';
      el.textContent = 'fine-grained token 共 93 位，以 github_pat_ 开头。';
      return;
    }
    var r = checkTokenShape(v);
    el.className = 'dlg-hint ' + (r.ok ? 'ok' : 'err');
    el.textContent = r.msg;
  }

  function testConnection() {
    var out = $('#test-result');
    out.className = 'dlg-hint';
    out.textContent = '正在测试…';

    var token = $('#s-token').value.trim();
    var repo = $('#s-repo').value.trim() || DEFAULT_REPO;

    var shape = checkTokenShape(token);
    if (!shape.ok) {
      out.className = 'dlg-hint err';
      out.textContent = shape.msg;
      updateTokenShape();
      return;
    }

    localStorage.setItem(LS.token, token);
    localStorage.setItem(LS.repo, repo);
    localStorage.setItem(LS.branch, $('#s-branch').value.trim() || DEFAULT_BRANCH);

    fetch('https://api.github.com/repos/' + repo, {
      headers: { 'Authorization': 'Bearer ' + token, 'Accept': 'application/vnd.github+json' }
    }).then(function (r) {
      if (r.status === 401) throw new Error('GitHub 拒绝了这个 token（401）。可能已删除/过期，或复制时混入了多余字符。');
      if (r.status === 404) throw new Error('仓库不存在或 token 看不到它（检查 Repository access）');
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    }).then(function (j) {
      if (!j.permissions || !j.permissions.push) {
        out.className = 'dlg-hint err';
        out.textContent = '能读到仓库，但没有写权限。请确认 token 的 Contents 权限是 Read and write。';
      } else {
        out.className = 'dlg-hint ok';
        out.textContent = '连接正常，有写权限。';
      }
    }).catch(function (e) {
      out.className = 'dlg-hint err';
      out.textContent = e.message;
    });
  }

  /* ---------------- 抽屉（移动端） ---------------- */

  function openDrawer() { $('#rail').classList.add('open'); }
  function closeDrawer() { $('#rail').classList.remove('open'); }

  /* ---------------- 事件绑定 ---------------- */

  function bind() {
    $('#btn-new').addEventListener('click', newPost);
    $('#btn-draft').addEventListener('click', saveDraft);
    $('#btn-publish').addEventListener('click', publish);
    $('#btn-settings').addEventListener('click', openSettings);
    $('#btn-refresh').addEventListener('click', function () {
      refreshList().then(function () { toast('已刷新'); }).catch(function () { });
    });
    $('#btn-drawer').addEventListener('click', function () {
      $('#rail').classList.toggle('open');
    });

    $('#btn-theme').addEventListener('click', function () {
      var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      localStorage.setItem(LS.theme, next);
    });

    $('#btn-save-settings').addEventListener('click', function (e) {
      e.preventDefault();
      if (saveSettings() === false) return;
      $('#dlg-settings').close();
    });

    $('#btn-test').addEventListener('click', testConnection);

    $('#s-token').addEventListener('input', updateTokenShape);
    $('#s-token').addEventListener('paste', function () {
      var self = this;
      // 等粘贴真正落进输入框后再量长度
      setTimeout(function () { self.value = self.value.trim(); updateTokenShape(); }, 0);
    });

    $('#btn-eye').addEventListener('click', function () {
      var inp = $('#s-token');
      var show = inp.type === 'password';
      inp.type = show ? 'text' : 'password';
      this.textContent = show ? '隐藏' : '显示';
    });

    $('#btn-clear').addEventListener('click', function () {
      localStorage.removeItem(LS.token);
      $('#s-token').value = '';
      updateTokenShape();
      $('#test-result').className = 'dlg-hint';
      $('#test-result').textContent = '已清除。';
      setChip();
      setSyncState('点「设置」填入 token 后即可管理文章');
    });

    // 编辑区输入
    ['#f-title', '#f-subtitle', '#f-tags'].forEach(function (s) {
      $(s).addEventListener('input', function () { markDirty(true); });
    });

    $('#f-title').addEventListener('input', function () {
      var slugField = $('#f-slug');
      if (!slugField.value.trim()) {
        var auto = normalizeSlug(this.value);
        if (auto && !/[\u4e00-\u9fa5]/.test(auto)) slugField.value = auto;
      }
    });

    $('#f-date').addEventListener('change', function () { markDirty(true); });
    $('#f-math').addEventListener('change', function () {
      markDirty(true);
      renderPreview();
    });
    $('#body').addEventListener('input', function () {
      markDirty(true);
      updateCounts();
      schedulePreview();
    });

    // Tab 插入两个空格
    $('#body').addEventListener('keydown', function (e) {
      if (e.key === 'Tab') {
        e.preventDefault();
        insertAtCursor('  ');
      }
    });

    // 粘贴图片
    $('#body').addEventListener('paste', function (e) {
      var items = (e.clipboardData && e.clipboardData.items) || [];
      for (var i = 0; i < items.length; i++) {
        if (items[i].type && items[i].type.indexOf('image/') === 0) {
          e.preventDefault();
          handleImageFile(items[i].getAsFile());
          return;
        }
      }
    });

    // 拖入图片
    ['#body', '#preview'].forEach(function (sel) {
      var el = $(sel);
      el.addEventListener('dragover', function (e) {
        if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types, 'Files') >= 0) {
          e.preventDefault();
          el.style.outline = '2px dashed var(--accent)';
        }
      });
      el.addEventListener('dragleave', function () { el.style.outline = ''; });
      el.addEventListener('drop', function (e) {
        el.style.outline = '';
        var files = (e.dataTransfer && e.dataTransfer.files) || [];
        for (var i = 0; i < files.length; i++) {
          if (files[i].type.indexOf('image/') === 0) {
            e.preventDefault();
            handleImageFile(files[i]);
            return;
          }
        }
      });
    });

    // 快捷键
    document.addEventListener('keydown', function (e) {
      var mod = e.metaKey || e.ctrlKey;
      if (mod && e.key === 's') {
        e.preventDefault();
        saveDraft();
      }
      if (mod && e.key === 'Enter') {
        e.preventDefault();
        publish();
      }
    });

    // 移动端分栏
    $$('#seg button').forEach(function (b) {
      b.addEventListener('click', function () {
        $$('#seg button').forEach(function (x) { x.classList.remove('on'); });
        b.classList.add('on');
        $('#split').setAttribute('data-pane', b.dataset.pane);
        if (b.dataset.pane === 'preview') renderPreview();
      });
    });

    window.addEventListener('beforeunload', function (e) {
      if (state.dirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    });

    document.addEventListener('click', function (e) {
      var rail = $('#rail');
      if (rail.classList.contains('open') &&
        !rail.contains(e.target) &&
        e.target.id !== 'btn-drawer' &&
        !e.target.closest('#btn-drawer')) {
        closeDrawer();
      }
    });
  }

  /* ---------------- 启动 ---------------- */

  function startLocal(s) {
    state.backend = 'local';
    state.info = s;
    state.remote = s.site || '';
    setChip();
    setSyncState((s.dirty ? '工作区有未提交改动' : '工作区干净') + ' · ' + (s.branch || 'main'));
    return refreshList().catch(function () { });
  }

  function startGithub() {
    state.backend = 'github';
    var c = ghConf();
    state.remote = 'https://' + c.repo.split('/')[0] + '.github.io';
    setChip();

    if (!c.token) {
      setSyncState('点「设置」填入 token 后即可管理文章');
      setTimeout(openSettings, 400);
      return Promise.resolve();
    }

    return refreshList().catch(function () { });
  }

  function boot() {
    bind();
    newPost();

    // 只有从本机服务打开时才可能是 local 模式，避免在线上白跑一个 404 请求
    var host = location.hostname;
    var maybeLocal = host === '127.0.0.1' || host === 'localhost' ||
      host === '::1' || host === '[::1]';

    if (!maybeLocal) {
      startGithub();
      return;
    }

    fetch('/api/status', { cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('not local');
        return r.json();
      })
      .then(startLocal)
      .catch(function () { startGithub(); });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
