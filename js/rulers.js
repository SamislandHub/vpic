/* 顶部/左侧标尺与可拖动辅助线 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var R = HB.rulers = {};
  var dragGuide = null; // { guide, axis }

  function $(id) { return document.getElementById(id); }

  R.render = function () {
    var ui = HB.state.ui, doc = HB.state.doc;
    var vp = HB.canvas.viewport();
    var vw = vp.clientWidth, vh = vp.clientHeight;
    if (!vw || !vh) return;

    var step = U.niceStep(64 / ui.zoom);
    var minor = step / 5;
    var startX = Math.floor((-ui.panX / ui.zoom) / step) * step;
    var endX = (vw - ui.panX) / ui.zoom;
    var startY = Math.floor((-ui.panY / ui.zoom) / step) * step;
    var endY = (vh - ui.panY) / ui.zoom;

    var h = [];
    for (var d = startX; d <= endX; d += minor) {
      var x = U.round(ui.panX + d * ui.zoom, 1);
      if (x < -1 || x > vw + 1) continue;
      var major = Math.abs(d / step - Math.round(d / step)) < 0.001;
      h.push('<line x1="' + x + '" y1="22" x2="' + x + '" y2="' + (major ? 10 : 16) + '" class="' + (major ? 'tick' : 'tick minor') + '" stroke-width="1"/>');
      if (major) h.push('<text x="' + (x + 3) + '" y="9" font-size="9" font-family="monospace">' + Math.round(d) + '</text>');
    }
    var v = [];
    for (var yd = startY; yd <= endY; yd += minor) {
      var y = U.round(ui.panY + yd * ui.zoom, 1);
      if (y < -1 || y > vh + 1) continue;
      var isMajor = Math.abs(yd / step - Math.round(yd / step)) < 0.001;
      v.push('<line x1="22" y1="' + y + '" x2="' + (isMajor ? 10 : 16) + '" y2="' + y + '" class="' + (isMajor ? 'tick' : 'tick minor') + '" stroke-width="1"/>');
      if (isMajor) {
        // 竖标尺文字旋转后需落在 22px 宽度内：基线放在 x=15，向上阅读，并在顶部留出空间避免裁切
        var ty = Math.max(24, y - 4);
        v.push('<text x="15" y="' + ty + '" font-size="9" font-family="monospace" transform="rotate(-90 15 ' + ty + ')">' + Math.round(yd) + '</text>');
      }
    }
    $('rulerHSvg').innerHTML = h.join('');
    $('rulerVSvg').innerHTML = v.join('');

    // 画布范围高亮
    var rangeH = $('rangeH'), rangeV = $('rangeV');
    rangeH.style.left = ui.panX + 'px';
    rangeH.style.width = doc.width * ui.zoom + 'px';
    rangeV.style.top = ui.panY + 'px';
    rangeV.style.height = doc.height * ui.zoom + 'px';

    R.syncGuides();
  };

  function placeGuide(el, g) {
    var ui = HB.state.ui;
    if (g.axis === 'h') el.style.top = (ui.panY + g.pos * ui.zoom) + 'px';
    else el.style.left = (ui.panX + g.pos * ui.zoom) + 'px';
    var tag = el.firstChild;
    if (tag) tag.textContent = Math.round(g.pos);
  }

  function makeGuideEl(g, idx) {
    var el = document.createElement('div');
    el.className = 'guide ' + g.axis;
    el.dataset.index = String(idx);
    el.dataset.axis = g.axis;
    var tag = document.createElement('span');
    tag.className = 'guide-tag';
    tag.textContent = Math.round(g.pos);
    tag.style.cssText = 'position:absolute;background:var(--accent);color:var(--accent-contrast);font:9px monospace;padding:1px 4px;border-radius:3px;pointer-events:none;white-space:nowrap;';
    if (g.axis === 'h') tag.style.cssText += 'left:4px;top:2px;';
    else tag.style.cssText += 'left:3px;top:4px;';
    el.appendChild(tag);
    return el;
  }

  /* 重建辅助线层（会销毁节点，拖动过程中不要调用） */
  R.renderGuides = function () {
    var layer = $('guideLayer');
    var ui = HB.state.ui;
    layer.innerHTML = '';
    if (!ui.showGuides) return;
    ui.guides.forEach(function (g, idx) {
      var el = makeGuideEl(g, idx);
      placeGuide(el, g);
      layer.appendChild(el);
    });
  };

  /* 原地同步位置：缩放/平移/拖动时使用，不打断指针捕获与双击 */
  R.syncGuides = function () {
    var layer = $('guideLayer');
    var ui = HB.state.ui;
    if (!ui.showGuides) { layer.innerHTML = ''; return; }
    var nodes = layer.children;
    if (nodes.length !== ui.guides.length) { R.renderGuides(); return; }
    for (var i = 0; i < ui.guides.length; i++) {
      var g = ui.guides[i], el = nodes[i];
      if (!el || el.dataset.axis !== g.axis) { R.renderGuides(); return; }
      el.dataset.index = String(i);
      placeGuide(el, g);
    }
  };

  R.setRulers = function (on) {
    HB.state.ui.showRulers = !!on;
    document.body.classList.toggle('rulers-hidden', !on);
    var btn = $('toggleRulerBtn');
    if (btn) btn.classList.toggle('active', !!on);
    HB.emit('view:change');
  };
  R.setGuides = function (on) {
    HB.state.ui.showGuides = !!on;
    document.body.classList.toggle('guides-hidden', !on);
    var btn = $('toggleGuideBtn');
    if (btn) btn.classList.toggle('active', !!on);
    R.renderGuides();
  };
  R.clearGuides = function () {
    HB.state.ui.guides = [];
    R.renderGuides();
  };

  function guidePos(axis, clientX, clientY) {
    var vp = HB.canvas.viewport().getBoundingClientRect();
    var ui = HB.state.ui;
    return U.round((axis === 'h' ? (clientY - vp.top - ui.panY) : (clientX - vp.left - ui.panX)) / ui.zoom, 1);
  }

  R.init = function () {
    var HAS_POINTER = typeof window.PointerEvent === 'function';

    function capture(e) {
      // 指针捕获：即使鼠标在窗口/预览面板外松开，也能收到结束事件
      if (HAS_POINTER && e.type === 'pointerdown' && e.target && e.target.setPointerCapture && e.pointerId != null) {
        try { e.target.setPointerCapture(e.pointerId); } catch (err) { /* 忽略 */ }
      }
    }

    function overRuler(axis, clientX, clientY) {
      var r = (axis === 'h' ? $('rulerH') : $('rulerV')).getBoundingClientRect();
      return clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom;
    }

    function startDrag(axis, guide, e) {
      dragGuide = { guide: guide, axis: axis };
      document.body.classList.add('guide-dragging');
      capture(e);
    }

    function endDrag(e) {
      if (!dragGuide) return;
      var d = dragGuide;
      dragGuide = null;
      document.body.classList.remove('guide-dragging');
      // 拖回标尺上松开 = 删除该辅助线
      if (e && e.type !== 'blur' && e.type !== 'pointercancel' &&
          typeof e.clientX === 'number' && overRuler(d.axis, e.clientX, e.clientY)) {
        var idx = HB.state.ui.guides.indexOf(d.guide);
        if (idx >= 0) HB.state.ui.guides.splice(idx, 1);
        R.renderGuides();
        U.toast('已删除辅助线');
      }
    }

    // 同时监听 pointer 与 mouse 事件：真实操作走 pointer（可捕获），
    // 脚本合成的 MouseEvent（AI 自动化常用）走 mouse；已有拖动时忽略重复的按下事件。
    function onDown(el, handler) {
      ['pointerdown', 'mousedown'].forEach(function (type) {
        el.addEventListener(type, function (e) {
          if (dragGuide) return;
          handler(e);
        });
      });
    }

    onDown($('rulerH'), function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      var g = { axis: 'h', pos: guidePos('h', e.clientX, e.clientY) };
      HB.state.ui.guides.push(g);
      R.renderGuides();
      startDrag('h', g, e);
    });
    onDown($('rulerV'), function (e) {
      if (e.button !== 0) return;
      e.preventDefault();
      var g = { axis: 'v', pos: guidePos('v', e.clientX, e.clientY) };
      HB.state.ui.guides.push(g);
      R.renderGuides();
      startDrag('v', g, e);
    });
    onDown($('guideLayer'), function (e) {
      var node = e.target.closest('.guide');
      if (!node || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      var g = HB.state.ui.guides[Number(node.dataset.index)];
      if (!g) return;
      startDrag(g.axis, g, e);
    });
    $('guideLayer').addEventListener('dblclick', function (e) {
      var node = e.target.closest('.guide');
      if (!node) return;
      var idx = Number(node.dataset.index);
      if (!HB.state.ui.guides[idx]) return;
      HB.state.ui.guides.splice(idx, 1);
      R.renderGuides();
    });

    ['pointermove', 'mousemove'].forEach(function (type) {
      window.addEventListener(type, function (e) {
        if (!dragGuide) return;
        // 兜底：真实鼠标事件里按钮已全部松开，说明结束事件丢了（在窗口/面板外松手），
        // 立即收尾；不触发“拖回标尺删除”，因为这次并不是一次真正的放下操作。
        if (e.isTrusted && typeof e.buttons === 'number' && e.buttons === 0) { endDrag({ type: 'lost' }); return; }
        var g = dragGuide.guide;
        if (HB.state.ui.guides.indexOf(g) < 0) { endDrag({ type: 'lost' }); return; }
        g.pos = guidePos(dragGuide.axis, e.clientX, e.clientY);
        R.syncGuides();
      });
    });
    ['pointerup', 'mouseup'].forEach(function (type) {
      window.addEventListener(type, endDrag);
    });
    if (HAS_POINTER) window.addEventListener('pointercancel', endDrag);
    window.addEventListener('blur', function () { endDrag({ type: 'blur' }); });
    // 防止拖动时选中文字或触发原生拖拽
    document.addEventListener('dragstart', function (e) { if (dragGuide) e.preventDefault(); });
    document.addEventListener('selectstart', function (e) { if (dragGuide) e.preventDefault(); });

    var clearBtn = $('clearGuidesBtn');
    if (clearBtn) clearBtn.addEventListener('click', R.clearGuides);
    var guideBtn = $('toggleGuideBtn');
    if (guideBtn) guideBtn.addEventListener('click', function () { R.setGuides(!HB.state.ui.showGuides); });
    var rulerBtn = $('toggleRulerBtn');
    if (rulerBtn) rulerBtn.addEventListener('click', function () { R.setRulers(!HB.state.ui.showRulers); });
    var gridBtn = $('toggleGridBtn');
    if (gridBtn) gridBtn.addEventListener('click', function () {
      var ui = HB.state.ui;
      ui.showGrid = !ui.showGrid;
      gridBtn.classList.toggle('active', ui.showGrid);
      HB.emit('ui:change');
    });
    var snapBtn = $('toggleSnapBtn');
    if (snapBtn) snapBtn.addEventListener('click', function () {
      var ui = HB.state.ui;
      ui.showSnap = !ui.showSnap;
      snapBtn.classList.toggle('active', ui.showSnap);
      U.toast(ui.showSnap ? '已开启吸附' : '已关闭吸附');
    });
  };

  HB.on('view:change', R.render);
  HB.on('doc:change', R.render);
})(window.HB);
