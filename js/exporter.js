/* 导出：单文件 HTML 源码与 PNG 图片 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var E = HB.exporter = {};

  function stamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? '0' : '') + n; }
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function buildNodes() {
    return HB.state.doc.elements.map(function (el) { return HB.buildElementNode(el); });
  }

  /* 生成自包含的单文件 HTML（可直接双击打开，文件末尾内嵌文档 JSON 便于 AI 二次编辑） */
  E.buildHTML = function (opts) {
    opts = opts || {};
    var doc = HB.state.doc;
    var inner = buildNodes().map(function (n) { return n.outerHTML; }).join('\n    ');
    var json = JSON.stringify(doc).replace(/</g, '\\u003c');
    var title = U.escapeHtml(opts.title || 'HtmlBoard 作品');
    return [
      '<!DOCTYPE html>',
      '<html lang="zh-CN">',
      '<head>',
      '  <meta charset="UTF-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1.0">',
      '  <title>' + title + '</title>',
      '  <!-- 由 HtmlBoard 导出：画布 ' + doc.width + ' × ' + doc.height + '，共 ' + doc.elements.length + ' 个 DOM 元素 -->',
      '  <style>',
      '    html, body { margin: 0; background: #f1eee8; }',
      '    body { display: flex; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; box-sizing: border-box; }',
      '    .htmlboard { position: relative; flex: none; width: ' + doc.width + 'px; height: ' + doc.height + 'px; overflow: hidden;',
      '      background: ' + doc.background + '; box-shadow: 0 20px 60px rgba(0, 0, 0, 0.18); }',
      '  </style>',
      '</head>',
      '<body>',
      '  <div class="htmlboard" id="htmlboard">',
      '    ' + inner,
      '  </div>',
      '  <script type="application/json" id="htmlboard-doc">' + json + '</script>',
      '</body>',
      '</html>'
    ].join('\n');
  };

  E.exportHTML = function (filename) {
    var name = U.safeFilename(filename || ('htmlboard-' + stamp())) + '.html';
    U.downloadText(E.buildHTML(), name, 'text/html;charset=utf-8');
    U.toast('已导出 HTML：' + name);
    return name;
  };

  /* 把 DOM 画布包进 SVG foreignObject，作为图片光栅化的中间格式 */
  E.buildSVG = function (scale) {
    scale = scale || 1;
    var doc = HB.state.doc;
    var wrap = document.createElement('div');
    wrap.style.cssText = 'position:relative;width:' + doc.width + 'px;height:' + doc.height +
      'px;overflow:hidden;background:' + doc.background + ';margin:0;';
    buildNodes().forEach(function (n) { wrap.appendChild(n); });
    var xml = new XMLSerializer().serializeToString(wrap);
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(doc.width * scale) + '" height="' +
      Math.round(doc.height * scale) + '" viewBox="0 0 ' + doc.width + ' ' + doc.height + '">' +
      '<foreignObject x="0" y="0" width="' + doc.width + '" height="' + doc.height + '">' + xml + '</foreignObject></svg>';
  };

  function svgToCanvas(svgText, scale) {
    var doc = HB.state.doc;
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
      var img = new Image();
      img.onload = function () {
        var canvas = document.createElement('canvas');
        canvas.width = Math.round(doc.width * scale);
        canvas.height = Math.round(doc.height * scale);
        canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas);
      };
      img.onerror = function () {
        URL.revokeObjectURL(url);
        reject(new Error('SVG 图像加载失败'));
      };
      img.src = url;
    });
  }
  /* 备用通道：把 foreignObject SVG 光栅化（Chrome 会将结果标记为污染画布，仅用于调试预览） */
  E.svgToCanvas = svgToCanvas;

  /* 导出图片：支持 PNG / JPG / WebP 与倍率；使用自研 DOM→Canvas 光栅化（js/raster.js） */
  E.exportImage = function (filename, opts) {
    opts = opts || {};
    var format = opts.format || 'image/png';
    var ext = format === 'image/jpeg' ? 'jpg' : (format === 'image/webp' ? 'webp' : 'png');
    var scale = U.clamp(U.num(opts.scale, 2), 0.5, 4);
    var name = U.safeFilename(filename || ('htmlboard-' + stamp())) + '.' + ext;
    var external = HB.state.doc.elements.some(function (el) {
      return el.type === 'image' && el.src && !/^data:|^blob:/i.test(el.src);
    });
    if (external) U.toast('提示：含外部链接图片，导出图片中可能显示为空白，建议先上传为本地图片');
    return HB.raster.renderCanvas(scale).then(function (canvas) {
      if (format === 'image/jpeg') {
        // JPG 不支持透明：统一铺白底
        var flat = document.createElement('canvas');
        flat.width = canvas.width;
        flat.height = canvas.height;
        var fctx = flat.getContext('2d');
        fctx.fillStyle = '#ffffff';
        fctx.fillRect(0, 0, flat.width, flat.height);
        fctx.drawImage(canvas, 0, 0);
        canvas = flat;
      }
      return new Promise(function (resolve, reject) {
        try {
          canvas.toBlob(function (blob) {
            if (!blob) { reject(new Error('生成图片失败')); return; }
            U.downloadBlob(blob, name);
            U.toast('已导出 ' + ext.toUpperCase() + '：' + name + '（' + canvas.width + ' × ' + canvas.height + '）');
            resolve({ filename: name, width: canvas.width, height: canvas.height, blob: blob });
          }, format, 0.92);
        } catch (err) {
          reject(new Error('画布被浏览器安全策略限制：' + err.message));
        }
      });
    }).catch(function (err) {
      U.toast('导出图片失败：' + err.message + '（可改用「导出 HTML」后浏览器截图）', true);
      throw err;
    });
  };

  E.exportPNG = function (filename, scale) {
    return E.exportImage(filename, { format: 'image/png', scale: scale });
  };
})(window.HB);
