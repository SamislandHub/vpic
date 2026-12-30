/* 元素 DOM 渲染（基础图形 + 任意 HTML，所有视觉样式均为内联，导出即所见） */
(function (HB) {
  'use strict';
  var U = HB.utils;
  /* 字体栈统一用单引号：既能直接写入 style 属性字符串，也能安全嵌进双引号包裹的 HTML 属性 */
  var FONT = "'PingFang SC','Microsoft YaHei','Segoe UI',system-ui,-apple-system,sans-serif";

  function svgMarkup(svg) {
    var doc = new DOMParser().parseFromString(String(svg || ''), 'text/html');
    var node = doc.querySelector('svg');
    if (!node) return '<svg viewBox="0 0 100 100" width="100%" height="100%"></svg>';
    node.querySelectorAll('script,foreignObject').forEach(function (n) { n.remove(); });
    function clean(el) {
      Array.prototype.slice.call(el.attributes || []).forEach(function (a) {
        if (/^on/i.test(a.name) || /javascript\s*:/i.test(a.value)) el.removeAttribute(a.name);
      });
      Array.prototype.slice.call(el.children || []).forEach(clean);
    }
    clean(node);
    node.setAttribute('width', '100%');
    node.setAttribute('height', '100%');
    node.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    return node.outerHTML;
  }

  function lineInner(el) {
    var d = el.line || { x1: 0, y1: el.h / 2, x2: el.w, y2: el.h / 2 };
    var color = el.style.stroke || el.style.color || '#1b1a18';
    var width = parseFloat(el.style.strokeWidth) || parseFloat(el.style.borderWidth) || 3;
    var dash = el.style.strokeDasharray || '';
    var angle = Math.atan2(d.y2 - d.y1, d.x2 - d.x1);
    var head = '';
    if (d.arrow) {
      var len = 9 + width * 1.6, spread = 0.42;
      var ax = d.x2 - len * Math.cos(angle - spread);
      var ay = d.y2 - len * Math.sin(angle - spread);
      var bx = d.x2 - len * Math.cos(angle + spread);
      var by = d.y2 - len * Math.sin(angle + spread);
      head = '<polygon points="' + d.x2 + ',' + d.y2 + ' ' + ax + ',' + ay + ' ' + bx + ',' + by + '" fill="' + U.escapeHtml(color) + '"/>';
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" width="100%" height="100%" viewBox="0 0 ' +
      Math.max(1, el.w) + ' ' + Math.max(1, el.h) + '" preserveAspectRatio="none" style="display:block;overflow:visible">' +
      '<line x1="' + d.x1 + '" y1="' + d.y1 + '" x2="' + d.x2 + '" y2="' + d.y2 + '" stroke="' + U.escapeHtml(color) +
      '" stroke-width="' + width + '" stroke-linecap="round"' + (dash ? ' stroke-dasharray="' + U.escapeHtml(dash) + '"' : '') + '/>' +
      head + '</svg>';
  }

  /* 应用几何与基础样式（拖拽时增量调用） */
  HB.applyElementStyle = function (node, el) {
    var s = node.style;
    s.left = U.round(el.x, 2) + 'px';
    s.top = U.round(el.y, 2) + 'px';
    s.width = U.round(el.w, 2) + 'px';
    s.height = U.round(el.h, 2) + 'px';
    s.opacity = String(el.opacity);
    var transform = '';
    // 允许 CSS 源码写任意 transform，再叠加核心旋转/翻转控件
    if (el.style && el.style.transform) transform += String(el.style.transform);
    if (el.rotation) transform += ' rotate(' + U.round(el.rotation, 2) + 'deg)';
    if (el.flipX || el.flipY) {
      transform += ' scaleX(' + (el.flipX ? -1 : 1) + ') scaleY(' + (el.flipY ? -1 : 1) + ')';
    }
    s.transform = transform.trim();
    node.hidden = !!el.hidden;
    node.dataset.locked = el.locked ? 'true' : 'false';
  };

  /* 生成一个完全由内联样式构成的 DOM 节点 */
  HB.buildElementNode = function (el) {
    var node = document.createElement('div');
    node.className = 'el el-' + el.type;
    node.dataset.elId = el.id;
    node.dataset.type = el.type;
    node.dataset.name = el.name;

    Object.keys(el.style || {}).forEach(function (k) {
      if (k === 'position' || k === 'left' || k === 'top' || k === 'width' || k === 'height' || k === 'opacity' || k === 'transform') return;
      var val = el.style[k];
      if (val == null || val === '') return;
      var priority = '';
      if (/!\s*important\s*$/i.test(val)) {
        priority = 'important';
        val = String(val).replace(/\s*!\s*important\s*$/i, '');
      }
      try { node.style.setProperty(U.camelToKebab(k), String(val), priority); } catch (e) { /* 忽略非法 CSS */ }
    });
    node.style.position = 'absolute';
    if (el.type === 'ellipse' && !node.style.borderRadius) node.style.borderRadius = '50%';
    if (el.type === 'text') {
      if (!node.style.fontFamily) node.style.fontFamily = FONT;
      if (!node.style.fontSize) node.style.fontSize = '24px';
      if (!node.style.color) node.style.color = '#1b1a18';
      if (!node.style.lineHeight) node.style.lineHeight = '1.45';
      if (!node.style.whiteSpace) node.style.whiteSpace = 'pre-wrap';
      if (!node.style.wordBreak) node.style.wordBreak = 'break-word';
      node.textContent = el.text;
    } else if (el.type === 'line') {
      node.innerHTML = lineInner(el);
    } else if (el.type === 'image') {
      if (el.src) {
        var img = document.createElement('img');
        img.src = el.src;
        img.alt = el.name || '';
        img.style.cssText = 'display:block;width:100%;height:100%;object-fit:' + (el.fit || 'cover') + ';';
        node.appendChild(img);
      } else {
        node.style.border = node.style.border || '2px dashed #d6cfc3';
        node.style.background = node.style.background || '#f6f3ee';
        node.style.display = 'flex';
        node.style.alignItems = 'center';
        node.style.justifyContent = 'center';
        node.style.color = '#9a9184';
        node.style.font = '12px ' + FONT;
        node.textContent = '图片占位 · 在属性面板上传图片';
      }
    } else if (el.type === 'svg') {
      node.innerHTML = svgMarkup(el.svg);
    } else if (el.type === 'html') {
      node.innerHTML = U.sanitizeHTML(el.html);
    } else if (el.type === 'js') {
      if (HB.jsRuntime) HB.jsRuntime.fillNode(node, el);
    } else if (el.type === 'group') {
      (el.children || []).forEach(function (child) {
        node.appendChild(HB.buildElementNode(child));
      });
    }
    HB.applyElementStyle(node, el);
    return node;
  };
})(window.HB);
