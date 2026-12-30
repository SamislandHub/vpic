/* 文档数据模型与历史快照 */
(function (HB) {
  'use strict';
  var U = HB.utils;

  HB.state = {
    doc: {
      width: 1200,
      height: 800,
      background: '#ffffff',
      elements: []
    },
    ui: {
      zoom: 1,
      panX: 0,
      panY: 0,
      selectedId: null,
      showRulers: true,
      showGrid: false,
      showGuides: true,
      showSnap: true,
      guides: [],
      activeTab: 'prop',
      autoFit: true,
      layerMulti: [],
      collapsed: {}
    },
    history: { past: [], future: [], limit: 80 }
  };

  var TYPE_NAMES = {
    rect: '矩形', ellipse: '椭圆', text: '文字', line: '线条',
    image: '图片', svg: 'SVG', html: 'HTML', group: '分组', js: 'JS 图形'
  };

  /* 把简写参数规整为统一的元素数据；类型与顺序即导出的 DOM 结构 */
  HB.normalizeElement = function (raw) {
    raw = raw || {};
    var type = String(raw.type || 'rect').toLowerCase();
    var el = {
      id: raw.id || U.uid('el'),
      type: type,
      name: raw.name || (TYPE_NAMES[type] || '元素'),
      x: U.num(raw.x, 0),
      y: U.num(raw.y, 0),
      w: U.num(raw.w, 200),
      h: U.num(raw.h, 100),
      rotation: U.num(raw.rotation, 0),
      flipX: !!raw.flipX,
      flipY: !!raw.flipY,
      opacity: raw.opacity == null ? 1 : U.clamp(U.num(raw.opacity, 1), 0, 1),
      hidden: !!raw.hidden,
      locked: !!raw.locked,
      text: raw.text != null ? String(raw.text) : '',
      html: raw.html != null ? String(raw.html) : '',
      svg: raw.svg != null ? String(raw.svg) : '',
      src: raw.src != null ? String(raw.src) : '',
      fit: raw.fit || 'cover',
      line: raw.line ? U.deepClone(raw.line) : null,
      style: U.deepClone(raw.style || {})
    };
    if (type === 'group') {
      el.children = Array.isArray(raw.children) ? raw.children.map(HB.normalizeElement) : [];
    }
    if (type === 'js') {
      el.js = raw.js != null ? String(raw.js) : '';
      el.params = raw.params && typeof raw.params === 'object' ? U.deepClone(raw.params) : {};
    }
    // AI 友好简写 → 内联 CSS 样式
    var s = el.style;
    if (raw.fill != null) s.background = raw.fill;
    if (raw.background != null && s.background == null) s.background = raw.background;
    if (raw.radius != null) s.borderRadius = typeof raw.radius === 'number' ? raw.radius + 'px' : raw.radius;
    if (raw.stroke != null) {
      var sw = raw.strokeWidth != null ? raw.strokeWidth : 1;
      s.border = (typeof sw === 'number' ? sw + 'px' : sw) + ' solid ' + raw.stroke;
    }
    if (raw.strokeWidth != null && raw.stroke == null) s.borderWidth = typeof raw.strokeWidth === 'number' ? raw.strokeWidth + 'px' : raw.strokeWidth;
    if (raw.shadow != null) s.boxShadow = raw.shadow;
    if (raw.color != null) s.color = raw.color;
    if (raw.size != null) s.fontSize = typeof raw.size === 'number' ? raw.size + 'px' : raw.size;
    if (raw.fontSize != null && typeof raw.fontSize === 'number') s.fontSize = raw.fontSize + 'px';
    if (raw.weight != null) s.fontWeight = raw.weight;
    if (raw.align != null) s.textAlign = raw.align;
    if (raw.font != null) s.fontFamily = raw.font;
    if (raw.padding != null) s.padding = typeof raw.padding === 'number' ? raw.padding + 'px' : raw.padding;
    if (raw.lineHeight != null) s.lineHeight = raw.lineHeight;
    if (raw.letterSpacing != null) s.letterSpacing = typeof raw.letterSpacing === 'number' ? raw.letterSpacing + 'px' : raw.letterSpacing;
    return el;
  };

  HB.getElement = function (id) {
    var list = HB.state.doc.elements;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  };
  HB.getSelected = function () { return HB.getElement(HB.state.ui.selectedId); };

  HB.select = function (id) {
    if (id && !HB.getElement(id)) id = null;
    HB.state.ui.selectedId = id;
    HB.emit('selection:change', id);
    return id ? HB.getElement(id) : null;
  };

  HB.addElement = function (raw, opts) {
    var el = HB.normalizeElement(raw);
    HB.state.doc.elements.push(el);
    HB.select(el.id);
    if (!opts || opts.commit !== false) HB.commit();
    return el;
  };

  HB.removeElement = function (id) {
    var list = HB.state.doc.elements;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) {
        list.splice(i, 1);
        if (HB.state.ui.selectedId === id) HB.select(null);
        HB.commit();
        return true;
      }
    }
    return false;
  };

  /* 把多个顶层元素合并为一个分组；子元素坐标改为相对分组左上角 */
  HB.groupElements = function (ids) {
    var list = HB.state.doc.elements;
    var set = {};
    (ids || []).forEach(function (id) { set[id] = true; });
    var picked = list.filter(function (el) { return set[el.id]; });
    if (picked.length < 2) return null;
    var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    picked.forEach(function (el) {
      minX = Math.min(minX, el.x);
      minY = Math.min(minY, el.y);
      maxX = Math.max(maxX, el.x + el.w);
      maxY = Math.max(maxY, el.y + el.h);
    });
    var firstIndex = list.indexOf(picked[0]);
    var insertAt = 0;
    for (var i = 0; i < firstIndex; i++) if (!set[list[i].id]) insertAt++;
    var children = picked.map(function (el) {
      var c = U.deepClone(el);
      c.x = U.round(el.x - minX, 2);
      c.y = U.round(el.y - minY, 2);
      return c;
    });
    HB.state.doc.elements = list.filter(function (el) { return !set[el.id]; });
    var group = HB.normalizeElement({
      type: 'group', name: '分组',
      x: minX, y: minY, w: maxX - minX, h: maxY - minY,
      children: children
    });
    HB.state.doc.elements.splice(insertAt, 0, group);
    HB.select(group.id);
    HB.commit();
    return group;
  };

  /* 解散分组：把子元素坐标换算回画布绝对坐标，并继承分组旋转/透明度 */
  HB.ungroupElement = function (id) {
    var list = HB.state.doc.elements;
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].id === id) { idx = i; break; }
    if (idx < 0) return null;
    var g = list[idx];
    if (g.type !== 'group') return null;
    var gcx = g.x + g.w / 2, gcy = g.y + g.h / 2;
    var rad = (g.rotation || 0) * Math.PI / 180;
    var kids = (g.children || []).map(function (c) {
      var child = U.deepClone(c);
      if (g.rotation) {
        var ccx = g.x + child.x + child.w / 2, ccy = g.y + child.y + child.h / 2;
        var dx = ccx - gcx, dy = ccy - gcy;
        var nx = gcx + dx * Math.cos(rad) - dy * Math.sin(rad);
        var ny = gcy + dx * Math.sin(rad) + dy * Math.cos(rad);
        child.rotation = U.round((child.rotation || 0) + g.rotation, 2);
        child.x = U.round(nx - child.w / 2, 2);
        child.y = U.round(ny - child.h / 2, 2);
      } else {
        child.x = U.round(g.x + child.x, 2);
        child.y = U.round(g.y + child.y, 2);
      }
      if (g.opacity != null && g.opacity !== 1) child.opacity = (child.opacity == null ? 1 : child.opacity) * g.opacity;
      return child;
    });
    Array.prototype.splice.apply(HB.state.doc.elements, [idx, 1].concat(kids));
    HB.select(null);
    HB.commit();
    return kids;
  };

  HB.reorderElement = function (id, dir) {
    var list = HB.state.doc.elements;
    var i = list.findIndex(function (e) { return e.id === id; });
    if (i < 0) return false;
    var j = dir === 'up' ? i + 1 : i - 1;
    if (j < 0 || j >= list.length) return false;
    var tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    HB.commit();
    return true;
  };

  HB.setCanvas = function (width, height, background) {
    var doc = HB.state.doc;
    if (width != null) doc.width = Math.max(1, Math.round(U.num(width, doc.width)));
    if (height != null) doc.height = Math.max(1, Math.round(U.num(height, doc.height)));
    if (background != null) doc.background = String(background);
    HB.commit();
    return doc;
  };

  HB.clearElements = function () {
    HB.state.doc.elements = [];
    HB.select(null);
    HB.commit();
  };

  HB.replaceDoc = function (doc, opts) {
    var d = doc || {};
    HB.state.doc = {
      width: Math.max(1, Math.round(U.num(d.width, 1200))),
      height: Math.max(1, Math.round(U.num(d.height, 800))),
      background: d.background != null ? String(d.background) : '#ffffff',
      elements: Array.isArray(d.elements) ? d.elements.map(HB.normalizeElement) : []
    };
    HB.select(null);
    if (!opts || opts.commit !== false) HB.commit();
    HB.emit('doc:change', HB.state.doc);
    return HB.state.doc;
  };

  /* 历史快照：past 保存「修改前」的状态，future 保存被撤销的状态 */
  var lastSnapshot = null;
  function snapshot() { return JSON.stringify(HB.state.doc); }

  HB.commit = function () {
    var cur = snapshot();
    if (HB._batchDepth > 0) {
      // 批量事务中：只刷新视图，历史在 endBatch 统一记录
      HB.emit('doc:change', HB.state.doc);
      return;
    }
    var h = HB.state.history;
    if (lastSnapshot !== null && lastSnapshot !== cur) {
      h.past.push(lastSnapshot);
      if (h.past.length > h.limit) h.past.shift();
      h.future = [];
      HB.emit('history:change', h);
    }
    lastSnapshot = cur;
    HB.emit('doc:change', HB.state.doc);
  };

  /* 批量事务：AI 一次执行多条命令时只产生一条撤销记录 */
  HB._batchDepth = 0;
  HB.beginBatch = function () { HB._batchDepth += 1; };
  HB.endBatch = function () {
    HB._batchDepth = Math.max(0, HB._batchDepth - 1);
    if (HB._batchDepth === 0) HB.commit();
  };

  HB.resetHistory = function () {
    var h = HB.state.history;
    h.past = [];
    h.future = [];
    lastSnapshot = snapshot();
    HB.emit('history:change', h);
  };

  HB.undo = function () {
    var h = HB.state.history;
    if (!h.past.length) return false;
    h.future.push(snapshot());
    var prev = h.past.pop();
    HB.state.doc = JSON.parse(prev);
    lastSnapshot = prev;
    if (!HB.getElement(HB.state.ui.selectedId)) HB.select(null);
    HB.emit('history:change', h);
    HB.emit('doc:change', HB.state.doc);
    return true;
  };

  HB.redo = function () {
    var h = HB.state.history;
    if (!h.future.length) return false;
    h.past.push(snapshot());
    var next = h.future.pop();
    HB.state.doc = JSON.parse(next);
    lastSnapshot = next;
    if (!HB.getElement(HB.state.ui.selectedId)) HB.select(null);
    HB.emit('history:change', h);
    HB.emit('doc:change', HB.state.doc);
    return true;
  };
})(window.HB);
