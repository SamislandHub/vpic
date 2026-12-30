/* DOM 画布渲染、选中变换、拖拽与吸附 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var C = HB.canvas = {};
  var nodeMap = {};
  var drag = null;
  var spaceDown = false;
  var lastDown = { t: 0, x: 0, y: 0 };

  function $(id) { return document.getElementById(id); }
  C.board = function () { return $('board'); };
  C.overlay = function () { return $('overlay'); };
  C.viewport = function () { return $('viewport'); };

  /* 屏幕坐标 → 文档坐标 */
  C.docPoint = function (clientX, clientY) {
    var r = C.viewport().getBoundingClientRect();
    var ui = HB.state.ui;
    return {
      x: (clientX - r.left - ui.panX) / ui.zoom,
      y: (clientY - r.top - ui.panY) / ui.zoom
    };
  };

  /* 全量渲染画布 */
  C.renderAll = function () {
    var doc = HB.state.doc;
    var board = C.board();
    board.style.width = doc.width + 'px';
    board.style.height = doc.height + 'px';
    var bg = String(doc.background == null ? '' : doc.background).trim();
    var transparent = !bg || /^transparent$/i.test(bg) || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(bg);
    board.classList.toggle('board-transparent', transparent);
    board.style.background = transparent ? '' : doc.background;
    board.classList.toggle('show-grid', HB.state.ui.showGrid);
    board.innerHTML = '';
    nodeMap = {};
    if (HB.jsRuntime) HB.jsRuntime.prune(doc);
    doc.elements.forEach(function (el) {
      var node = HB.buildElementNode(el);
      nodeMap[el.id] = node;
      board.appendChild(node);
    });
    if (HB.jsRuntime) HB.jsRuntime.scheduleAll(doc);
    C.renderSelection();
    HB.emit('canvas:render', doc);
  };

  /* 增量同步单个元素 */
  C.syncElement = function (el) {
    var node = nodeMap[el.id];
    if (el.type === 'group' && node) {
      // 分组缩放/子元素变化时需要重建内部 DOM
      var fresh = HB.buildElementNode(el);
      node.parentNode.replaceChild(fresh, node);
      nodeMap[el.id] = fresh;
      return fresh;
    }
    if (!node) {
      node = HB.buildElementNode(el);
      nodeMap[el.id] = node;
      C.board().appendChild(node);
    } else {
      HB.applyElementStyle(node, el);
    }
    return node;
  };

  /* 重绘选中框与手柄 */
  C.renderSelection = function () {
    var overlay = C.overlay();
    overlay.innerHTML = '';
    var el = HB.getSelected();
    if (!el || el.hidden) return;
    var box = document.createElement('div');
    box.className = 'sel-box' + (el.locked ? ' locked' : '');
    box.style.left = el.x + 'px';
    box.style.top = el.y + 'px';
    box.style.width = el.w + 'px';
    box.style.height = el.h + 'px';
    box.style.transform = el.rotation ? 'rotate(' + el.rotation + 'deg)' : '';
    if (!el.locked) {
      ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rotate'].forEach(function (h) {
        var handle = document.createElement('div');
        handle.className = 'sel-handle';
        handle.dataset.handle = h;
        handle.title = h === 'rotate' ? '拖动旋转（按住 Shift 吸附 15°）' : '拖动缩放';
        box.appendChild(handle);
      });
    }
    overlay.appendChild(box);
    C.snapLines().forEach(function (line) { overlay.appendChild(line); });
  };

  var activeSnap = [];
  C.setSnapLines = function (lines) {
    activeSnap = lines || [];
    C.renderSelection();
  };

  /* 吸附计算：辅助线、画布中心/边缘、其他元素边缘与中心 */
  function calcSnap(el, x, y) {
    if (!HB.state.ui.showSnap) return { x: x, y: y, lines: [] };
    var threshold = 6 / HB.state.ui.zoom;
    var doc = HB.state.doc;
    var xTargets = [0, doc.width / 2, doc.width];
    var yTargets = [0, doc.height / 2, doc.height];
    HB.state.ui.guides.forEach(function (g) {
      (g.axis === 'v' ? xTargets : yTargets).push(g.pos);
    });
    doc.elements.forEach(function (other) {
      if (other.id === el.id || other.hidden) return;
      xTargets.push(other.x, other.x + other.w / 2, other.x + other.w);
      yTargets.push(other.y, other.y + other.h / 2, other.y + other.h);
    });

    var bestX = null, bestY = null, dx = threshold + 1, dy = threshold + 1;
    var edgesX = [x, x + el.w / 2, x + el.w];
    var edgesY = [y, y + el.h / 2, y + el.h];
    edgesX.forEach(function (edge) {
      xTargets.forEach(function (t) {
        var d = Math.abs(edge - t);
        if (d < dx) { dx = d; bestX = { offset: t - edge, line: t }; }
      });
    });
    edgesY.forEach(function (edge) {
      yTargets.forEach(function (t) {
        var d = Math.abs(edge - t);
        if (d < dy) { dy = d; bestY = { offset: t - edge, line: t }; }
      });
    });
    var lines = [];
    if (bestX && dx <= threshold) {
      x = U.round(x + bestX.offset, 1);
      lines.push({ axis: 'v', pos: bestX.line });
    }
    if (bestY && dy <= threshold) {
      y = U.round(y + bestY.offset, 1);
      lines.push({ axis: 'h', pos: bestY.line });
    }
    return { x: x, y: y, lines: lines };
  }

  function buildSnapLines(lines) {
    return lines.map(function (l) {
      var d = document.createElement('div');
      d.className = 'snap-line ' + l.axis;
      if (l.axis === 'v') d.style.left = l.pos + 'px';
      else d.style.top = l.pos + 'px';
      return d;
    });
  }
  C.snapLines = function () { return buildSnapLines(activeSnap); };

  /* 元素就地编辑文字 */
  function beginTextEdit(el, node) {
    if (el.locked || el.type !== 'text') return;
    var original = el.text;
    node.contentEditable = 'true';
    node.spellcheck = false;
    node.style.userSelect = 'text';
    node.style.cursor = 'text';
    node.focus();
    var range = document.createRange();
    range.selectNodeContents(node);
    var sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    function finish(save) {
      node.removeEventListener('blur', onBlur);
      node.removeEventListener('keydown', onKey);
      node.removeEventListener('paste', onPaste);
      node.contentEditable = 'false';
      node.style.userSelect = '';
      node.style.cursor = '';
      if (save) {
        el.text = node.innerText.replace(/\r/g, '').slice(0, 2000);
        HB.commit();
      } else {
        node.textContent = original;
      }
    }
    function onBlur() { finish(true); }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); finish(false); }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); finish(true); }
    }
    /* 只允许粘贴纯文本，避免把外部 HTML/图片带进画布 */
    function onPaste(ev) {
      ev.preventDefault();
      var text = '';
      try { text = (ev.clipboardData || window.clipboardData).getData('text/plain') || ''; } catch (err) { text = ''; }
      text = String(text).replace(/\r/g, '').slice(0, 2000);
      try {
        if (document.queryCommandSupported && document.queryCommandSupported('insertText')) {
          document.execCommand('insertText', false, text);
        } else {
          var sel2 = window.getSelection();
          if (sel2 && sel2.rangeCount) {
            var rg = sel2.getRangeAt(0);
            rg.deleteContents();
            rg.insertNode(document.createTextNode(text));
            rg.collapse(false);
          }
        }
      } catch (err2) { /* 忽略粘贴失败 */ }
    }
    node.addEventListener('blur', onBlur);
    node.addEventListener('keydown', onKey);
    node.addEventListener('paste', onPaste);
  }

  function onMouseDown(e) {
    var ui = HB.state.ui;
    // 空格或中键：平移画布
    if (spaceDown || e.button === 1) {
      e.preventDefault();
      document.body.classList.add('panning');
      drag = { mode: 'pan', startX: e.clientX, startY: e.clientY, panX: ui.panX, panY: ui.panY };
      return;
    }
    if (e.button !== 0) return;
    // 正在就地编辑文字：把鼠标事件留给 contenteditable（定位光标、选词）
    if (e.target && e.target.isContentEditable) return;

    var handle = e.target.closest('.sel-handle');
    if (handle) {
      e.preventDefault();
      e.stopPropagation();
      var el = HB.getSelected();
      if (!el || el.locked) return;
      var p = C.docPoint(e.clientX, e.clientY);
      var cx = el.x + el.w / 2, cy = el.y + el.h / 2;
      var rad = el.rotation * Math.PI / 180;
      drag = {
        mode: handle.dataset.handle === 'rotate' ? 'rotate' : 'resize',
        handle: handle.dataset.handle,
        id: el.id,
        startX: el.x, startY: el.y, startW: el.w, startH: el.h,
        cx: cx, cy: cy, rad: rad,
        startAngle: Math.atan2(p.y - cy, p.x - cx),
        startRotation: el.rotation,
        startLocal: toLocal(p, cx, cy, rad),
        startChildren: el.type === 'group' ? U.deepClone(el.children || []) : null
      };
      return;
    }

    // 自定义双击检测：点击元素后的 commit 会重建画布 DOM，原生 dblclick 可能不触发或目标失效
    var now = Date.now();
    var isDouble = now - lastDown.t < 380 &&
      Math.abs(e.clientX - lastDown.x) < 6 && Math.abs(e.clientY - lastDown.y) < 6;
    lastDown = { t: isDouble ? 0 : now, x: e.clientX, y: e.clientY };
    if (isDouble) {
      e.preventDefault();
      handleDoubleClick(e);
      return;
    }

    var elNode = e.target.closest('.board > .el');
    if (elNode) {
      var target = HB.getElement(elNode.dataset.elId);
      if (!target) return;
      HB.select(target.id);
      if (target.locked) return;
      e.preventDefault();
      var pt = C.docPoint(e.clientX, e.clientY);
      drag = {
        mode: 'move', id: target.id,
        startDoc: pt, startX: target.x, startY: target.y
      };
      return;
    }

    // 点击画布空白：取消选中
    HB.select(null);
  }

  function toLocal(p, cx, cy, rad) {
    var dx = p.x - cx, dy = p.y - cy;
    var c = Math.cos(-rad), s = Math.sin(-rad);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }
  function toWorld(p, cx, cy, rad) {
    var c = Math.cos(rad), s = Math.sin(rad);
    return { x: cx + p.x * c - p.y * s, y: cy + p.x * s + p.y * c };
  }

  function onMouseMove(e) {
    if (!drag) return;
    // 兜底：真实鼠标事件里按钮已全部松开，说明 mouseup 丢失（在窗口外松手），立即收尾。
    // 只对真实事件生效，避免误伤脚本合成的 MouseEvent（buttons 默认为 0）。
    if (e.isTrusted && typeof e.buttons === 'number' && e.buttons === 0) { onMouseUp(); return; }
    var ui = HB.state.ui;
    if (drag.mode === 'pan') {
      ui.panX = drag.panX + (e.clientX - drag.startX);
      ui.panY = drag.panY + (e.clientY - drag.startY);
      HB.emit('view:change');
      return;
    }
    var el = HB.getElement(drag.id);
    if (!el) return;
    var p = C.docPoint(e.clientX, e.clientY);

    if (drag.mode === 'move') {
      var nx = U.round(drag.startX + (p.x - drag.startDoc.x), 1);
      var ny = U.round(drag.startY + (p.y - drag.startDoc.y), 1);
      var snapped = calcSnap(el, nx, ny);
      el.x = snapped.x; el.y = snapped.y;
      activeSnap = snapped.lines;
      C.syncElement(el);
      C.renderSelection();
      HB.emit('element:live', el);
    } else if (drag.mode === 'resize') {
      var loc = toLocal(p, drag.cx, drag.cy, drag.rad);
      var dLx = loc.x - drag.startLocal.x;
      var dLy = loc.y - drag.startLocal.y;
      var h = drag.handle;
      var w = drag.startW, ht = drag.startH;
      if (h.indexOf('e') >= 0) w = Math.max(8, drag.startW + dLx);
      if (h.indexOf('w') >= 0) w = Math.max(8, drag.startW - dLx);
      if (h.indexOf('s') >= 0) ht = Math.max(8, drag.startH + dLy);
      if (h.indexOf('n') >= 0) ht = Math.max(8, drag.startH - dLy);
      // 保持对侧锚点不动，再旋回世界坐标
      var ax = h.indexOf('e') >= 0 ? -drag.startW / 2 : (h.indexOf('w') >= 0 ? drag.startW / 2 : 0);
      var ay = h.indexOf('s') >= 0 ? -drag.startH / 2 : (h.indexOf('n') >= 0 ? drag.startH / 2 : 0);
      var newAx = h.indexOf('e') >= 0 ? -w / 2 : (h.indexOf('w') >= 0 ? w / 2 : 0);
      var newAy = h.indexOf('s') >= 0 ? -ht / 2 : (h.indexOf('n') >= 0 ? ht / 2 : 0);
      var center = toWorld({ x: ax - newAx, y: ay - newAy }, drag.cx, drag.cy, drag.rad);
      el.w = U.round(w, 1); el.h = U.round(ht, 1);
      el.x = U.round(center.x - w / 2, 1);
      el.y = U.round(center.y - ht / 2, 1);
      if (el.type === 'group' && drag.startChildren) {
        var sx = w / drag.startW, sy = ht / drag.startH;
        el.children = drag.startChildren.map(function (c) {
          var cc = U.deepClone(c);
          cc.x = U.round(c.x * sx, 2);
          cc.y = U.round(c.y * sy, 2);
          cc.w = Math.max(1, U.round(c.w * sx, 2));
          cc.h = Math.max(1, U.round(c.h * sy, 2));
          return cc;
        });
      }
      if (el.type === 'line' && el.line) {
        el.line.x2 = el.w; el.line.y2 = el.h;
        C.syncElement(el);
      }
      C.syncElement(el);
      C.renderSelection();
      HB.emit('element:live', el);
    } else if (drag.mode === 'rotate') {
      var angle = Math.atan2(p.y - drag.cy, p.x - drag.cx);
      var deg = drag.startRotation + (angle - drag.startAngle) * 180 / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      el.rotation = U.round(deg, 1);
      C.syncElement(el);
      C.renderSelection();
      HB.emit('element:live', el);
    }
  }

  function onMouseUp() {
    if (!drag) return;
    var mode = drag.mode;
    drag = null;
    activeSnap = [];
    document.body.classList.remove('panning');
    C.renderSelection();
    if (mode !== 'pan') HB.commit();
    else HB.emit('view:change');
  }

  /* 双击图层：唤起属性面板（文字同时进入编辑）；双击空白：面板展开时收起，隐藏时打开画布属性 */
  function handleDoubleClick(e) {
    var hit = document.elementFromPoint(e.clientX, e.clientY);
    var elNode = hit && hit.closest ? hit.closest('.board > .el') : null;
    if (!elNode) {
      if (HB.panels.isVisible()) HB.panels.hide();
      else if (hit && hit.closest && hit.closest('#board')) { HB.select(null); HB.panels.show('prop'); }
      return;
    }
    var el = HB.getElement(elNode.dataset.elId);
    if (!el) return;
    HB.select(el.id);
    HB.panels.show('prop');
    if (el.type === 'text') {
      // 等本次按下/抬起事件序列结束后再进入编辑，避免选区被后续点击重置
      setTimeout(function () {
        var live = nodeMap[el.id];
        if (live && live.isConnected) beginTextEdit(el, live);
      }, 60);
    }
  }

  C.setSpace = function (down) {
    spaceDown = down;
    document.body.classList.toggle('pan-ready', down);
  };
  C.isSpaceDown = function () { return spaceDown; };

  C.init = function () {
    var vp = C.viewport();
    vp.addEventListener('mousedown', onMouseDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', function () { if (drag) onMouseUp(); });
    vp.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  };

  HB.on('doc:change', C.renderAll);
  HB.on('selection:change', C.renderSelection);
  HB.on('ui:change', function () {
    C.board().classList.toggle('show-grid', HB.state.ui.showGrid);
    C.renderSelection();
  });
})(window.HB);
