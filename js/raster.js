/* DOM → Canvas 光栅化：按浏览器真实布局逐节点绘制，用于导出 PNG
   （Chrome 不允许把含 foreignObject 的 SVG 图像写入 canvas，因此不使用 foreignObject 方案） */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var R = HB.raster = {};
  var SVG_NS = 'http://www.w3.org/2000/svg';

  /* 按顶层逗号切分，忽略括号内逗号 */
  function splitTopLevel(str) {
    var out = [], depth = 0, cur = '';
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (ch === '(') depth++;
      else if (ch === ')') depth--;
      if (ch === ',' && depth === 0) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function px(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }

  function radius(cs, name, w, h) {
    var v = cs[name] || '0px';
    var first = v.split(' ')[0];
    if (first.indexOf('%') >= 0) return px(parseFloat(first)) / 100 * Math.min(w, h);
    return px(first);
  }

  function path(ctx, x, y, w, h, radii) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, radii);
    } else {
      ctx.rect(x, y, w, h);
    }
  }

  /* 解析 background-image 中的线性 / 径向渐变 */
  function makeGradient(ctx, bgImage, x, y, w, h) {
    var m = /^(linear|radial)-gradient\(([\s\S]*)\)$/.exec(bgImage);
    if (!m) return null;
    var type = m[1];
    var parts = splitTopLevel(m[2]);
    if (!parts.length) return null;
    var angle = 180; // 默认 to bottom
    var first = parts[0];
    if (/deg$/.test(first)) { angle = parseFloat(first); parts.shift(); }
    else if (/^to\s/i.test(first)) {
      var dir = first.replace(/^to\s+/i, '').trim().toLowerCase();
      var map = { top: 0, right: 90, bottom: 180, left: 270, 'top right': 45, 'right top': 45, 'bottom right': 135, 'right bottom': 135, 'bottom left': 225, 'left bottom': 225, 'top left': 315, 'left top': 315 };
      angle = map[dir] != null ? map[dir] : 180;
      parts.shift();
    }
    var stops = parts.map(function (p) {
      var sm = /^(.*?)(?:\s+(-?\d*\.?\d+%?))?$/.exec(p.trim());
      var color = sm ? sm[1].trim() : p.trim();
      var stop = sm && sm[2] ? parseFloat(sm[2]) / (sm[2].indexOf('%') >= 0 ? 100 : 1) : null;
      return { color: color, stop: stop };
    });
    if (stops.length < 2) return null;
    stops.forEach(function (s, i) {
      if (s.stop == null) s.stop = i / (stops.length - 1);
    });
    var grad;
    if (type === 'linear') {
      var rad = angle * Math.PI / 180;
      var dx = Math.sin(rad), dy = -Math.cos(rad);
      var len = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad));
      var cx = x + w / 2, cy = y + h / 2;
      grad = ctx.createLinearGradient(cx - dx * len / 2, cy - dy * len / 2, cx + dx * len / 2, cy + dy * len / 2);
    } else {
      grad = ctx.createRadialGradient(x + w / 2, y + h / 2, 0, x + w / 2, y + h / 2, Math.max(w, h) / 2);
    }
    stops.forEach(function (s) {
      try { grad.addColorStop(U.clamp(s.stop, 0, 1), s.color); } catch (e) { /* 忽略非法色值 */ }
    });
    return grad;
  }

  function parseShadow(shadow) {
    if (!shadow || shadow === 'none') return null;
    var first = splitTopLevel(shadow)[0];
    var inset = /inset/.test(first);
    var nums = first.match(/-?\d*\.?\d+px/g) || [];
    var color = 'rgba(0,0,0,0.2)';
    var cm = first.match(/rgba?\([^)]*\)|#[0-9a-fA-F]{3,8}/);
    if (cm) color = cm[0];
    if (nums.length < 2) return null;
    return {
      inset: inset,
      x: px(nums[0]), y: px(nums[1]),
      blur: nums[2] ? px(nums[2]) : 0,
      spread: nums[3] ? px(nums[3]) : 0,
      color: color
    };
  }

  function drawBox(ctx, cs, x, y, w, h) {
    if (w <= 0 || h <= 0) return;
    var radii = [radius(cs, 'borderTopLeftRadius', w, h), radius(cs, 'borderTopRightRadius', w, h),
                 radius(cs, 'borderBottomRightRadius', w, h), radius(cs, 'borderBottomLeftRadius', w, h)];
    var bg = cs.backgroundColor;
    var hasBg = bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent';
    var bgImage = cs.backgroundImage && cs.backgroundImage !== 'none' ? cs.backgroundImage : '';
    var shadow = parseShadow(cs.boxShadow);

    if (hasBg || bgImage) {
      path(ctx, x, y, w, h, radii);
      if (shadow && !shadow.inset) {
        ctx.shadowColor = shadow.color;
        ctx.shadowBlur = shadow.blur;
        ctx.shadowOffsetX = shadow.x;
        ctx.shadowOffsetY = shadow.y;
      }
      ctx.fillStyle = bgImage ? (makeGradient(ctx, bgImage, x, y, w, h) || bg) : bg;
      ctx.fill();
      ctx.shadowColor = 'transparent';
      ctx.shadowBlur = 0;
      ctx.shadowOffsetX = 0;
      ctx.shadowOffsetY = 0;
    }

    // 边框
    var sides = [
      { w: px(cs.borderTopWidth), s: cs.borderTopStyle, c: cs.borderTopColor, x: x, y: y, ww: w, hh: 0 },
      { w: px(cs.borderRightWidth), s: cs.borderRightStyle, c: cs.borderRightColor, x: x + w, y: y, ww: 0, hh: h },
      { w: px(cs.borderBottomWidth), s: cs.borderBottomStyle, c: cs.borderBottomColor, x: x, y: y + h, ww: w, hh: 0 },
      { w: px(cs.borderLeftWidth), s: cs.borderLeftStyle, c: cs.borderLeftColor, x: x, y: y, ww: 0, hh: h }
    ];
    var same = sides.every(function (b) { return b.w === sides[0].w && b.c === sides[0].c && b.s === sides[0].s; });
    var visible = sides.filter(function (b) { return b.w > 0 && b.s !== 'none' && b.c !== 'rgba(0, 0, 0, 0)'; });
    if (!visible.length) return;
    if (same && sides[0].s !== 'none') {
      var bw = sides[0].w;
      path(ctx, x + bw / 2, y + bw / 2, Math.max(0, w - bw), Math.max(0, h - bw), radii.map(function (r) { return Math.max(0, r - bw / 2); }));
      ctx.lineWidth = bw;
      ctx.strokeStyle = sides[0].c;
      if (sides[0].s === 'dashed') ctx.setLineDash([bw * 3, bw * 2]);
      else if (sides[0].s === 'dotted') ctx.setLineDash([bw, bw]);
      ctx.stroke();
      ctx.setLineDash([]);
    } else {
      visible.forEach(function (b) {
        ctx.fillStyle = b.c;
        if (b.ww) ctx.fillRect(b.x, b.y - b.w / 2, b.ww, b.w);
        else ctx.fillRect(b.x - b.w / 2, b.y, b.w, b.hh);
      });
    }
  }

  /* 逐字符绘制文本：位置来自浏览器真实排版，天然支持换行、字距与对齐 */
  function drawText(ctx, textNode, ox, oy) {
    var text = textNode.nodeValue;
    if (!text || !text.trim()) return;
    var parent = textNode.parentElement;
    if (!parent) return;
    var cs = getComputedStyle(parent);
    ctx.font = cs.fontStyle + ' ' + cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
    ctx.fillStyle = cs.color;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    var range = document.createRange();
    var metrics = null;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (ch === '\n' || ch === '\r' || ch === '\t') continue;
      if (ch === ' ') continue;
      range.setStart(textNode, i);
      range.setEnd(textNode, i + 1);
      var rects = range.getClientRects();
      if (!rects.length) continue;
      var r = rects[0];
      if (r.width <= 0 || r.height <= 0) continue;
      if (!metrics) metrics = ctx.measureText('Hg中');
      var asc = metrics.actualBoundingBoxAscent || r.height * 0.8;
      var desc = metrics.actualBoundingBoxDescent || r.height * 0.2;
      ctx.fillText(ch, r.left - ox, r.top - oy + (r.height - (asc + desc)) / 2 + asc);
    }
  }

  function drawImageFit(ctx, img, x, y, w, h, fit) {
    var iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
    if (!iw || !ih || w <= 0 || h <= 0) return;
    if (fit === 'fill' || !fit) { ctx.drawImage(img, x, y, w, h); return; }
    var scale = fit === 'contain' ? Math.min(w / iw, h / ih) : Math.max(w / iw, h / ih);
    var dw = iw * scale, dh = ih * scale;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    ctx.restore();
  }

  function svgImage(svgNode) {
    return new Promise(function (resolve) {
      var xml = new XMLSerializer().serializeToString(svgNode);
      var img = new Image();
      img.onload = function () { resolve(img); };
      img.onerror = function () { resolve(null); };
      img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
    });
  }

  function imageReady(img) {
    if (img.complete && img.naturalWidth) return Promise.resolve(img);
    return new Promise(function (resolve) {
      img.addEventListener('load', function () { resolve(img); });
      img.addEventListener('error', function () { resolve(null); });
    });
  }

  /* 解析计算样式里的 transform 矩阵（支持 matrix / matrix3d） */
  function parseMatrix(str) {
    if (!str || str === 'none') return null;
    var m = /matrix\(([^)]+)\)/.exec(str);
    if (m) {
      var v = m[1].split(',').map(parseFloat);
      if (v.length >= 6) return { a: v[0], b: v[1], c: v[2], d: v[3], e: v[4], f: v[5] };
    }
    var m3 = /matrix3d\(([^)]+)\)/.exec(str);
    if (m3) {
      var p = m3[1].split(',').map(parseFloat);
      if (p.length >= 16) return { a: p[0], b: p[1], c: p[4], d: p[5], e: p[12], f: p[13] };
    }
    return null;
  }

  function cssLen(tok, base) {
    tok = String(tok || '').trim();
    if (!tok) return null;
    if (/%$/.test(tok)) return parseFloat(tok) / 100 * base;
    var n = parseFloat(tok);
    return isFinite(n) ? n : null;
  }
  function cssPos(tok, base) {
    tok = String(tok || '').trim().toLowerCase();
    if (tok === 'center') return base / 2;
    if (tok === 'left' || tok === 'top') return 0;
    if (tok === 'right' || tok === 'bottom') return base;
    return cssLen(tok, base);
  }
  function splitAt(body) {
    var idx = body.toLowerCase().indexOf(' at ');
    if (idx < 0) return { main: body.trim(), pos: '50% 50%' };
    return { main: body.slice(0, idx).trim(), pos: body.slice(idx + 4).trim() };
  }
  function parsePosition(pos, w, h) {
    var t = String(pos || '').trim().split(/\s+/);
    if (t.length === 1) t.push('50%');
    return { x: cssPos(t[0], w), y: cssPos(t[1], h) };
  }
  function circleRadius(tok, w, h) {
    tok = String(tok || '').trim();
    if (!tok || tok === 'closest-side') return Math.min(w, h) / 2;
    if (tok === 'farthest-side') return Math.max(w, h) / 2;
    if (/%$/.test(tok)) return parseFloat(tok) / 100 * Math.sqrt(w * w + h * h) / Math.SQRT2;
    var n = parseFloat(tok);
    return isFinite(n) ? n : 0;
  }
  function ellipseRadius(tok, base, w, h) {
    tok = String(tok || '').trim();
    if (!tok || tok === 'closest-side') return base === 'w' ? w / 2 : h / 2;
    if (tok === 'farthest-side') return base === 'w' ? w : h;
    return cssLen(tok, base === 'w' ? w : h) || 0;
  }

  /* 把 CSS clip-path 基础形状应用到 canvas 裁剪区 */
  function applyClip(ctx, clipStr, x, y, w, h) {
    if (!clipStr || clipStr === 'none') return false;
    var m = /^(inset|circle|ellipse|polygon)\(([\s\S]*)\)$/.exec(String(clipStr).trim());
    if (!m) return false;
    var type = m[1], body = m[2];
    if (type === 'circle') {
      var cp = splitAt(body);
      var r = circleRadius(cp.main, w, h);
      var cpos = parsePosition(cp.pos, w, h);
      ctx.beginPath();
      ctx.arc(x + cpos.x, y + cpos.y, Math.max(0, r), 0, Math.PI * 2);
      ctx.clip();
      return true;
    }
    if (type === 'ellipse') {
      var ep = splitAt(body);
      var rt = ep.main.split(/\s+/);
      var rx = ellipseRadius(rt[0], 'w', w, h);
      var ry = ellipseRadius(rt[1] || rt[0], 'h', w, h);
      var epos = parsePosition(ep.pos, w, h);
      ctx.beginPath();
      ctx.ellipse(x + epos.x, y + epos.y, Math.max(0, rx), Math.max(0, ry), 0, 0, Math.PI * 2);
      ctx.clip();
      return true;
    }
    if (type === 'inset') {
      var roundIdx = body.search(/\sround\s/i);
      var roundPart = '';
      var insetPart = body;
      if (roundIdx >= 0) {
        roundPart = body.slice(roundIdx).replace(/^\s*round\s*/i, '').trim();
        insetPart = body.slice(0, roundIdx).trim();
      }
      var it = insetPart.split(/\s+/);
      var top = cssLen(it[0], h) || 0, right, bottom, left;
      if (it.length === 1) { right = bottom = left = top; }
      else if (it.length === 2) { right = left = cssLen(it[1], w) || 0; bottom = top; }
      else if (it.length === 3) { right = left = cssLen(it[1], w) || 0; bottom = cssLen(it[2], h) || 0; }
      else { right = cssLen(it[1], w) || 0; bottom = cssLen(it[2], h) || 0; left = cssLen(it[3], w) || 0; }
      var ix = x + left, iy = y + top, iw = Math.max(0, w - left - right), ih = Math.max(0, h - top - bottom);
      var rad = roundPart ? (cssLen(roundPart.split(/\s+/)[0], Math.min(w, h)) || 0) : 0;
      ctx.beginPath();
      if (ctx.roundRect) ctx.roundRect(ix, iy, iw, ih, rad);
      else ctx.rect(ix, iy, iw, ih);
      ctx.clip();
      return true;
    }
    if (type === 'polygon') {
      var pts = body.trim().split(',');
      if (pts.length && /^(evenodd|nonzero)$/i.test(pts[0].trim())) pts.shift();
      if (pts.length < 3) return false;
      ctx.beginPath();
      pts.forEach(function (pt, i) {
        var xy = pt.trim().split(/\s+/);
        var px = cssLen(xy[0], w) || 0;
        var py = cssLen(xy[1], h) || 0;
        if (i === 0) ctx.moveTo(x + px, y + py);
        else ctx.lineTo(x + px, y + py);
      });
      ctx.closePath();
      ctx.clip();
      return true;
    }
    return false;
  }

  /* 构建离屏画布宿主：与预览一致的 DOM 结构，供高保真导出使用 */
  function buildBoardHost(doc) {
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + doc.width + 'px;height:' + doc.height +
      'px;overflow:hidden;pointer-events:none;z-index:-1;';
    var board = document.createElement('div');
    board.style.cssText = 'position:relative;width:' + doc.width + 'px;height:' + doc.height +
      'px;overflow:hidden;margin:0;';
    var bg = String(doc.background == null ? '' : doc.background).trim();
    var transparent = !bg || /^transparent$/i.test(bg) || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(bg);
    board.style.background = transparent ? 'transparent' : doc.background;
    doc.elements.forEach(function (el) {
      if (el.hidden) return;
      board.appendChild(HB.buildElementNode(el));
    });
    host.appendChild(board);
    document.body.appendChild(host);
    return { host: host, board: board };
  }

  /* 使用本地 SnapDOM 做高保真导出：支持锥形渐变、伪元素、文字阴影、遮罩等现代 CSS */
  function renderWithSnapdom(scale) {
    var doc = HB.state.doc;
    var built = buildBoardHost(doc);
    return new Promise(function (resolve) { setTimeout(resolve, 30); }).then(function () {
      return window.snapdom(built.board, { scale: scale, dpr: 1 });
    }).then(function (res) {
      return res.toCanvas();
    }).then(function (canvas) {
      if (built.host.parentNode) built.host.parentNode.removeChild(built.host);
      var tw = Math.round(doc.width * scale), th = Math.round(doc.height * scale);
      if (canvas.width !== tw || canvas.height !== th) {
        var fixed = document.createElement('canvas');
        fixed.width = tw;
        fixed.height = th;
        fixed.getContext('2d').drawImage(canvas, 0, 0, tw, th);
        canvas = fixed;
      }
      return canvas;
    }, function (err) {
      if (built.host.parentNode) built.host.parentNode.removeChild(built.host);
      throw err;
    });
  }

  /* 渲染整块画布为 Canvas，返回 Promise<canvas>；优先 SnapDOM，失败时回退自研光栅器 */
  R.renderCanvas = function (scale) {
    scale = U.clamp(U.num(scale, 2), 0.5, 4);
    var prep = HB.jsRuntime && HB.jsRuntime.ensureAll ? HB.jsRuntime.ensureAll(scale) : Promise.resolve();
    return prep.then(function () {
      if (typeof window.snapdom === 'function') {
        return renderWithSnapdom(scale).catch(function () { return renderCanvasNow(scale); });
      }
      return renderCanvasNow(scale);
    });
  };

  R.renderCanvasFallback = function (scale) {
    scale = U.clamp(U.num(scale, 2), 0.5, 4);
    return renderCanvasNow(scale);
  };

  function renderCanvasNow(scale) {
    var doc = HB.state.doc;
    var host = document.createElement('div');
    host.style.cssText = 'position:fixed;left:-10000px;top:0;width:' + doc.width + 'px;height:' + doc.height +
      'px;overflow:hidden;pointer-events:none;z-index:-1;';
    var board = document.createElement('div');
    board.style.cssText = 'position:relative;width:' + doc.width + 'px;height:' + doc.height +
      'px;overflow:hidden;background:' + doc.background + ';margin:0;';
    doc.elements.forEach(function (el) {
      if (el.hidden) return;
      board.appendChild(HB.buildElementNode(el));
    });
    host.appendChild(board);
    document.body.appendChild(host);

    // 记录每个顶层元素的计算后 transform（含 CSS transform + 旋转/翻转），
    // 然后清空 transform 以免影响布局盒测量；绘制时用 canvas 矩阵还原
    var transforms = new Map();
    Array.prototype.forEach.call(board.children, function (node) {
      var m = parseMatrix(getComputedStyle(node).transform);
      if (m) {
        transforms.set(node, m);
        node.style.transform = 'none';
      }
    });

    // 先等待图片与内联 SVG 加载完成，再同步绘制，保证变换上下文正确
    var assets = new Map();
    var waits = [];
    Array.prototype.forEach.call(board.querySelectorAll('img'), function (img) {
      waits.push(imageReady(img).then(function (r) { if (r) assets.set(img, r); }));
    });
    Array.prototype.forEach.call(board.querySelectorAll('svg'), function (svg) {
      waits.push(svgImage(svg).then(function (r) { if (r) assets.set(svg, r); }));
    });

    return Promise.all(waits).then(function () {
      var origin = board.getBoundingClientRect();
      var ox = origin.left, oy = origin.top;
      var canvas = document.createElement('canvas');
      canvas.width = Math.round(doc.width * scale);
      canvas.height = Math.round(doc.height * scale);
      var ctx = canvas.getContext('2d');
      ctx.scale(scale, scale);
      var bgStr = String(doc.background == null ? '' : doc.background).trim();
      var bgTransparent = !bgStr || /^transparent$/i.test(bgStr) || /^rgba\([^)]*,\s*0(?:\.0+)?\s*\)$/i.test(bgStr);
      if (!bgTransparent) {
        var bgGrad = makeGradient(ctx, bgStr, 0, 0, doc.width, doc.height);
        ctx.fillStyle = bgGrad || bgStr;
        ctx.fillRect(0, 0, doc.width, doc.height);
      }

      function drawNode(node, alpha) {
        var cs = getComputedStyle(node);
        if (cs.display === 'none' || cs.visibility === 'hidden') return;
        var a = alpha * parseFloat(cs.opacity || '1');
        if (a <= 0) return;
        var r = node.getBoundingClientRect();
        var x = r.left - ox, y = r.top - oy, w = r.width, h = r.height;
        var mat = transforms.get(node);
        ctx.save();
        if (mat) {
          ctx.translate(x + w / 2, y + h / 2);
          ctx.transform(mat.a, mat.b, mat.c, mat.d, mat.e, mat.f);
          ctx.translate(-(x + w / 2), -(y + h / 2));
        }
        if (cs.filter && cs.filter !== 'none') ctx.filter = cs.filter;
        if (cs.mixBlendMode && cs.mixBlendMode !== 'normal') ctx.globalCompositeOperation = cs.mixBlendMode;
        applyClip(ctx, cs.clipPath, x, y, w, h);
        ctx.globalAlpha = a;
        drawBox(ctx, cs, x, y, w, h);

        var asset = assets.get(node);
        if (asset) {
          if (node.tagName.toLowerCase() === 'img') drawImageFit(ctx, asset, x, y, w, h, cs.objectFit || 'fill');
          else ctx.drawImage(asset, x, y, w, h);
        } else if (node.namespaceURI !== SVG_NS) {
          Array.prototype.forEach.call(node.childNodes, function (child) {
            if (child.nodeType === 3) drawText(ctx, child, ox, oy);
            else if (child.nodeType === 1) drawNode(child, a);
          });
        }
        ctx.restore();
      }

      Array.prototype.forEach.call(board.childNodes, function (child) {
        if (child.nodeType === 1) drawNode(child, 1);
      });
      document.body.removeChild(host);
      return canvas;
    }, function (err) {
      document.body.removeChild(host);
      throw err;
    });
  }
})(window.HB);
