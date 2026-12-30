/* window.HtmlBoard：面向 AI / 自动化脚本的编程接口与命令执行器 */
(function (HB) {
  'use strict';
  var U = HB.utils;
  var api = window.HtmlBoard = { version: '1.0', ready: true };

  function clone(v) { return U.deepClone(v); }
  function assign(target, src) {
    Object.keys(src || {}).forEach(function (k) { target[k] = src[k]; });
    return target;
  }
  function out(el) { return el ? clone(el) : null; }

  /* ---------- 文档 ---------- */
  api.newDoc = function (opts, h, bg) {
    if (opts && typeof opts === 'object') { h = opts.height; bg = opts.background; opts = opts.width; }
    HB.replaceDoc({
      width: opts || 1200,
      height: h || 800,
      background: bg || '#ffffff',
      elements: []
    });
    HB.zoom.fit();
    return api.toJSON();
  };

  api.setCanvas = function (width, height, background) {
    HB.setCanvas(width, height, background);
    HB.zoom.fit();
    return api.toJSON();
  };

  api.toJSON = function () { return clone(HB.state.doc); };
  api.list = function () { return clone(HB.state.doc.elements); };
  api.get = function (id) { return out(HB.getElement(id)); };
  api.info = function () {
    var d = HB.state.doc;
    return { width: d.width, height: d.height, background: d.background, count: d.elements.length, zoom: HB.state.ui.zoom };
  };

  api.loadJSON = function (data) {
    if (typeof data === 'string') data = JSON.parse(data);
    HB.replaceDoc(data);
    HB.zoom.fit();
    return api.toJSON();
  };

  /* ---------- 添加元素 ---------- */
  api.add = function (opts) { return out(HB.addElement(opts || {})); };
  api.rect = function (o) { return api.add(assign({ type: 'rect' }, o)); };
  api.ellipse = function (o) { return api.add(assign({ type: 'ellipse' }, o)); };
  api.text = function (content, o) {
    if (content && typeof content === 'object') { o = content; content = o.text || ''; }
    o = o || {};
    return api.add(assign({ type: 'text', text: content == null ? '' : content }, o));
  };
  api.line = function (x1, y1, x2, y2, o) {
    o = o || {};
    var minX = Math.min(x1, x2), minY = Math.min(y1, y2);
    var w = Math.max(Math.abs(x2 - x1), 1), h = Math.max(Math.abs(y2 - y1), 1);
    return api.add({
      type: 'line', name: o.name || '线条',
      x: minX, y: minY, w: w, h: h,
      line: { x1: x1 - minX, y1: y1 - minY, x2: x2 - minX, y2: y2 - minY, arrow: !!o.arrow },
      style: {
        stroke: o.color || '#1b1a18',
        strokeWidth: (o.width || 3) + 'px',
        strokeDasharray: o.dash || ''
      }
    });
  };
  api.image = function (src, o) {
    if (src && typeof src === 'object') { o = src; src = o.src; }
    o = o || {};
    return api.add(assign({ type: 'image', src: src || '', fit: o.fit || 'cover' }, o));
  };
  api.svg = function (markup, o) {
    if (markup && typeof markup === 'object') { o = markup; markup = o.svg; }
    o = o || {};
    return api.add(assign({ type: 'svg', svg: markup || '' }, o));
  };
  api.html = function (markup, o) {
    if (markup && typeof markup === 'object') { o = markup; markup = o.html; }
    o = o || {};
    return api.add(assign({ type: 'html', html: markup || '' }, o));
  };
  /* JS 绘图元素：代码在独立 Worker 沙箱执行，详见 api.jsSpec() */
  api.js = function (code, o) {
    if (code && typeof code === 'object') { o = code; code = o.js || o.code || ''; }
    o = o || {};
    var opts = assign({}, o);
    opts.type = 'js';
    opts.js = code != null ? String(code) : (opts.js != null ? String(opts.js) : '');
    if (opts.name == null) opts.name = 'JS 图形';
    if (opts.w == null) opts.w = 480;
    if (opts.h == null) opts.h = 320;
    if (opts.params == null) opts.params = {};
    return api.add(opts);
  };
  api.setJS = function (id, code, params) {
    var el = HB.getElement(id);
    if (!el) return null;
    if (el.type !== 'js') throw new Error('元素不是 JS 图形');
    el.js = String(code == null ? '' : code);
    if (params !== undefined) el.params = params && typeof params === 'object' ? clone(params) : {};
    HB.commit();
    return out(el);
  };
  api.getJS = function (id) {
    var el = HB.getElement(id);
    return el && el.type === 'js' ? { js: el.js, params: clone(el.params || {}) } : null;
  };
  api.jsRender = function (id) {
    var el = HB.getElement(id);
    if (!el || el.type !== 'js') return null;
    return HB.jsRuntime.ensure(el, 2, true).then(function (st) {
      return { id: id, status: st.error ? 'error' : 'ready', error: st.error || null, hasImage: !!st.dataURL };
    });
  };
  api.jsState = function (id) { return HB.jsRuntime.getState(id); };
  api.jsSpec = function () {
    return [
      'JS 绘图元素接入规范（沙箱隔离，仅 AI API 可用，界面无入口）',
      '1. 创建/修改：js(code, {x,y,w,h,params,name,style}) 或 add({type:"js",js:code,params:{...}})；setJS(id, code, params?)；getJS(id)。',
      '2. 执行隔离：每个 JS 元素在独立 Web Worker 中执行，无 DOM、无 window/document，不共享主页面全局变量；异常、死循环不会影响其他元素与编辑器；单次执行超时 2500ms 会被强制终止。',
      '3. 代码签名：代码作为函数体执行（严格模式），唯一入参为 ctx，直接写绘制语句，例如 ctx.fillStyle="#f00"; ctx.fillRect(0,0,ctx.width,ctx.height); 可 return Promise 做异步绘制；禁止依赖全局变量、网络请求、存储、外部资源。',
      '4. ctx 接口：ctx 即 CanvasRenderingContext2D（已按 ratio 缩放，支持渐变、阴影、合成模式等），并附加属性：width / height（元素逻辑尺寸，CSS px）、ratio（像素倍率）、params（元素 params 的任意 JSON）；ctx.canvas 为 OffscreenCanvas。',
      '5. 绘制约定：在 ctx 上绘制；未绘制区域保持透明；元素自身 background/border/滤镜/CSS 照常叠加；不要操作自身尺寸以外的区域。',
      '6. 生命周期：js/params/w/h 变化会自动重渲染并取消旧任务；导出 PNG/JPG/WebP 时按导出倍率重新渲染；导出 HTML 输出静态 PNG（不执行脚本）。',
      '7. 状态/调试：jsState(id) → {status:"pending|ready|error", error, hasImage, ratio}；jsRender(id) 强制重渲染并返回结果；错误会显示在元素位置。',
      '8. 安全边界：HTML 元素/导入 HTML 中的 <script> 始终被剥离；JS 只能经 AI API 创建，不提供界面入口。'
    ].join('\n');
  };

  /* ---------- 修改与删除 ---------- */
  api.update = function (id, patch) {
    var el = HB.getElement(id);
    if (!el) return null;
    patch = patch || {};
    Object.keys(patch).forEach(function (k) {
      if (k === 'style') assign(el.style, typeof patch.style === 'string' ? U.cssToStyle(patch.style) : (patch.style || {}));
      else if (k === 'css') assign(el.style, U.cssToStyle(patch.css || ''));
      else if (k === 'line') el.line = assign(el.line || {}, patch.line);
      else if (k === 'id') { /* 不允许改 id */ }
      else el[k] = patch[k];
    });
    HB.commit();
    return out(el);
  };
  api.setStyle = function (id, style) { return api.update(id, { style: style || {} }); };
  /* 直接用 CSS 源码改元素样式；replace=true 时替换全部样式 */
  api.setCSS = function (id, cssText, replace) {
    var el = HB.getElement(id);
    if (!el) return null;
    var parsed = typeof cssText === 'string' ? U.cssToStyle(cssText) : (cssText || {});
    if (replace) el.style = parsed;
    else assign(el.style, parsed);
    HB.commit();
    return out(el);
  };
  api.getCSS = function (id) {
    var el = HB.getElement(id);
    return el ? U.styleToCss(el.style) : '';
  };
  api.duplicate = function (id) {
    var el = HB.getElement(id);
    if (!el) return null;
    var copy = U.deepClone(el);
    (function reId(e) { e.id = U.uid('el'); if (e.children) e.children.forEach(reId); })(copy);
    copy.name = el.name + ' 副本';
    copy.x += 24; copy.y += 24;
    return out(HB.addElement(copy));
  };
  api.remove = function (id) { return HB.removeElement(id); };
  api.group = function (ids) { return out(HB.groupElements(ids || [])); };
  api.ungroup = function (id) { var r = HB.ungroupElement(id); return r ? r.length : 0; };
  api.clear = function () { HB.clearElements(); return true; };
  api.select = function (id) { HB.select(id); return out(HB.getSelected()); };
  api.reorder = function (id, dir) { return HB.reorderElement(id, dir || 'up'); };
  api.reorderTo = function (id, index) {
    var list = HB.state.doc.elements;
    var i = list.findIndex(function (e) { return e.id === id; });
    if (i < 0) return false;
    var el = list.splice(i, 1)[0];
    var j = U.clamp(Math.round(U.num(index, list.length)), 0, list.length);
    list.splice(j, 0, el);
    HB.commit();
    return true;
  };
  api.rename = function (id, name) { return api.update(id, { name: name || '元素' }); };
  api.lock = function (id, locked) {
    var el = HB.getElement(id);
    if (!el) return null;
    el.locked = locked == null ? !el.locked : !!locked;
    HB.commit();
    return out(el);
  };
  api.hide = function (id, hidden) {
    var el = HB.getElement(id);
    if (!el) return null;
    el.hidden = hidden == null ? !el.hidden : !!hidden;
    HB.commit();
    return out(el);
  };
  api.selectMany = function (ids) {
    ids = (ids || []).filter(function (id) { return !!HB.getElement(id); });
    HB.state.ui.layerMulti = ids.slice();
    HB.select(ids.length ? ids[ids.length - 1] : null);
    return ids.slice();
  };
  api.align = function (id, mode) {
    var el = HB.getElement(id);
    if (!el) return null;
    var doc = HB.state.doc;
    if (mode === 'left') el.x = 0;
    else if (mode === 'hcenter') el.x = U.round((doc.width - el.w) / 2, 2);
    else if (mode === 'right') el.x = U.round(doc.width - el.w, 2);
    else if (mode === 'top') el.y = 0;
    else if (mode === 'vcenter') el.y = U.round((doc.height - el.h) / 2, 2);
    else if (mode === 'bottom') el.y = U.round(doc.height - el.h, 2);
    else return null;
    HB.commit();
    return out(el);
  };

  /* ---------- 样式预设：让 AI 一句话套用渐变 / 玻璃 / 霓虹等效果 ---------- */
  var GRADIENTS = {
    sunset: 'linear-gradient(135deg, #ff7e5f 0%, #feb47b 100%)',
    ocean: 'linear-gradient(135deg, #2193b0 0%, #6dd5ed 100%)',
    purple: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    neon: 'linear-gradient(135deg, #00f5d4 0%, #00bbf9 50%, #9b5de5 100%)',
    fire: 'linear-gradient(135deg, #f83600 0%, #f9d423 100%)',
    aurora: 'linear-gradient(120deg, #84fab0 0%, #8fd3f4 100%)',
    pink: 'linear-gradient(135deg, #ff9a9e 0%, #fad0c4 100%)',
    midnight: 'linear-gradient(135deg, #0f2027 0%, #203a43 50%, #2c5364 100%)'
  };
  var STYLE_PRESETS = {
    glass: {
      background: 'rgba(255,255,255,0.18)', border: '1px solid rgba(255,255,255,0.45)',
      boxShadow: '0 18px 50px rgba(20,24,40,0.18)', backdropFilter: 'blur(16px)'
    },
    'soft-shadow': { boxShadow: '0 18px 50px rgba(20,24,40,0.18)' },
    glow: { boxShadow: '0 0 24px rgba(0,187,249,0.75), 0 0 64px rgba(155,93,229,0.5)' },
    'neon-text': { color: '#ffffff', textShadow: '0 0 6px #00f5d4, 0 0 18px #00bbf9, 0 0 36px #9b5de5' },
    'gradient-text': {
      background: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      webkitBackgroundClip: 'text', backgroundClip: 'text', color: 'transparent'
    }
  };
  api.presets = function () { return clone({ gradients: GRADIENTS, styles: STYLE_PRESETS }); };
  api.applyPreset = function (id, name) {
    var el = HB.getElement(id);
    if (!el) return null;
    if (GRADIENTS[name]) el.style.background = GRADIENTS[name];
    else if (STYLE_PRESETS[name]) assign(el.style, clone(STYLE_PRESETS[name]));
    else return null;
    HB.commit();
    return out(el);
  };

  /* ---------- 导入（HTML / SVG 文本） ---------- */
  api.importHTML = function (text, name) { HB.importHtmlText(String(text || ''), name || 'import.html'); return api.list(); };
  api.importSVG = function (text, name) { HB.importSvgText(String(text || ''), name || 'import.svg'); return api.list(); };
  api.guides = function (list) {
    if (!Array.isArray(list)) return clone(HB.state.ui.guides);
    HB.state.ui.guides = list.map(function (g) { return { axis: g.axis === 'v' ? 'v' : 'h', pos: U.num(g.pos, 0) }; });
    HB.emit('view:change');
    return clone(HB.state.ui.guides);
  };

  /* ---------- 历史与导出 ---------- */
  api.undo = function () { return HB.undo(); };
  api.redo = function () { return HB.redo(); };
  api.toHTML = function () { return HB.exporter.buildHTML(); };
  api.exportHTML = function (filename) { HB.exporter.exportHTML(filename); return true; };
  api.exportPNG = function (filename, scale) { return HB.exporter.exportPNG(filename, scale); };
  api.exportImage = function (filename, opts) { return HB.exporter.exportImage(filename, opts || {}); };
  api.toDataURL = function (scale, format) {
    return HB.raster.renderCanvas(scale || 1).then(function (canvas) {
      return canvas.toDataURL(format || 'image/png');
    });
  };
  api.setBackground = function (background) {
    HB.state.doc.background = String(background == null ? 'transparent' : background);
    HB.commit();
    return api.info();
  };
  api.zoom = function (mode) {
    if (typeof mode === 'number') HB.zoom.set(mode);
    else if (mode === 'fit') HB.zoom.fit();
    else if (mode === '100') HB.zoom.reset100();
    else if (mode === 'in') HB.zoom.step(1);
    else if (mode === 'out') HB.zoom.step(-1);
    return HB.state.ui.zoom;
  };
  api.pan = function (x, y) {
    var ui = HB.state.ui;
    if (x != null) ui.panX = U.num(x, ui.panX);
    if (y != null) ui.panY = U.num(y, ui.panY);
    ui.autoFit = false;
    HB.zoom.apply();
    return { panX: ui.panX, panY: ui.panY, zoom: ui.zoom };
  };
  api.uiState = function () {
    var ui = HB.state.ui;
    return {
      showRulers: ui.showRulers, showGuides: ui.showGuides, showGrid: ui.showGrid, showSnap: ui.showSnap,
      activeTab: ui.activeTab, panelVisible: !document.body.classList.contains('panel-hidden'),
      zoom: ui.zoom, panX: ui.panX, panY: ui.panY
    };
  };
  api.setUI = function (opts) {
    opts = opts || {};
    if (opts.showRulers != null) HB.rulers.setRulers(!!opts.showRulers);
    if (opts.showGuides != null) HB.rulers.setGuides(!!opts.showGuides);
    if (opts.showGrid != null) { HB.state.ui.showGrid = !!opts.showGrid; HB.emit('ui:change'); }
    if (opts.showSnap != null) HB.state.ui.showSnap = !!opts.showSnap;
    return api.uiState();
  };
  api.clearGuides = function () { return api.guides([]); };
  api.setTab = function (name) {
    if (['prop', 'layers'].indexOf(name) < 0) return null;
    HB.panels.setTab(name);
    return name;
  };
  api.setPanel = function (visible) {
    if (visible === false) HB.panels.hide(); else HB.panels.show();
    return HB.panels.isVisible();
  };
  api.togglePanel = function () { HB.panels.toggle(); return HB.panels.isVisible(); };

  /* ---------- 命令执行 ---------- */
  function exec(cmd) {
    if (typeof cmd === 'string') cmd = { op: cmd };
    if (!cmd || typeof cmd !== 'object') throw new Error('命令必须是对象或字符串');
    if (cmd.script) {
      var fn = new Function('HtmlBoard', 'HB', cmd.script);
      return fn(api, HB);
    }
    var op = cmd.op || cmd.cmd;
    if (!op && cmd.type) return api.add(cmd);
    switch (op) {
      case 'new': case 'newDoc': return api.newDoc(cmd);
      case 'canvas': case 'setCanvas': return api.setCanvas(cmd.width, cmd.height, cmd.background);
      case 'add': return api.add(cmd.element || cmd);
      case 'rect': return api.rect(cmd);
      case 'ellipse': return api.ellipse(cmd);
      case 'text': return api.text(cmd.text != null ? cmd.text : '', cmd);
      case 'line': return api.line(cmd.x1, cmd.y1, cmd.x2, cmd.y2, cmd);
      case 'image': return api.image(cmd.src, cmd);
      case 'svg': return api.svg(cmd.svg || cmd.markup, cmd);
      case 'html': return api.html(cmd.html || cmd.markup, cmd);
      case 'update': return api.update(cmd.id, cmd.patch || cmd);
      case 'style': return api.setStyle(cmd.id, cmd.style);
      case 'css': case 'setCSS': return api.setCSS(cmd.id, cmd.css || cmd.style, cmd.replace);
      case 'duplicate': return api.duplicate(cmd.id);
      case 'group': return api.group(cmd.ids || []);
      case 'ungroup': return api.ungroup(cmd.id);
      case 'align': return api.align(cmd.id, cmd.mode);
      case 'rename': return api.rename(cmd.id, cmd.name);
      case 'lock': return api.lock(cmd.id, cmd.locked);
      case 'hide': return api.hide(cmd.id, cmd.hidden);
      case 'selectMany': return api.selectMany(cmd.ids || []);
      case 'preset': return api.applyPreset(cmd.id, cmd.name);
      case 'importHTML': return api.importHTML(cmd.html || cmd.text, cmd.name);
      case 'importSVG': return api.importSVG(cmd.svg || cmd.text, cmd.name);
      case 'js': return api.js(cmd.code != null ? cmd.code : cmd.js, cmd);
      case 'setJS': return api.setJS(cmd.id, cmd.code != null ? cmd.code : cmd.js, cmd.params);
      case 'jsRender': return api.jsRender(cmd.id);
      case 'jsState': return api.jsState(cmd.id);
      case 'remove': case 'delete': return api.remove(cmd.id);
      case 'clear': return api.clear();
      case 'select': return api.select(cmd.id);
      case 'reorder': return api.reorder(cmd.id, cmd.dir);
      case 'reorderTo': return api.reorderTo(cmd.id, cmd.index);
      case 'setBackground': case 'background': return api.setBackground(cmd.background != null ? cmd.background : cmd.bg);
      case 'ui': return api.setUI(cmd);
      case 'clearGuides': return api.clearGuides();
      case 'tab': return api.setTab(cmd.name || cmd.tab);
      case 'panel': return api.setPanel(cmd.visible !== false);
      case 'zoom': return api.zoom(cmd.mode != null ? cmd.mode : cmd.zoom);
      case 'pan': return api.pan(cmd.x, cmd.y);
      case 'guides': return api.guides(cmd.guides || cmd.list);
      case 'undo': return api.undo();
      case 'redo': return api.redo();
      case 'exportPNG': return api.exportPNG(cmd.filename, cmd.scale);
      case 'exportImage': return api.exportImage(cmd.filename, cmd);
      case 'exportHTML': return api.exportHTML(cmd.filename);
      default: throw new Error('未知命令 op: ' + op);
    }
  }

  api.run = function (commands) {
    if (typeof commands === 'string') commands = JSON.parse(commands);
    if (!Array.isArray(commands)) commands = [commands];
    HB.beginBatch();
    var results = [];
    try {
      commands.forEach(function (cmd) { results.push(exec(cmd)); });
    } finally {
      HB.endBatch();
    }
    return results;
  };

  /* 以代码方式执行（控制台或 AI 面板「JavaScript 代码」模式） */
  api.eval = function (code) {
    var fn = new Function('HtmlBoard', 'HB', code);
    return fn(api, HB);
  };

  api.describe = function () {
    return [
      'HtmlBoard v' + api.version + ' — DOM 元素画板（坐标单位 px，画布左上角为原点；每个元素都是绝对定位的 DOM，可写任意 CSS）',
      '',
      '【文档/画布】newDoc({width,height,background}) / setCanvas(w,h,bg) / setBackground("transparent" 或颜色/渐变) / toJSON() / loadJSON(objOrString) / info() / clear()',
      '【元素类型】rect 矩形 / ellipse 椭圆 / text 文字 / line 线条 / image 图片 / svg / html（任意 HTML） / group 分组',
      '【添加】add({type,x,y,w,h,style,text,html,svg,src}) / rect(o) / ellipse(o) / text(content,o) / line(x1,y1,x2,y2,o) / image(src,o) / svg(markup,o) / html(markup,o)',
      '【修改】update(id,patch) / rename(id,name) / setStyle(id,styleObj|css) / setCSS(id,cssText,replace?) / getCSS(id) / align(id,"left|hcenter|right|top|vcenter|bottom") / reorder(id,"up"|"down") / reorderTo(id,index) / lock(id,bool?) / hide(id,bool?)',
      '【分组/复制/选择】group(ids) / ungroup(id) / duplicate(id) / remove(id) / select(id) / selectMany(ids) / list() / get(id)',
      '【CSS 自由度】style 即 CSS 声明：支持渐变(linear/radial/conic)、clip-path、transform、filter、mix-blend-mode、box-shadow、text-shadow、mask、CSS 变量等；核心几何：x/y/w/h/rotation/flipX/flipY/opacity；画布背景可设 transparent 透明（PNG/WebP 导出保留 alpha）',
      '【预设】presets() 查看 gradients 与 styles；applyPreset(id,name) 一键套用：sunset/ocean/purple/neon/fire/aurora/pink/midnight/glass/soft-shadow/glow/neon-text/gradient-text',
      '【导入】importHTML(htmlText,name)（HtmlBoard 导出的 HTML 可还原整块画板，其他 HTML 作为 HTML 元素） / importSVG(svgText,name)',
      '【JS 绘图元素（仅 AI，无界面入口）】js(code,opts) / setJS(id,code,params?) / getJS(id) / jsRender(id) / jsState(id) / jsSpec()；代码在独立 Worker 沙箱执行，ctx={width,height,ratio,params,canvas,ctx}，超时 2500ms 自动终止，不影响其他组件；接入规范详见 jsSpec()',
      '【导出】toHTML() / exportHTML(filename) / exportPNG(filename,scale) / exportImage(filename,{format:"image/png|image/jpeg|image/webp",scale}) / toDataURL(scale,format)',
      '【视图/界面】zoom("fit"|"100"|"in"|"out"|数字) / pan(x,y) / uiState() / setUI({showRulers,showGuides,showGrid,showSnap}) / guides([{axis:"h"|"v",pos}]) / clearGuides() / setTab("prop"|"layers") / setPanel(bool) / togglePanel()（右侧面板默认隐藏，界面上双击元素即唤起；点面板右上角 ×、按 Esc 或双击画布空白收起） / undo() / redo()',
      '【WebMCP】通过浏览器标准 WebMCP 接口（window.toolManager / document.modelContext / navigator.modelContext）暴露 htmlboard_* 工具，任何支持 WebMCP 的 AI Agent 都可直接调用全部画板能力；状态见 HtmlBoard.webmcp.status()，规范见 HtmlBoard.webmcp.spec()',
      '【批量】run([{op:"rect",...},...]) 覆盖编辑器全部操作，支持 op：new/setCanvas/setBackground/add/rect/ellipse/text/line/image/svg/html/update/style/css/rename/duplicate/group/ungroup/align/lock/hide/reorder/reorderTo/preset/importHTML/importSVG/js/setJS/jsRender/jsState/select/selectMany/clear/zoom/pan/ui/guides/clearGuides/tab/panel/undo/redo/remove/exportPNG/exportImage/exportHTML；也可 {op:"script",script:"..."} 或在 JS 模式直接调用 HtmlBoard.*'
    ].join('\n');
  };
  api.help = api.describe;

  /* ---------- AI 面板绑定 ---------- */
  var SAMPLE = JSON.stringify([
    { op: 'new', width: 1000, height: 640, background: '#ffffff' },
    { op: 'text', text: 'AI 生成的示例', x: 80, y: 70, w: 520, h: 64, size: 40, weight: '700', color: '#1b1a18', name: '示例标题' },
    { op: 'rect', x: 80, y: 150, w: 520, h: 4, fill: '#e8a44c', radius: 2, name: '强调条' },
    { op: 'html', html: '<div style="width:100%;height:100%;box-sizing:border-box;display:flex;align-items:center;justify-content:center;background:#f7f8fc;border:1px solid #e5e7eb;border-radius:12px;font-family:PingFang SC,Microsoft YaHei,sans-serif;color:#14181f;font-size:15px">任意 HTML 元素</div>', x: 80, y: 190, w: 320, h: 130, name: 'HTML 卡片' },
    { op: 'ellipse', x: 450, y: 190, w: 130, h: 130, fill: '#6366f1', name: '圆形' },
    { op: 'line', x1: 80, y1: 470, x2: 600, y2: 470, color: '#d8d0c3', width: 2, dash: '6 6' }
  ], null, 2);

  HB.initAiPanel = function () {
    var $ = function (id) { return document.getElementById(id); };
    var code = $('aiCode'), output = $('aiOutput'), mode = $('aiMode');
    if (!code || !output || !mode) return;

    function show(text, isError) {
      output.hidden = false;
      output.className = 'ai-output ' + (isError ? 'error' : 'ok');
      output.textContent = text;
    }

    function run() {
      var src = code.value.trim();
      if (!src) { show('请先粘贴 JSON 命令或 JavaScript 代码', true); return; }
      var before = HB.state.doc.elements.length;
      try {
        var result;
        if (mode.value === 'js') result = api.eval(src);
        else result = api.run(src);
        var after = HB.state.doc.elements.length;
        var added = after - before;
        show('✔ 执行成功\n新增元素：' + (added > 0 ? added : 0) + '，当前共 ' + after + ' 个元素' +
          (result !== undefined && result !== null ? '\n返回值：' + JSON.stringify(result).slice(0, 400) : ''), false);
      } catch (err) {
        show('✖ 执行失败：' + (err && err.message ? err.message : String(err)), true);
      }
    }

    $('aiRunBtn').addEventListener('click', run);
    $('aiSampleBtn').addEventListener('click', function () {
      mode.value = 'json';
      code.value = SAMPLE;
      show('已载入示例命令（执行时会先新建 1000 × 640 空白画布），点击「执行命令」查看效果', false);
    });
    $('aiCopyDocBtn').addEventListener('click', function () {
      var text = JSON.stringify(api.toJSON(), null, 2);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { U.toast('文档 JSON 已复制'); },
          function () { code.value = text; U.toast('已填入下方文本框，请手动复制'); });
      } else {
        code.value = text;
        U.toast('已填入下方文本框，请手动复制');
      }
    });
    $('copyApiBtn').addEventListener('click', function () {
      var text = api.describe();
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { U.toast('API 说明已复制'); });
      } else {
        code.value = text;
      }
    });
    code.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); run(); }
    });
  };
})(window.HB);
