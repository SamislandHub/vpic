/* 右侧面板：属性、图层与 AI 控制台 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var P = HB.panels = {};
  function $(id) { return document.getElementById(id); }

  P.setTab = function (name) {
    if (name !== 'prop' && name !== 'layers') name = 'prop';
    HB.state.ui.activeTab = name;
    document.querySelectorAll('.panel-tab').forEach(function (t) {
      t.classList.toggle('active', t.dataset.tab === name);
    });
    document.querySelectorAll('.pane').forEach(function (p) {
      p.classList.toggle('active', p.id === 'pane-' + name);
    });
    if (name === 'layers') P.renderLayers();
    if (name === 'prop') P.renderProps();
  };

  /* 右侧面板默认隐藏，通过双击画布元素（图层）唤起 */
  P.isVisible = function () { return !document.body.classList.contains('panel-hidden'); };
  P.show = function (tab) {
    document.body.classList.remove('panel-hidden');
    P.setTab(tab || HB.state.ui.activeTab || 'prop');
    HB.emit('view:change');
  };
  P.hide = function () {
    document.body.classList.add('panel-hidden');
    HB.emit('view:change');
  };
  P.toggle = function () { if (P.isVisible()) P.hide(); else P.show(); };

  function field(label, html) {
    return '<div class="prop-row"><label>' + label + '</label>' + html + '</div>';
  }
  var NUM_RANGES = {
    'doc.width': [32, 6000], 'doc.height': [32, 6000],
    'el.x': [-20000, 20000], 'el.y': [-20000, 20000],
    'el.w': [1, 6000], 'el.h': [1, 6000],
    'el.rotation': [-3600, 3600], 'el.opacity': [0, 1],
    'style.fontSizePx': [1, 800], 'style.strokeWidthPx': [0.5, 200]
  };
  function numField(label, fieldName, value, step) {
    var range = NUM_RANGES[fieldName];
    var extra = range ? ' min="' + range[0] + '" max="' + range[1] + '"' : '';
    return '<div class="prop-cell"><span>' + label + '</span><input class="input input-mono" type="number" step="' + (step || 1) + '"' + extra +
      ' data-field="' + fieldName + '" value="' + U.round(value, 2) + '"></div>';
  }
  /* 颜色只允许用取色器输入，旁边只读展示当前值，避免手输任意 CSS */
  function colorField(label, fieldName, value) {
    var hex = /^#[0-9a-fA-F]{6}$/.test(value || '') ? String(value).toLowerCase() : '#ffffff';
    var text = value == null || value === '' ? '—' : String(value);
    return field(label, '<div class="prop-color-row"><input class="color-input" type="color" data-color-for="' + fieldName +
      '" value="' + hex + '"><span class="prop-color-val" data-color-val="' + fieldName + '" title="' + U.escapeHtml(text) + '">' + U.escapeHtml(text) + '</span></div>');
  }

  function isValidHex(v) { return /^#[0-9a-fA-F]{6}$/.test(String(v || '')); }
  function parseNum(v) {
    if (v === '' || v == null) return NaN;
    var n = Number(v);
    return isFinite(n) ? n : NaN;
  }
  function cleanName(v) {
    var s = String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!s) return '元素';
    return s.slice(0, 40);
  }
  function sanitizeDash(v) {
    var s = String(v == null ? '' : v).replace(/[^0-9.,\s]/g, ' ').trim().slice(0, 24);
    if (!s) return '';
    var nums = s.split(/[\s,]+/).map(Number).filter(function (n) { return isFinite(n) && n >= 0 && n <= 500; });
    return nums.length ? nums.map(function (n) { return U.round(n, 2); }).join(' ') : '';
  }

  function isTransparentBg(v) {
    v = String(v == null ? '' : v).trim();
    return !v || /^transparent$/i.test(v) || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(v);
  }

  /* 画布属性（未选中元素时） */
  function renderDocProps() {
    var doc = HB.state.doc;
    return '<div class="prop-group"><div class="prop-group-title">画布 <em>DOC</em></div>' +
      '<div class="prop-grid">' + numField('宽', 'doc.width', doc.width) + numField('高', 'doc.height', doc.height) + '</div>' +
      colorField('背景', 'doc.background', doc.background) +
      '<label class="prop-check"><input type="checkbox" id="docTransparent"' + (isTransparentBg(doc.background) ? ' checked' : '') + '><span>透明背景（导出 PNG/WebP 保留透明）</span></label>' +
      '</div>' +
      '<div class="prop-group"><div class="prop-group-title">元素 <em>' + doc.elements.length + '</em></div>' +
      '<div class="prop-actions"><button class="btn btn-danger" id="clearBoardBtn">清空画布元素</button></div></div>';
  }

  /* 元素属性 */
  function renderElementProps(el) {
    var s = el.style || {};
    var html = '<div class="prop-group"><div class="prop-group-title">' + U.escapeHtml(el.name) + ' <em>' + el.type.toUpperCase() + '</em></div>' +
      field('名称', '<input class="input" maxlength="40" data-field="el.name" value="' + U.escapeHtml(el.name) + '">') +
      '<div class="prop-grid">' + numField('X', 'el.x', el.x) + numField('Y', 'el.y', el.y) + '</div>' +
      '<div class="prop-grid">' + numField('W', 'el.w', el.w) + numField('H', 'el.h', el.h) + '</div>' +
      '<div class="prop-grid">' + numField('旋转°', 'el.rotation', el.rotation) + numField('不透明度', 'el.opacity', el.opacity, 0.05) + '</div>' +
      '</div>';

    if (el.type === 'text') {
      var fs = parseFloat(s.fontSize);
      html += '<div class="prop-group"><div class="prop-group-title">文字 <em>TEXT</em></div>' +
        '<textarea class="input" rows="4" maxlength="2000" data-field="el.text">' + U.escapeHtml(el.text) + '</textarea>' +
        '<div class="prop-grid">' +
        '<div class="prop-cell"><span>字号</span><input class="input input-mono" type="number" min="1" max="800" data-field="style.fontSizePx" value="' + (isFinite(fs) ? fs : 24) + '"></div>' +
        '<div class="prop-cell"><span>字重</span>' + U.dropdownHTML('data-field="style.fontWeight"', String(s.fontWeight || '400'),
          ['300', '400', '500', '600', '700', '800'].map(function (w) { return [w, w]; })) + '</div></div>' +
        field('对齐', U.dropdownHTML('data-field="style.textAlign"', s.textAlign || 'left',
          [['left', '左对齐'], ['center', '居中'], ['right', '右对齐']])) +
        colorField('文字色', 'style.color', s.color || '#1b1a18') +
        '</div>';
    }

    if (el.type === 'image') {
      html += '<div class="prop-group"><div class="prop-group-title">图片 <em>IMAGE</em></div>' +
        '<div class="prop-actions"><button class="btn btn-accent" id="uploadImageBtn">上传本地图片</button>' +
        '<button class="btn" id="clearImageBtn">清除</button></div>' +
        field('填充方式', U.dropdownHTML('data-field="el.fit"', el.fit || 'cover',
        [['cover', '裁剪填满'], ['contain', '完整显示'], ['fill', '拉伸']])) +
        '</div>';
    }

    if (el.type === 'line') {
      var ld = el.line || { x1: 0, y1: 0, x2: el.w, y2: el.h };
      var sw = parseFloat(s.strokeWidth);
      html += '<div class="prop-group"><div class="prop-group-title">线条 <em>LINE</em></div>' +
        colorField('线条色', 'style.stroke', s.stroke || '#1b1a18') +
        '<div class="prop-grid">' + numField('线宽', 'style.strokeWidthPx', isFinite(sw) ? sw : 3) +
        '<div class="prop-cell"><span>虚线</span><input class="input input-mono" maxlength="24" data-field="style.strokeDasharray" value="' + U.escapeHtml(s.strokeDasharray || '') + '" placeholder="如 6 4"></div></div>' +
        '<label class="prop-check"><input type="checkbox" data-field="line.arrow"' + (ld.arrow ? ' checked' : '') + '><span>显示箭头</span></label>' +
        '</div>';
    }

    return html;
  }

  P.renderProps = function () {
    var el = HB.getSelected();
    $('propContent').innerHTML = el ? renderElementProps(el) : renderDocProps();
    U.syncDropdowns($('propContent'));
  };

  var ICON_COPY = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>';
  var ICON_TRASH = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>';

  P.renderLayers = function () {
    var list = HB.state.doc.elements;
    var ui = HB.state.ui;
    var selected = ui.selectedId;
    var multi = ui.layerMulti || [];
    var collapsed = ui.collapsed || {};
    var out = [];

    function row(el, parentId) {
      var isChild = !!parentId;
      var active = !isChild && el.id === selected;
      var cls = 'layer-item' + (active ? ' active' : '') + (multi.indexOf(el.id) >= 0 ? ' multi' : '') +
        (el.hidden ? ' hidden-layer' : '') + (isChild ? ' layer-child' : '');
      var data = ' data-id="' + U.escapeHtml(isChild ? parentId : el.id) + '"' +
        (isChild ? ' data-child-id="' + U.escapeHtml(el.id) + '"' : '');
      var html = '<div class="' + cls + '"' + data + '>' +
        '<span class="layer-badge">' + U.escapeHtml(el.type.slice(0, 4).toUpperCase()) + '</span>' +
        '<span class="layer-name">' + U.escapeHtml(el.name) + '</span>';
      if (!isChild && el.type === 'group') {
        var isCol = !!collapsed[el.id];
        html += '<button class="layer-mini layer-toggle" data-layer-op="toggle" title="' + (isCol ? '展开分组' : '收起分组') + '">' + (isCol ? '▸' : '▾') + '</button>';
      }
      html += '<button class="layer-mini' + (el.hidden ? '' : ' on') + '" data-layer-op="visible" title="显隐">👁</button>' +
        '<button class="layer-mini' + (el.locked ? ' on' : '') + '" data-layer-op="lock" title="锁定">🔒</button>';
      if (isChild) {
        html += '<button class="layer-mini" data-layer-op="delete" title="删除子图层" aria-label="删除子图层">' + ICON_TRASH + '</button>';
      } else {
        if (el.type === 'group') {
          html += '<button class="layer-mini" data-layer-op="ungroup" title="解散分组" aria-label="解散分组">⤴</button>';
        }
        html += '<button class="layer-mini" data-layer-op="duplicate" title="复制图层" aria-label="复制图层">' + ICON_COPY + '</button>' +
          '<button class="layer-mini" data-layer-op="delete" title="删除图层" aria-label="删除图层">' + ICON_TRASH + '</button>';
      }
      html += '</div>';
      return html;
    }

    for (var i = list.length - 1; i >= 0; i--) {
      var el = list[i];
      out.push(row(el, null));
      if (el.type === 'group' && !collapsed[el.id]) {
        var kids = el.children || [];
        for (var j = kids.length - 1; j >= 0; j--) out.push(row(kids[j], el.id));
      }
    }
    $('layerList').innerHTML = out.join('') || '<div class="prop-empty">画布还没有元素<br>从工具栏添加一个吧</div>';

    var groupBtn = $('groupBtn');
    if (groupBtn) {
      var valid = multi.filter(function (id) { return HB.getElement(id); });
      groupBtn.disabled = valid.length < 2;
      groupBtn.textContent = valid.length >= 2 ? '编组 (' + valid.length + ')' : '编组';
    }
    var ungroupBtn = $('ungroupBtn');
    if (ungroupBtn) {
      var sel = HB.getSelected();
      ungroupBtn.disabled = !(sel && sel.type === 'group');
    }
  };

  /* 属性字段变更：所有输入在这里统一校验、裁剪并返回应显示的规范值 */
  function applyField(target, value) {
    var el = HB.getSelected();
    var doc = HB.state.doc;
    var parts = target.split('.');
    var obj;
    if (parts[0] === 'doc') obj = doc;
    else if (parts[0] === 'el') obj = el;
    else if (parts[0] === 'style') obj = el ? el.style : null;
    else if (parts[0] === 'line') obj = el ? (el.line = el.line || { x1: 0, y1: 0, x2: el.w, y2: el.h }) : null;
    if (!obj) return null;
    var key = parts[1];
    var display = null;

    if (parts[0] === 'doc') {
      if (key === 'width' || key === 'height') {
        var dw = parseNum(value);
        if (isFinite(dw)) doc[key] = U.clamp(Math.round(dw), NUM_RANGES['doc.' + key][0], NUM_RANGES['doc.' + key][1]);
        display = String(doc[key]);
      } else if (key === 'background') {
        if (isValidHex(value)) doc.background = String(value).toLowerCase();
        display = doc.background;
      } else {
        return null;
      }
      HB.commit();
      if (key === 'background') {
        var cb = document.getElementById('docTransparent');
        if (cb) cb.checked = isTransparentBg(doc.background);
      }
      HB.zoom.apply();
      return display;
    }

    if (!el) return null;
    if (parts[0] === 'el') {
      if (key === 'name') {
        el.name = cleanName(value);
        display = el.name;
      } else if (key === 'x' || key === 'y') {
        var xy = parseNum(value);
        if (isFinite(xy)) el[key] = U.clamp(U.round(xy, 2), -20000, 20000);
        display = String(el[key]);
      } else if (key === 'w' || key === 'h') {
        var wh = parseNum(value);
        if (isFinite(wh)) el[key] = U.clamp(U.round(wh, 2), 1, 6000);
        display = String(el[key]);
      } else if (key === 'rotation') {
        var rot = parseNum(value);
        if (isFinite(rot)) el.rotation = U.clamp(U.round(rot, 2), -3600, 3600);
        display = String(el.rotation);
      } else if (key === 'opacity') {
        var op = parseNum(value);
        if (isFinite(op)) el.opacity = U.clamp(U.round(op, 2), 0, 1);
        display = String(el.opacity);
      } else if (key === 'fit') {
        if (['cover', 'contain', 'fill'].indexOf(String(value)) >= 0) el.fit = String(value);
        display = el.fit;
      } else if (key === 'text') {
        el.text = String(value == null ? '' : value).replace(/\r/g, '').slice(0, 2000);
        display = el.text;
      } else {
        return null;
      }
    } else if (parts[0] === 'style') {
      if (key === 'fontSizePx') {
        var fs = parseNum(value);
        if (isFinite(fs)) el.style.fontSize = U.clamp(U.round(fs, 1), 1, 800) + 'px';
        var fsNow = parseFloat(el.style.fontSize);
        display = String(isFinite(fsNow) ? fsNow : 24);
      } else if (key === 'strokeWidthPx') {
        var sw = parseNum(value);
        if (isFinite(sw)) el.style.strokeWidth = U.clamp(U.round(sw, 2), 0.5, 200) + 'px';
        var swNow = parseFloat(el.style.strokeWidth);
        display = String(isFinite(swNow) ? swNow : 3);
      } else if (key === 'strokeDasharray') {
        var dash = sanitizeDash(value);
        if (dash) el.style.strokeDasharray = dash;
        else delete el.style.strokeDasharray;
        display = dash;
      } else if (key === 'fontWeight') {
        if (['300', '400', '500', '600', '700', '800'].indexOf(String(value)) >= 0) el.style.fontWeight = String(value);
        display = String(el.style.fontWeight || '400');
      } else if (key === 'textAlign') {
        if (['left', 'center', 'right'].indexOf(String(value)) >= 0) el.style.textAlign = String(value);
        display = String(el.style.textAlign || 'left');
      } else if (key === 'color' || key === 'stroke') {
        if (isValidHex(value)) el.style[key] = String(value).toLowerCase();
        display = el.style[key] || '';
      } else {
        return null;
      }
    } else if (parts[0] === 'line') {
      if (key === 'arrow') obj.arrow = !!value;
      else return null;
    } else {
      return null;
    }

    HB.canvas.syncElement(el);
    HB.commit();
    return display;
  }

  function reId(el) {
    el.id = U.uid('el');
    if (el.children) el.children.forEach(reId);
  }
  function duplicateElement(el) {
    if (!el) return;
    var copy = U.deepClone(el);
    reId(copy);
    copy.name = el.name + ' 副本';
    copy.x += 24; copy.y += 24;
    HB.addElement(copy);
  }

  P.init = function () {
    document.querySelectorAll('.panel-tab').forEach(function (t) {
      t.addEventListener('click', function () { P.setTab(t.dataset.tab); });
    });
    HB.on('request-tab', P.setTab);
    HB.on('selection:change', function (id) {
      if (!id) HB.state.ui.layerMulti = [];
      if (HB.state.ui.activeTab === 'prop') P.renderProps();
      P.renderLayers();
    });
    HB.on('doc:change', function () {
      var pane = $('pane-prop');
      // 输入过程中不打断当前焦点
      if (HB.state.ui.activeTab === 'prop' && !pane.contains(document.activeElement)) P.renderProps();
      if (HB.state.ui.activeTab === 'layers') P.renderLayers();
      $('elCount').textContent = HB.state.doc.elements.length + ' 个元素';
      $('docSize').textContent = HB.state.doc.width + ' × ' + HB.state.doc.height;
    });

    $('propContent').addEventListener('change', function (e) {
      var t = e.target;
      if (t.dataset.colorFor) {
        var applied = applyField(t.dataset.colorFor, t.value);
        var label = t.parentNode.querySelector('[data-color-val]');
        if (label && applied != null) { label.textContent = applied; label.title = applied; }
        return;
      }
      if (t.id === 'docTransparent') {
        HB.state.doc.background = t.checked ? 'transparent' : '#ffffff';
        HB.commit();
        P.renderProps();
        return;
      }
      if (t.dataset.field) {
        var res = applyField(t.dataset.field, t.type === 'checkbox' ? t.checked : t.value);
        if (res != null && t.type !== 'checkbox') t.value = res;
      }
    });

    // 面板里仅保留少量操作按钮
    $('propContent').addEventListener('click', function (e) {
      var btn = e.target.closest('#clearBoardBtn, #uploadImageBtn, #clearImageBtn');
      if (!btn) return;
      if (btn.id === 'clearBoardBtn') { HB.clearElements(); U.toast('已清空画布元素'); }
      else if (btn.id === 'uploadImageBtn') { HB.requestImageUpload(); }
      else if (btn.id === 'clearImageBtn') {
        var cur = HB.getSelected();
        if (cur) { cur.src = ''; HB.commit(); }
      }
    });
    // 颜色选择器拖动时实时预览（只接受合法十六进制色值）
    $('propContent').addEventListener('input', function (e) {
      var t = e.target;
      if (!t.dataset.colorFor || !isValidHex(t.value)) return;
      var fieldName = t.dataset.colorFor;
      if (fieldName.indexOf('doc.') === 0) {
        HB.state.doc.background = String(t.value).toLowerCase();
        HB.canvas.renderAll();
        var cb = document.getElementById('docTransparent');
        if (cb) cb.checked = false;
      } else {
        var el = HB.getSelected();
        if (!el) return;
        el.style[fieldName.split('.')[1]] = String(t.value).toLowerCase();
        HB.canvas.syncElement(el);
      }
      var label = t.parentNode.querySelector('[data-color-val]');
      if (label) { label.textContent = String(t.value).toLowerCase(); label.title = label.textContent; }
    });

    $('layerList').addEventListener('click', function (e) {
      var btn = e.target.closest('[data-layer-op]');
      var item = e.target.closest('.layer-item');
      if (!item) return;
      var parentEl = HB.getElement(item.dataset.id);
      if (!parentEl) return;
      var childId = item.dataset.childId || null;
      var child = childId ? (parentEl.children || []).filter(function (c) { return c.id === childId; })[0] : null;
      if (childId && !child) return;
      if (btn) {
        var op = btn.dataset.layerOp;
        var target = child || parentEl;
        if (op === 'toggle') {
          HB.state.ui.collapsed = HB.state.ui.collapsed || {};
          HB.state.ui.collapsed[parentEl.id] = !HB.state.ui.collapsed[parentEl.id];
          P.renderLayers();
        } else if (op === 'visible') { target.hidden = !target.hidden; HB.commit(); }
        else if (op === 'lock') { target.locked = !target.locked; HB.commit(); }
        else if (op === 'duplicate') duplicateElement(parentEl);
        else if (op === 'ungroup') { HB.ungroupElement(parentEl.id); U.toast('已解散分组'); }
        else if (op === 'delete') {
          if (child) {
            parentEl.children = parentEl.children.filter(function (c) { return c.id !== child.id; });
            if (!parentEl.children.length) HB.removeElement(parentEl.id);
            else HB.commit();
          } else {
            HB.removeElement(parentEl.id);
          }
        }
        return;
      }
      if (child) { HB.select(parentEl.id); return; }
      var ui = HB.state.ui;
      ui.layerMulti = ui.layerMulti || [];
      if (e.ctrlKey || e.metaKey) {
        var idx = ui.layerMulti.indexOf(parentEl.id);
        if (idx >= 0) ui.layerMulti.splice(idx, 1);
        else ui.layerMulti.push(parentEl.id);
        HB.select(ui.layerMulti.length ? ui.layerMulti[ui.layerMulti.length - 1] : null);
        P.renderLayers();
      } else {
        ui.layerMulti = [];
        HB.select(parentEl.id);
        P.renderLayers();
      }
    });

    var groupBtn = $('groupBtn');
    if (groupBtn) groupBtn.addEventListener('click', function () {
      var ui = HB.state.ui;
      var ids = (ui.layerMulti || []).filter(function (id) { return HB.getElement(id); });
      if (ids.length < 2) { U.toast('按住 Ctrl 点击图层多选至少两个元素', true); return; }
      var g = HB.groupElements(ids);
      if (g) {
        ui.layerMulti = [];
        HB.select(g.id);
        U.toast('已编组 ' + ids.length + ' 个图层');
      }
    });
    var ungroupBtn = $('ungroupBtn');
    if (ungroupBtn) ungroupBtn.addEventListener('click', function () {
      var el = HB.getSelected();
      if (!el || el.type !== 'group') { U.toast('请先选中一个分组', true); return; }
      HB.ungroupElement(el.id);
      U.toast('已解散分组');
    });

  };
})(window.HB);
