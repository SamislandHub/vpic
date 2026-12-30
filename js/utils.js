/* 通用工具与命名空间 */
window.HB = window.HB || {};
(function (HB) {
  'use strict';

  var seq = 0;
  function uid(prefix) {
    seq += 1;
    return (prefix || 'el') + '_' + Date.now().toString(36) + '_' + seq.toString(36);
  }

  function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }
  function num(v, fallback) {
    var n = Number(v);
    return isFinite(n) ? n : fallback;
  }
  function round(v, digits) {
    var p = Math.pow(10, digits == null ? 1 : digits);
    return Math.round(v * p) / p;
  }
  function deepClone(obj) { return JSON.parse(JSON.stringify(obj)); }

  function escapeHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  /* 轻量 HTML 清理：阻止脚本在编辑器内执行，同时保留内联样式（导出保真） */
  function sanitizeHTML(html) {
    var doc = new DOMParser().parseFromString('<div>' + String(html || '') + '</div>', 'text/html');
    var root = doc.body.firstElementChild;
    if (!root) return '';
    root.querySelectorAll('script,iframe,object,embed,link,meta,base').forEach(function (n) { n.remove(); });
    function walk(node) {
      Array.prototype.slice.call(node.attributes || []).forEach(function (a) {
        if (/^on/i.test(a.name) || /javascript\s*:/i.test(a.value)) node.removeAttribute(a.name);
      });
      Array.prototype.slice.call(node.children || []).forEach(walk);
    }
    walk(root);
    return root.innerHTML;
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function downloadText(text, filename, mime) {
    downloadBlob(new Blob([text], { type: mime || 'text/plain;charset=utf-8' }), filename);
  }

  var toastTimer = null;
  function toast(msg, isError) {
    var el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast' + (isError ? ' error' : '');
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { el.hidden = true; }, 2800);
  }

  /* 自适应标尺刻度步长 */
  function niceStep(minPx) {
    var steps = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 5000];
    for (var i = 0; i < steps.length; i++) if (steps[i] >= minPx) return steps[i];
    return 10000;
  }

  function safeFilename(name) {
    return String(name || 'htmlboard').replace(/[\\/:*?"<>|]/g, '_');
  }

  /* CSS 源码 <-> 样式对象（核心几何属性之外的全部样式都走这里） */
  function camelToKebab(name) {
    if (name.indexOf('--') === 0) return name;
    return name.replace(/[A-Z]/g, function (m) { return '-' + m.toLowerCase(); }).replace(/^ms-/, '-ms-');
  }
  function kebabToCamel(name) {
    if (name.indexOf('--') === 0) return name;
    return name.replace(/^-/, '').replace(/-([a-z])/g, function (_, c) { return c.toUpperCase(); });
  }
  function styleToCss(style) {
    var lines = [];
    Object.keys(style || {}).forEach(function (k) {
      var v = style[k];
      if (v == null || v === '') return;
      lines.push(camelToKebab(k) + ': ' + v + ';');
    });
    return lines.join('\n');
  }
  function cssToStyle(text) {
    var out = {};
    var src = String(text || '').replace(/\/\*[\s\S]*?\*\//g, '');
    var parts = [], buf = '', depth = 0, quote = '';
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (quote) {
        buf += ch;
        if (ch === quote && src[i - 1] !== '\\') quote = '';
        continue;
      }
      if (ch === '"' || ch === "'") { quote = ch; buf += ch; continue; }
      if (ch === '(') depth++;
      else if (ch === ')') depth = Math.max(0, depth - 1);
      if (ch === ';' && depth === 0) { parts.push(buf); buf = ''; }
      else buf += ch;
    }
    if (buf.trim()) parts.push(buf);
    parts.forEach(function (part) {
      var idx = part.indexOf(':');
      if (idx < 0) return;
      var prop = part.slice(0, idx).trim();
      var val = part.slice(idx + 1).trim();
      if (!prop || !val) return;
      out[prop.indexOf('--') === 0 ? prop : kebabToCamel(prop)] = val;
    });
    return out;
  }

  /* 极简事件总线 */
  var listeners = {};
  HB.on = function (evt, fn) {
    (listeners[evt] = listeners[evt] || []).push(fn);
    return function () {
      listeners[evt] = listeners[evt].filter(function (f) { return f !== fn; });
    };
  };
  HB.emit = function (evt, payload) {
    (listeners[evt] || []).forEach(function (fn) { fn(payload); });
  };

  /* ---------- 自定义下拉选择（替代原生 select） ---------- */
  function dropdownHTML(attrs, value, options) {
    var cur = null;
    for (var i = 0; i < options.length; i++) {
      if (String(options[i][0]) === String(value)) { cur = options[i]; break; }
    }
    if (!cur) cur = options[0];
    return '<div class="dropdown"' + (attrs ? ' ' + attrs : '') + ' data-value="' + escapeHtml(String(cur[0])) + '">' +
      '<button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false">' +
      '<span class="dropdown-value">' + escapeHtml(cur[1]) + '</span>' +
      '<svg class="icon dropdown-arrow" viewBox="0 0 24 24"><path d="m6 9 6 6 6-6"/></svg>' +
      '</button>' +
      '<div class="dropdown-menu" role="listbox">' +
      options.map(function (o) {
        var on = String(o[0]) === String(cur[0]);
        return '<button type="button" class="dropdown-item' + (on ? ' active' : '') + '" role="option" data-value="' +
          escapeHtml(String(o[0])) + '"' + (on ? ' aria-selected="true"' : '') + '>' +
          '<span>' + escapeHtml(o[1]) + '</span>' +
          '<svg class="icon dropdown-check" viewBox="0 0 24 24"><path d="m5 12 5 5 9-10"/></svg>' +
          '</button>';
      }).join('') +
      '</div></div>';
  }

  /* 把 DOM 上的 data-value 同步到元素 value 属性，供代码按 .value 读取 */
  function syncDropdowns(root) {
    var list = (root || document).querySelectorAll('.dropdown');
    Array.prototype.forEach.call(list, function (dd) { dd.value = dd.dataset.value || ''; });
  }

  function closeDropdowns(except) {
    Array.prototype.forEach.call(document.querySelectorAll('.dropdown.open'), function (dd) {
      if (dd === except) return;
      dd.classList.remove('open');
      var btn = dd.querySelector('.dropdown-btn');
      if (btn) btn.setAttribute('aria-expanded', 'false');
    });
  }

  function setDropdownValue(dd, value) {
    var items = dd.querySelectorAll('.dropdown-item');
    var label = '';
    Array.prototype.forEach.call(items, function (it) {
      var on = it.dataset.value === String(value);
      it.classList.toggle('active', on);
      if (on) { it.setAttribute('aria-selected', 'true'); label = it.querySelector('span').textContent; }
      else it.removeAttribute('aria-selected');
    });
    if (label === '' && items.length) {
      items[0].classList.add('active');
      items[0].setAttribute('aria-selected', 'true');
      label = items[0].querySelector('span').textContent;
      value = items[0].dataset.value;
    }
    dd.dataset.value = String(value);
    dd.value = String(value);
    var v = dd.querySelector('.dropdown-value');
    if (v) v.textContent = label;
  }

  var dropdownsInited = false;
  function initDropdowns() {
    if (dropdownsInited) return;
    dropdownsInited = true;
    document.addEventListener('click', function (e) {
      var t = e.target;
      if (!t || !t.closest) return;
      var item = t.closest('.dropdown-item');
      if (item) {
        var dd = item.closest('.dropdown');
        if (!dd) return;
        e.preventDefault();
        setDropdownValue(dd, item.dataset.value);
        closeDropdowns();
        dd.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
      var btn = t.closest('.dropdown-btn');
      if (btn) {
        var root = btn.closest('.dropdown');
        if (!root) return;
        e.preventDefault();
        var willOpen = !root.classList.contains('open');
        closeDropdowns(root);
        root.classList.toggle('open', willOpen);
        btn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        return;
      }
      if (!t.closest('.dropdown')) closeDropdowns();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && document.querySelector('.dropdown.open')) {
        e.preventDefault();
        e.stopPropagation();
        closeDropdowns();
      }
    }, true);
  }

  HB.utils = {
    uid: uid, clamp: clamp, num: num, round: round, deepClone: deepClone,
    escapeHtml: escapeHtml, sanitizeHTML: sanitizeHTML,
    downloadBlob: downloadBlob, downloadText: downloadText,
    toast: toast, niceStep: niceStep, safeFilename: safeFilename,
    camelToKebab: camelToKebab, kebabToCamel: kebabToCamel,
    styleToCss: styleToCss, cssToStyle: cssToStyle,
    dropdownHTML: dropdownHTML, syncDropdowns: syncDropdowns, initDropdowns: initDropdowns
  };
})(window.HB);
