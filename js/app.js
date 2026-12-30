/* 应用装配：工具栏、弹窗、导入导出绑定与默认文档 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  function $(id) { return document.getElementById(id); }

  /* 弹窗 */
  function openModal(title, body, onOk, okText) {
    var modal = $('modal'), box = $('modalBox');
    box.innerHTML = '<div class="modal-head"><span>' + title + '</span><button class="modal-close" data-close="1">×</button></div>' +
      '<div class="modal-body">' + body + '</div>' +
      '<div class="modal-foot"><button class="btn" data-close="1">取消</button><button class="btn btn-primary" id="modalOkBtn">' + (okText || '确定') + '</button></div>';
    modal.hidden = false;
    U.syncDropdowns(box);
    function close() { modal.hidden = true; box.innerHTML = ''; }
    box.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', close); });
    $('modalOkBtn').addEventListener('click', function () { if (onOk(box) !== false) close(); });
    var first = box.querySelector('input, select, textarea');
    if (first) first.focus();
    return close;
  }

  function newDocDialog() {
    var doc = HB.state.doc;
    var body = '<div class="preset-row">' +
      [['1200 × 800', 1200, 800], ['1920 × 1080', 1920, 1080], ['1080 × 1080', 1080, 1080], ['750 × 1334', 750, 1334]]
        .map(function (p) { return '<button class="btn btn-sm" data-preset="' + p[1] + ',' + p[2] + '">' + p[0] + '</button>'; }).join('') +
      '</div>' +
      '<div class="prop-grid"><div class="prop-cell"><span>宽</span><input class="input input-mono" id="ndW" type="number" value="' + doc.width + '"></div>' +
      '<div class="prop-cell"><span>高</span><input class="input input-mono" id="ndH" type="number" value="' + doc.height + '"></div></div>' +
      '<div class="prop-row" style="margin-top:10px"><label>背景</label><input class="color-input" id="ndColor" type="color" value="' +
      (/^#[0-9a-fA-F]{6}$/.test(doc.background) ? doc.background : '#ffffff') + '"></div>' +
      '<label style="display:flex;align-items:center;gap:7px;margin-top:10px;color:var(--muted);font-size:11px"><input type="checkbox" id="ndKeep"> 保留当前画布上的元素</label>';
    var close = openModal('新建画布', body, function (box) {
      var w = Math.max(1, Math.round(U.num(box.querySelector('#ndW').value, 1200)));
      var h = Math.max(1, Math.round(U.num(box.querySelector('#ndH').value, 800)));
      var bg = box.querySelector('#ndColor').value;
      var keep = box.querySelector('#ndKeep').checked;
      HB.replaceDoc({ width: w, height: h, background: bg, elements: keep ? HB.state.doc.elements : [] });
      HB.zoom.fit();
      U.toast('画布已设为 ' + w + ' × ' + h);
    }, '创建');
    $('modalBox').addEventListener('click', function (e) {
      var p = e.target.closest('[data-preset]');
      if (!p) return;
      var v = p.dataset.preset.split(',');
      $('ndW').value = v[0];
      $('ndH').value = v[1];
    });
    return close;
  }

  /* 导出：选择图片或 HTML，以及图片格式与倍率 */
  function exportDialog() {
    var doc = HB.state.doc;
    var body = '<div class="prop-row"><label>类型</label>' +
      U.dropdownHTML('id="exType"', 'image', [['image', '图片'], ['html', '网页 HTML']]) + '</div>' +
      '<div class="prop-row" style="margin-top:10px"><label>格式</label>' +
      U.dropdownHTML('id="exFormat"', 'image/png', [['image/png', 'PNG（无损，支持透明）'], ['image/jpeg', 'JPG（体积小）'], ['image/webp', 'WebP（高压缩）']]) + '</div>' +
      '<div class="prop-row" style="margin-top:10px"><label>倍率</label>' +
      U.dropdownHTML('id="exScale"', '2', [1, 2, 3, 4].map(function (s) {
        return [String(s), s + 'x（' + Math.round(doc.width * s) + ' × ' + Math.round(doc.height * s) + '）'];
      })) + '</div>' +
      '<div class="prop-note">选择「网页 HTML」导出可独立打开的单文件网页；图片支持 PNG / JPG / WebP。</div>';
    openModal('导出', body, function (box) {
      if (box.querySelector('#exType').value === 'html') { HB.exporter.exportHTML(); return; }
      var format = box.querySelector('#exFormat').value;
      var scale = Number(box.querySelector('#exScale').value) || 2;
      HB.exporter.exportImage(null, { format: format, scale: scale }).catch(function () { /* 已提示 */ });
    }, '导出');
  }

  /* 在视口中心对应的文档坐标处添加元素，带轻微错位 */
  var offset = 0;
  function centerPos(w, h) {
    var ui = HB.state.ui;
    var vp = HB.canvas.viewport();
    var x = (vp.clientWidth / 2 - ui.panX) / ui.zoom - w / 2;
    var y = (vp.clientHeight / 2 - ui.panY) / ui.zoom - h / 2;
    offset += 1;
    return {
      x: Math.round(x + ((offset % 6) - 3) * 12),
      y: Math.round(y + ((offset % 6) - 3) * 12)
    };
  }

  var ADDERS = {
    text: function () {
      var p = centerPos(340, 64);
      return HB.addElement({
        type: 'text', name: '文字', x: p.x, y: p.y, w: 340, h: 64,
        text: '双击编辑文字',
        style: { fontSize: '28px', fontWeight: '600', color: '#1b1a18', lineHeight: '1.4' }
      });
    },
    rect: function () {
      var p = centerPos(220, 140);
      return HB.addElement({ type: 'rect', name: '矩形', x: p.x, y: p.y, w: 220, h: 140, fill: '#e8a44c', radius: 12 });
    },
    ellipse: function () {
      var p = centerPos(160, 160);
      return HB.addElement({ type: 'ellipse', name: '椭圆', x: p.x, y: p.y, w: 160, h: 160, fill: '#d96b52' });
    },
    line: function () {
      var p = centerPos(320, 60);
      return window.HtmlBoard.line(p.x, p.y, p.x + 320, p.y + 60, { color: '#1b1a18', width: 3, arrow: true, name: '箭头' });
    }
  };

  /* 图片上传：选中的是图片元素则替换，否则新增 */
  /* 导入 SVG：按 viewBox/宽高保持比例缩放到画布中央，作为一个 SVG 元素 */
  function importSvgText(text, filename) {
    var src = String(text || '').trim();
    if (!src) throw new Error('SVG 文件内容为空');
    var parsed = new DOMParser().parseFromString(src, 'image/svg+xml');
    var root = parsed.documentElement;
    if (!root || root.nodeName.toLowerCase() !== 'svg' || parsed.querySelector('parsererror')) {
      throw new Error('无效的 SVG 文件');
    }
    function dim(v) {
      if (!v || /%$/.test(String(v).trim())) return 0;
      var n = parseFloat(v);
      return isFinite(n) && n > 0 ? n : 0;
    }
    var vb = (root.getAttribute('viewBox') || '').trim().split(/[\s,]+/).map(Number);
    var nw = dim(root.getAttribute('width')) || (vb.length === 4 && vb[2] > 0 ? vb[2] : 0) || 300;
    var nh = dim(root.getAttribute('height')) || (vb.length === 4 && vb[3] > 0 ? vb[3] : 0) || 200;
    var doc = HB.state.doc;
    var scale = Math.min(doc.width * 0.6 / nw, doc.height * 0.6 / nh, 8);
    var w = Math.round(nw * scale), h = Math.round(nh * scale);
    HB.addElement({
      type: 'svg', name: filename.replace(/\.[^.]+$/, '') || 'SVG',
      x: Math.round((doc.width - w) / 2), y: Math.round((doc.height - h) / 2),
      w: w, h: h, svg: src
    });
    HB.panels.setTab('prop');
    U.toast('已导入 SVG：' + filename);
  }

  /* 导入 HTML：优先识别 HtmlBoard 导出的 HTML（内嵌文档 JSON），
     否则把 HTML 内容清理后作为一个「HTML 元素」放到画布中央 */
  function importHtmlText(text, filename) {
    var dom = new DOMParser().parseFromString(text, 'text/html');
    var docTag = dom.getElementById('htmlboard-doc');
    if (docTag && docTag.textContent) {
      var data = JSON.parse(docTag.textContent);
      window.HtmlBoard.loadJSON(data);
      U.toast('已还原画板 HTML：' + filename);
      return;
    }
    var raw = dom.body ? dom.body.innerHTML.trim() : '';
    var content = U.sanitizeHTML(raw);
    if (!content.trim()) throw new Error('HTML 文件内容为空');
    var doc = HB.state.doc;
    var maxW = Math.max(200, doc.width - 80);
    var w = Math.min(800, maxW);
    var probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:-99999px;top:0;visibility:hidden;pointer-events:none;width:' + w + 'px;';
    probe.innerHTML = content;
    document.body.appendChild(probe);
    var h = Math.max(80, Math.min(doc.height - 80, probe.scrollHeight || 200));
    document.body.removeChild(probe);
    HB.addElement({
      type: 'html',
      name: filename.replace(/\.[^.]+$/, '') || 'HTML',
      x: Math.round((doc.width - w) / 2),
      y: Math.round((doc.height - h) / 2),
      w: w, h: h,
      html: content
    });
    HB.panels.setTab('prop');
    U.toast('已导入 HTML 为画布元素：' + filename);
  }

  HB.importHtmlText = importHtmlText;
  HB.importSvgText = importSvgText;

  var pendingImageId = null;
  HB.requestImageUpload = function () {
    var el = HB.getSelected();
    pendingImageId = el && el.type === 'image' ? el.id : null;
    $('imageFileInput').click();
  };

  function bindUI() {
    document.querySelectorAll('[data-add]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var kind = btn.dataset.add;
        if (kind === 'image') { HB.requestImageUpload(); return; }
        if (ADDERS[kind]) {
          var el = ADDERS[kind]();
          HB.panels.setTab('prop');
          return el;
        }
      });
    });

    $('newDocBtn').addEventListener('click', newDocDialog);
    $('importBtn').addEventListener('click', function () { $('importFileInput').click(); });
    $('exportBtn').addEventListener('click', exportDialog);
    $('undoBtn').addEventListener('click', function () { HB.undo(); });
    $('redoBtn').addEventListener('click', function () { HB.redo(); });
    $('panelCloseBtn').addEventListener('click', function () { HB.panels.hide(); });
    $('modal').addEventListener('click', function (e) {
      if (e.target.id === 'modal') { $('modal').hidden = true; $('modalBox').innerHTML = ''; }
    });

    function svgDataUrlSize(url) {
      try {
        var idx = String(url).indexOf(',');
        var head = url.slice(0, idx), body = url.slice(idx + 1);
        var text = /;base64/i.test(head) ? decodeURIComponent(escape(atob(body))) : decodeURIComponent(body);
        var m = /viewBox\s*=\s*["']\s*[-\d.]+[\s,]+[-\d.]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);
        if (m && parseFloat(m[1]) > 0 && parseFloat(m[2]) > 0) return { w: parseFloat(m[1]), h: parseFloat(m[2]) };
        var wm = /<svg[^>]*\bwidth\s*=\s*["']\s*([\d.]+)\s*(?:px)?\s*["']/i.exec(text);
        var hm = /<svg[^>]*\bheight\s*=\s*["']\s*([\d.]+)\s*(?:px)?\s*["']/i.exec(text);
        if (wm && hm && parseFloat(wm[1]) > 0 && parseFloat(hm[1]) > 0) return { w: parseFloat(wm[1]), h: parseFloat(hm[1]) };
      } catch (err) { /* 解析失败回退到浏览器固有尺寸 */ }
      return null;
    }

    $('imageFileInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var isSvgFile = /\.svg$/i.test(file.name || '') || file.type === 'image/svg+xml';
      if (!isSvgFile && !/^image\//i.test(file.type)) {
        U.toast('请选择图片文件', true);
        pendingImageId = null;
        e.target.value = '';
        return;
      }
      if (file.size > 15 * 1024 * 1024) {
        U.toast('图片过大（最大 15MB）', true);
        pendingImageId = null;
        e.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () {
        U.toast('读取图片失败', true);
        pendingImageId = null;
        e.target.value = '';
      };
      reader.onload = function () {
        var dataUrl = reader.result;
        var target = pendingImageId ? HB.getElement(pendingImageId) : null;
        var probe = new Image();
        probe.onload = function () {
          var nw = probe.naturalWidth || 0, nh = probe.naturalHeight || 0;
          if (isSvgFile) {
            // SVG 没有宽高时浏览器会回退成 300x150，优先按 viewBox / width / height 计算真实比例
            var dims = svgDataUrlSize(dataUrl);
            if (dims) { nw = dims.w; nh = dims.h; }
          }
          if (!nw || !nh) { U.toast('无法识别的图片文件', true); return; }
          if (target) {
            target.src = dataUrl;
            HB.commit();
          } else {
            var w = isSvgFile ? Math.min(Math.max(nw, 240), 480) : Math.min(nw, 480);
            var h = Math.max(1, Math.round(nh * w / nw));
            var p = centerPos(w, h);
            var name = String(file.name || '图片').replace(/\.[^.]+$/, '').replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 40) || '图片';
            HB.addElement({
              type: 'image', name: name,
              x: p.x, y: p.y, w: w, h: h, src: dataUrl, fit: 'cover'
            });
          }
        };
        probe.onerror = function () { U.toast('无法识别的图片文件', true); };
        probe.src = dataUrl;
        pendingImageId = null;
        e.target.value = '';
      };
      reader.readAsDataURL(file);
    });

    $('importFileInput').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (/\.svg$/i.test(file.name || '') || file.type === 'image/svg+xml') {
        U.toast('导入仅支持 HTML，SVG 请用「添加图片」', true);
        e.target.value = '';
        return;
      }
      var reader = new FileReader();
      reader.onload = function () {
        try {
          importHtmlText(String(reader.result || ''), file.name);
        } catch (err) {
          U.toast('导入失败：' + err.message, true);
        }
        e.target.value = '';
      };
      reader.readAsText(file);
    });

    HB.on('history:change', function () {
      $('undoBtn').disabled = !HB.state.history.past.length;
      $('redoBtn').disabled = !HB.state.history.future.length;
    });
  }

  function init() {
    U.initDropdowns();
    HB.canvas.init();
    HB.zoom.init();
    HB.rulers.init();
    HB.panels.init();
    HB.shortcuts.init();
    bindUI();

    HB.replaceDoc({ width: 1200, height: 800, background: '#ffffff', elements: [] }, { commit: false });
    HB.resetHistory();
    HB.panels.renderProps();
    HB.panels.renderLayers();
    HB.zoom.fit();
    window.HtmlBoard.ready = true;

    // 通过 ?doc=路径 打开指定 JSON 文档（例如 ?doc=examples/hui_tailang.json）
    var docUrl = new URLSearchParams(location.search).get('doc');
    if (docUrl) {
      fetch(docUrl).then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      }).then(function (data) {
        HB.replaceDoc(data, { commit: false });
        HB.resetHistory();
        HB.panels.renderProps();
        HB.panels.renderLayers();
        HB.zoom.fit();
      }).catch(function () {
        HB.utils.toast('加载文档失败：' + docUrl, true);
      });
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})(window.HB);
