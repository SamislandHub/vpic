/* 缩放、平移与视图应用 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var Z = HB.zoom = {};
  var MIN = 0.05, MAX = 8;

  function $(id) { return document.getElementById(id); }

  Z.apply = function () {
    var ui = HB.state.ui;
    var anchor = $('canvasAnchor');
    anchor.style.transform = 'translate(' + U.round(ui.panX, 2) + 'px,' + U.round(ui.panY, 2) + 'px) scale(' + ui.zoom + ')';
    anchor.style.setProperty('--inv-zoom', String(1 / ui.zoom));
    $('zoomText').textContent = Math.round(ui.zoom * 100) + '%';
    HB.emit('view:change');
  };

  /* 悬浮工具栏左缘、缩放条右缘对齐默认（适配视图）画布左右边线；缩放/平移时不跟着动 */
  Z.alignBars = function () {
    var stage = $('stage'), vp = HB.canvas.viewport();
    if (!stage || !vp) return;
    var bar = stage.querySelector('.topbar'), zb = stage.querySelector('.zoombar');
    if (!bar || !zb) return;
    var doc = HB.state.doc;
    var vpW = vp.clientWidth, vpH = vp.clientHeight;
    if (!vpW || !vpH) return;
    // 按"适配视图"计算默认画布位置，与当前缩放/平移无关
    var z = U.clamp(Math.min((vpW - 64) / doc.width, (vpH - 64) / doc.height), MIN, MAX);
    var stageW = stage.clientWidth;
    var boardLeft = vp.offsetLeft + (vpW - doc.width * z) / 2;
    var boardRight = boardLeft + doc.width * z;
    var M = 12, GAP = 8;
    var barW = bar.offsetWidth, zbW = zb.offsetWidth;
    var left = U.clamp(boardLeft, M, Math.max(M, stageW - barW - M));
    var right = U.clamp(stageW - boardRight, M, Math.max(M, stageW - zbW - M));
    if (left + barW + GAP > stageW - right - zbW) {
      // 画布太窄：缩放条先退回舞台右下，仍冲突时工具栏也退回左侧
      right = M;
      if (left + barW + GAP > stageW - right - zbW) left = M;
    }
    stage.style.setProperty('--bar-left', U.round(left, 1) + 'px');
    stage.style.setProperty('--bar-right', U.round(right, 1) + 'px');
  };

  /* 以视口内 (ax, ay) 为锚点缩放 */
  Z.set = function (zoom, ax, ay) {
    var ui = HB.state.ui;
    zoom = U.clamp(U.num(zoom, ui.zoom), MIN, MAX);
    var vp = HB.canvas.viewport();
    if (ax == null) ax = vp.clientWidth / 2;
    if (ay == null) ay = vp.clientHeight / 2;
    // 手动缩放/平移：退出自动适配，窗口再变化时只保留居中
    ui.autoFit = false;
    if (Math.abs(zoom - ui.zoom) < 1e-5) return;
    var ratio = zoom / ui.zoom;
    ui.panX = ax - (ax - ui.panX) * ratio;
    ui.panY = ay - (ay - ui.panY) * ratio;
    ui.zoom = zoom;
    Z.apply();
  };

  Z.step = function (dir) {
    Z.set(HB.state.ui.zoom * (dir > 0 ? 1.2 : 1 / 1.2));
  };

  /* 计算"恰好放下"的缩放比（含四周留白） */
  function fitZoom(vp, doc) {
    return Math.min((vp.clientWidth - 64) / doc.width, (vp.clientHeight - 64) / doc.height);
  }

  Z.fit = function () {
    var ui = HB.state.ui, doc = HB.state.doc;
    var vp = HB.canvas.viewport();
    if (!vp.clientWidth || !vp.clientHeight) return;
    // 记住用户是否在 100% 以下：fit 可以比 100% 更小（适配画布）
    ui.zoom = U.clamp(fitZoom(vp, doc), MIN, MAX);
    ui.panX = (vp.clientWidth - doc.width * ui.zoom) / 2;
    ui.panY = (vp.clientHeight - doc.height * ui.zoom) / 2;
    ui.autoFit = true;
    Z.apply();
  };

  Z.reset100 = function () {
    var ui = HB.state.ui, doc = HB.state.doc;
    var vp = HB.canvas.viewport();
    ui.zoom = 1;
    ui.panX = (vp.clientWidth - doc.width) / 2;
    ui.panY = (vp.clientHeight - doc.height) / 2;
    ui.autoFit = false;
    Z.apply();
  };

  /* 窗口/面板变化后，保持画布居中且尽量不越界 */
  Z.onViewportResize = function () {
    var ui = HB.state.ui, doc = HB.state.doc;
    var vp = HB.canvas.viewport();
    if (!vp.clientWidth || !vp.clientHeight) return;
    var z = ui.zoom, w = doc.width * z, h = doc.height * z;
    if (ui.autoFit) {
      // 适配模式：重新按新窗口算 fit 缩放，保证整幅可见
      Z.fit();
      return;
    }
    // 手动模式：窗口缩小到当前缩放装不下时，自动收进视口；
    // 否则以视口中心为锚点重新居中
    if (w > vp.clientWidth - 32 || h > vp.clientHeight - 32) {
      var fit = Math.min((vp.clientWidth - 32) / doc.width, (vp.clientHeight - 32) / doc.height);
      z = U.clamp(Math.min(z, fit), MIN, MAX);
      w = doc.width * z; h = doc.height * z;
      ui.zoom = z;
    }
    ui.panX = (vp.clientWidth - w) / 2;
    ui.panY = (vp.clientHeight - h) / 2;
    Z.apply();
  };

  Z.init = function () {
    var vp = HB.canvas.viewport();
    vp.addEventListener('wheel', function (e) {
      e.preventDefault();
      var ui = HB.state.ui;
      var r = vp.getBoundingClientRect();
      if (e.altKey) {
        ui.autoFit = false;
        ui.panX -= e.deltaX;
        ui.panY -= e.deltaY;
        Z.apply();
        return;
      }
      var factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      Z.set(ui.zoom * factor, e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });

    $('zoomInBtn').addEventListener('click', function () { Z.step(1); });
    $('zoomOutBtn').addEventListener('click', function () { Z.step(-1); });
    $('zoomTextBtn').addEventListener('click', Z.reset100);
    $('fitBtn').addEventListener('click', Z.fit);

    // 监听窗口尺寸与右侧面板显隐导致的视口变化（含 debounce）
    var resizeTimer = null;
    function schedule() {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () { Z.onViewportResize(); Z.alignBars(); }, 60);
    }
    window.addEventListener('resize', schedule);
    if (typeof ResizeObserver === 'function') {
      var ro = new ResizeObserver(schedule);
      ro.observe(vp);
      ro.observe($('stage'));
    } else {
      window.addEventListener('resize', schedule);
    }
    // 画布尺寸变化（新建/属性改宽高）时重新对齐默认画布边线
    HB.on('doc:change', Z.alignBars);
    Z.alignBars();
  };
})(window.HB);
