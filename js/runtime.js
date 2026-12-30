/* JS 绘图元素运行时：独立 Web Worker 沙箱执行，错误/超时隔离，不接触主页面 DOM 与全局 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var R = HB.jsRuntime = {};
  var DEFAULT_RATIO = 2;
  var TIMEOUT = 2500;
  var states = {};
  var workerUrl = null;
  var seq = 0;

  var WORKER_SRC = [
    'self.onmessage = function (e) {',
    '  var d = e.data;',
    '  try {',
    '    if (typeof OffscreenCanvas === "undefined") throw new Error("当前浏览器不支持 OffscreenCanvas");',
    '    var w = Math.max(1, Math.round(d.width * d.ratio));',
    '    var h = Math.max(1, Math.round(d.height * d.ratio));',
    '    var canvas = new OffscreenCanvas(w, h);',
    '    var ctx = canvas.getContext("2d");',
    '    ctx.scale(d.ratio, d.ratio);',
    '    ctx.width = d.width; ctx.height = d.height; ctx.ratio = d.ratio; ctx.params = d.params || {};',
    '    var fn = new Function("ctx", "\'use strict\';\\n" + d.code);',
    '    var done = function () {',
    '      canvas.convertToBlob({ type: "image/png" }).then(function (blob) {',
    '        self.postMessage({ id: d.id, ok: true, blob: blob });',
    '      }, function (err) { self.postMessage({ id: d.id, ok: false, error: String(err && err.message || err) }); });',
    '    };',
    '    var ret = fn(ctx);',
    '    if (ret && typeof ret.then === "function") ret.then(done, function (err) { self.postMessage({ id: d.id, ok: false, error: String(err && err.message || err) }); });',
    '    else done();',
    '  } catch (err) { self.postMessage({ id: d.id, ok: false, error: String(err && err.message || err) }); }',
    '};'
  ].join('\n');

  function isJsEl(el) { return !!el && el.type === 'js'; }
  function keyOf(el) {
    return String(el.js || '') + '\u0001' + el.w + 'x' + el.h + '\u0001' + JSON.stringify(el.params || {});
  }
  R.collect = function (doc) {
    var out = [];
    (function walk(list) {
      (list || []).forEach(function (el) {
        if (el.type === 'js') out.push(el);
        if (el.type === 'group' && el.children) walk(el.children);
      });
    })((doc || HB.state.doc).elements);
    return out;
  };

  function stop(st) {
    if (!st) return;
    if (st.worker) { try { st.worker.terminate(); } catch (e) { /* 忽略 */ } st.worker = null; }
    if (st.timer) { clearTimeout(st.timer); st.timer = null; }
  }

  /* 填充 DOM 节点：有缓存显示图片，失败显示错误，渲染中显示占位 */
  R.fillNode = function (node, el) {
    var st = states[el.id];
    var fresh = st && st.key === keyOf(el);
    node.innerHTML = '';
    if (!node.style.overflow) node.style.overflow = 'hidden';
    if (fresh && st.dataURL) {
      var img = document.createElement('img');
      img.src = st.dataURL;
      img.alt = el.name || '';
      img.draggable = false;
      img.style.cssText = 'display:block;width:100%;height:100%;object-fit:fill;pointer-events:none;';
      node.appendChild(img);
    } else if (fresh && st.error) {
      var err = document.createElement('div');
      err.style.cssText = 'display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:8px;box-sizing:border-box;' +
        'color:#b45309;font:11px/1.5 monospace;text-align:center;background:rgba(180,83,9,.08);border:1px dashed rgba(180,83,9,.4);overflow:hidden;';
      err.textContent = 'JS 渲染失败：' + st.error;
      node.appendChild(err);
    } else {
      var ph = document.createElement('div');
      ph.style.cssText = 'width:100%;height:100%;background:rgba(180,83,9,.06);';
      node.appendChild(ph);
    }
  };

  function refresh(id) {
    var el = null;
    R.collect(HB.state.doc).forEach(function (e) { if (e.id === id) el = e; });
    if (!el) return;
    var nodes = document.querySelectorAll('#board .el[data-el-id="' + id + '"]');
    Array.prototype.forEach.call(nodes, function (node) { R.fillNode(node, el); });
  }

  function renderInMainThread(el, ratio, finish) {
    try {
      var cw = Math.max(1, Math.round(el.w * ratio));
      var ch = Math.max(1, Math.round(el.h * ratio));
      var canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(cw, ch) : document.createElement('canvas');
      canvas.width = cw;
      canvas.height = ch;
      var ctx = canvas.getContext('2d');
      ctx.scale(ratio, ratio);
      ctx.width = el.w; ctx.height = el.h; ctx.ratio = ratio; ctx.params = U.deepClone(el.params || {});
      var ret = new Function('ctx', '"use strict";\n' + String(el.js || ''))(ctx);
      var finishCanvas = function () {
        if (typeof canvas.convertToBlob === 'function') {
          canvas.convertToBlob({ type: 'image/png' }).then(function (blob) { finish(null, blob); }, function (err) { finish(err); });
        } else if (typeof canvas.toBlob === 'function') {
          canvas.toBlob(function (blob) { if (blob) finish(null, blob); else finish('画布导出失败'); }, 'image/png');
        } else finish('当前浏览器无法导出画布');
      };
      if (ret && typeof ret.then === 'function') ret.then(finishCanvas, function (err) { finish(err); });
      else finishCanvas();
    } catch (err) {
      finish(err);
    }
  }

  /* 确保某元素按指定倍率渲染完成；force=true 强制重渲染 */
  R.ensure = function (el, ratio, force) {
    ratio = Math.max(1, U.clamp(U.num(ratio, DEFAULT_RATIO), 1, 4));
    var id = el.id;
    var key = keyOf(el);
    var st = states[id];
    if (!force && st && st.key === key) {
      if (st.pending && st.ratio >= ratio) return st.promise;
      if (!st.pending && (st.dataURL || st.error) && st.ratio >= ratio) return Promise.resolve(st);
    }
    stop(st);
    st = states[id] = { key: key, ratio: ratio, pending: true, dataURL: null, error: null, worker: null, timer: null };
    var token = ++seq;
    st.promise = new Promise(function (resolve) {
      var settled = false;
      function finish(err, blob) {
        if (settled) return;
        settled = true;
        st.pending = false;
        if (st.timer) { clearTimeout(st.timer); st.timer = null; }
        if (st.worker) { try { st.worker.terminate(); } catch (e) { /* 忽略 */ } st.worker = null; }
        if (err) {
          st.error = String(err && err.message || err);
          st.dataURL = null;
          refresh(id);
          resolve(st);
          return;
        }
        var fr = new FileReader();
        fr.onload = function () {
          st.dataURL = String(fr.result || '');
          st.error = null;
          refresh(id);
          resolve(st);
        };
        fr.onerror = function () { st.error = '渲染结果读取失败'; refresh(id); resolve(st); };
        fr.readAsDataURL(blob);
      }

      var worker = null;
      if (typeof OffscreenCanvas !== 'undefined' && typeof Worker !== 'undefined') {
        try {
          if (!workerUrl) workerUrl = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
          worker = new Worker(workerUrl);
        } catch (e) { worker = null; }
      }
      if (!worker) { renderInMainThread(el, ratio, finish); return; }

      st.worker = worker;
      worker.onmessage = function (ev) {
        var d = ev.data || {};
        if (d.id !== token) return;
        if (d.ok) finish(null, d.blob);
        else finish(d.error || '脚本执行出错');
      };
      worker.onerror = function (ev) {
        finish((ev && ev.message) || '脚本执行出错');
      };
      st.timer = setTimeout(function () {
        finish('脚本执行超时（超过 ' + TIMEOUT + 'ms），请检查是否存在死循环');
      }, TIMEOUT);
      worker.postMessage({
        id: token,
        code: String(el.js || ''),
        width: el.w,
        height: el.h,
        params: el.params || {},
        ratio: ratio
      });
    });
    return st.promise;
  };

  R.schedule = function (el, ratio) {
    if (!isJsEl(el)) return Promise.resolve(null);
    return R.ensure(el, ratio || DEFAULT_RATIO);
  };

  R.scheduleAll = function (doc) {
    R.collect(doc).forEach(function (el) {
      if (!el.hidden) R.schedule(el, DEFAULT_RATIO);
    });
  };

  /* 导出前按所需倍率渲染全部 JS 元素 */
  R.ensureAll = function (scale) {
    var ratio = Math.max(DEFAULT_RATIO, U.clamp(U.num(scale, DEFAULT_RATIO), 1, 4));
    var list = R.collect(HB.state.doc).filter(function (el) { return !el.hidden; });
    if (!list.length) return Promise.resolve([]);
    return Promise.all(list.map(function (el) { return R.ensure(el, ratio); }));
  };

  R.getDataURL = function (el) {
    var st = states[el.id];
    return st && st.key === keyOf(el) && st.dataURL ? st.dataURL : '';
  };

  R.getState = function (id) {
    var st = states[id];
    if (!st) return null;
    var el = HB.getElement(id);
    var fresh = !el || st.key === keyOf(el);
    return {
      status: st.pending || !fresh ? 'pending' : (st.error ? 'error' : 'ready'),
      error: fresh ? (st.error || null) : null,
      hasImage: fresh && !!st.dataURL,
      ratio: st.ratio
    };
  };

  /* 清理已删除元素的运行状态与 Worker */
  R.prune = function (doc) {
    var alive = {};
    R.collect(doc).forEach(function (el) { alive[el.id] = true; });
    Object.keys(states).forEach(function (id) {
      if (!alive[id]) { stop(states[id]); delete states[id]; }
    });
  };

  R.clear = function () {
    Object.keys(states).forEach(function (id) { stop(states[id]); });
    states = {};
  };
})(window.HB);
