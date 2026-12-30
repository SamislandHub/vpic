/* WebMCP：把 HtmlBoard 的全部能力注册为标准 WebMCP 工具（仅 AI / Agent 使用，界面无入口）
 * 兼容三种接口形态：
 *   1. window.toolManager.registerTool({ name, execute, naturalLanguageProperties }, options)  （最新规范草案）
 *   2. document.modelContext.registerTool({ name, description, inputSchema, execute }, options) （Chrome 当前实现）
 *   3. navigator.modelContext.provideContext({ tools }) / document.modelContext.provideContext （早期实现）
 */
(function (HB) {
  'use strict';
  var api = window.HtmlBoard;

  function errMsg(err) { return err && err.message ? err.message : String(err); }
  function toJSONSafe(v) {
    if (v === undefined) return { ok: true };
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return { ok: true }; }
  }
  function needObject(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('参数必须是对象');
    return input;
  }
  function requireId(input) {
    if (input.id == null || input.id === '') throw new Error('缺少参数 id');
    return String(input.id);
  }
  function findEl(id) {
    var el = HB.getElement(id);
    if (!el) throw new Error('元素不存在：' + id);
    return el;
  }

  var ANNOT_READ = { readOnlyHint: true };
  var ANNOT_WRITE = { readOnlyHint: false };
  var EMPTY_SCHEMA = { type: 'object', properties: {}, additionalProperties: false };
  var ANY_OBJECT = { type: 'object', additionalProperties: true };

  /* ---------- 工具定义 ---------- */
  var TOOLS = [
    {
      name: 'htmlboard_get_state',
      title: '获取画板状态',
      description: '读取 HtmlBoard 当前画布信息、全部元素（含几何与样式）、选中项、视图状态和 WebMCP 状态。只读，无副作用。',
      inputSchema: EMPTY_SCHEMA,
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_READ,
      execute: function () {
        var ui = HB.state.ui;
        return toJSONSafe({
          info: api.info(),
          elements: api.list(),
          selection: { selectedId: ui.selectedId || null, multi: (ui.layerMulti || []).slice() },
          ui: api.uiState(),
          guides: api.guides(),
          webmcp: status()
        });
      }
    },
    {
      name: 'htmlboard_describe',
      title: '获取画板 API 说明',
      description: '返回 HtmlBoard 完整 API 说明、JS 绘图元素规范、WebMCP 工具说明和样式预设。只读；在复杂绘图或不确定参数时先调用它。',
      inputSchema: EMPTY_SCHEMA,
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_READ,
      execute: function () {
        return toJSONSafe({
          api: api.describe(),
          js: api.jsSpec(),
          webmcp: spec(),
          presets: api.presets()
        });
      }
    },
    {
      name: 'htmlboard_add_element',
      title: '添加画板元素',
      description: '向画布添加一个元素并返回它。type 支持 rect/ellipse/text/line/image/svg/html/js；可直接传 {type:"rect",x,y,w,h,style:{...}}，也可放在 element 字段。style 可写任意 CSS（渐变、clip-path、transform、filter、mix-blend-mode、mask、CSS 变量等）。type="js" 时传 js 代码，在独立 Worker 沙箱绘制。',
      inputSchema: {
        type: 'object',
        properties: {
          element: { type: 'object', description: '元素定义对象，例如 {type:"rect",x:100,y:100,w:300,h:160,style:{background:"linear-gradient(135deg,#ff7e5f,#feb47b)",borderRadius:"24px"}}' },
          type: { type: 'string', enum: ['rect', 'ellipse', 'text', 'line', 'image', 'svg', 'html', 'js'], description: '元素类型（也可直接作为顶层字段传入）' },
          name: { type: 'string' },
          x: { type: 'number' }, y: { type: 'number' },
          w: { type: 'number' }, h: { type: 'number' },
          style: { type: 'object', description: 'CSS 声明对象（camelCase 或 kebab-case 均可）' },
          text: { type: 'string' }, html: { type: 'string' }, svg: { type: 'string' }, src: { type: 'string' },
          js: { type: 'string', description: 'type="js" 时的绘制代码，在独立 Worker 沙箱执行' },
          params: { type: 'object' }
        },
        additionalProperties: true
      },
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_WRITE,
      execute: function (input) {
        input = needObject(input);
        var opts = (input.element && typeof input.element === 'object') ? input.element : input;
        if (!opts || typeof opts !== 'object') throw new Error('缺少元素定义');
        if (!opts.type) throw new Error('缺少元素类型 type');
        if (opts.type === 'js') {
          var code = opts.js != null ? opts.js : opts.code;
          return toJSONSafe(api.js(code != null ? code : '', opts));
        }
        return toJSONSafe(api.add(opts));
      }
    },
    {
      name: 'htmlboard_update_element',
      title: '修改画板元素',
      description: '修改指定元素：patch 合并几何/内容字段（如 x,y,w,h,text,html,svg,src,fit,name,locked,hidden），style 合并 CSS 对象，css 追加 CSS 声明文本（replace=true 时整体替换样式）；可同时重命名、锁定、显隐。返回更新后的元素。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string', description: '元素 id' },
          patch: { type: 'object', description: '要合并到元素上的字段，如 {x:100,y:80,w:400,text:"新文字"}' },
          style: { type: 'object', description: '要合并的 CSS 声明对象' },
          css: { type: 'string', description: 'CSS 声明文本，如 "background: linear-gradient(...); border-radius: 20px;"' },
          replace: { type: 'boolean', description: 'css 是否整体替换原有样式，默认 false 追加' },
          name: { type: 'string' },
          locked: { type: 'boolean' },
          hidden: { type: 'boolean' }
        },
        required: ['id'],
        additionalProperties: false
      },
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_WRITE,
      execute: function (input) {
        input = needObject(input);
        var id = requireId(input);
        findEl(id);
        var patch = (input.patch && typeof input.patch === 'object') ? Object.assign({}, input.patch) : {};
        if (input.name != null) patch.name = input.name;
        if (input.locked != null) patch.locked = !!input.locked;
        if (input.hidden != null) patch.hidden = !!input.hidden;
        if (input.style && typeof input.style === 'object') patch.style = input.style;
        if (Object.keys(patch).length) api.update(id, patch);
        if (input.css != null) api.setCSS(id, String(input.css), !!input.replace);
        return toJSONSafe(api.get(id));
      }
    },
    {
      name: 'htmlboard_remove_element',
      title: '删除画板元素',
      description: '按 id 或 ids 删除一个或多个元素，返回删除结果与剩余数量。',
      inputSchema: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          ids: { type: 'array', items: { type: 'string' } }
        },
        additionalProperties: false
      },
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_WRITE,
      execute: function (input) {
        input = needObject(input);
        var ids = Array.isArray(input.ids) ? input.ids.slice() : [];
        if (input.id != null && input.id !== '') ids.push(String(input.id));
        if (!ids.length) throw new Error('缺少参数 id 或 ids');
        var removed = [];
        ids.forEach(function (id) {
          if (HB.getElement(id)) { api.remove(id); removed.push(id); }
        });
        return { removed: removed, count: api.list().length };
      }
    },
    {
      name: 'htmlboard_select_elements',
      title: '选中画板元素',
      description: '选中一个或多个元素（ids 为空数组时取消选中）。只影响编辑器选中状态，不修改画面内容。',
      inputSchema: {
        type: 'object',
        properties: { ids: { type: 'array', items: { type: 'string' }, description: '要选中的元素 id 列表，可为空数组' } },
        required: ['ids'],
        additionalProperties: false
      },
      outputSchema: ANY_OBJECT,
      annotations: { readOnlyHint: true },
      execute: function (input) {
        input = needObject(input);
        if (!Array.isArray(input.ids)) throw new Error('ids 必须是字符串数组');
        var ids = api.selectMany(input.ids);
        return { selectedId: ids.length ? ids[ids.length - 1] : null, multi: ids };
      }
    },
    {
      name: 'htmlboard_set_canvas',
      title: '设置画布',
      description: '设置画布宽高和/或背景（背景可为颜色、CSS 渐变或 "transparent" 透明）。未传的字段保持原值。返回最新画布信息。',
      inputSchema: {
        type: 'object',
        properties: {
          width: { type: 'number', description: '画布宽度 px（32-6000）' },
          height: { type: 'number', description: '画布高度 px（32-6000）' },
          background: { type: 'string', description: 'CSS 背景，如 "#ffffff"、"linear-gradient(...)" 或 "transparent"' }
        },
        additionalProperties: false
      },
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_WRITE,
      execute: function (input) {
        input = needObject(input);
        var doc = HB.state.doc;
        var w = input.width != null ? Number(input.width) : doc.width;
        var h = input.height != null ? Number(input.height) : doc.height;
        var bg = input.background != null ? String(input.background) : doc.background;
        if (!isFinite(w) || !isFinite(h)) throw new Error('width / height 必须是数字');
        api.setCanvas(w, h, bg);
        return toJSONSafe(api.info());
      }
    },
    {
      name: 'htmlboard_run_commands',
      title: '批量执行画板命令',
      description: '按顺序执行 HtmlBoard 命令数组，覆盖编辑器全部操作。命令示例：{op:"rect",x:80,y:80,w:300,h:160,fill:"#e8a44c",radius:16}、{op:"text",text:"标题",x:80,y:40,w:400,h:60,size:36}、{op:"update",id:"...",patch:{...}}、{op:"css",id:"...",css:"..."}、{op:"preset",id:"...",name:"glass"}、{op:"group",ids:[...]}、{op:"select",id:"..."}、{op:"exportImage",filename:"a.png",scale:2}。op 列表与参数详见 htmlboard_describe 或 HtmlBoard.describe()。',
      inputSchema: {
        type: 'object',
        properties: {
          commands: { type: 'array', items: { type: 'object' }, description: '命令对象数组' }
        },
        required: ['commands'],
        additionalProperties: false
      },
      outputSchema: { type: 'object' },
      annotations: ANNOT_WRITE,
      execute: function (input) {
        input = needObject(input);
        if (!Array.isArray(input.commands)) throw new Error('commands 必须是命令对象数组');
        return toJSONSafe(api.run(input.commands));
      }
    },
    {
      name: 'htmlboard_eval',
      title: '执行画板 JavaScript',
      description: '在当前页面执行 JavaScript 代码（可用 HtmlBoard 全部 API 与 HB 内部模块），返回代码返回值（需可 JSON 序列化）。拥有与编辑器完全相同的全部能力，适合复杂批量绘图、循环生成、读取状态后组合操作。',
      inputSchema: {
        type: 'object',
        properties: {
          code: { type: 'string', description: 'JavaScript 代码，可使用 window.HtmlBoard / HB' }
        },
        required: ['code'],
        additionalProperties: false
      },
      outputSchema: { type: 'object' },
      annotations: ANNOT_WRITE,
      execute: function (input) {
        input = needObject(input);
        if (typeof input.code !== 'string' || !input.code.trim()) throw new Error('code 不能为空');
        return Promise.resolve(api.eval(input.code)).then(toJSONSafe);
      }
    },
    {
      name: 'htmlboard_export_image',
      title: '导出画板图片',
      description: '把当前画板导出为图片并返回 dataURL。format 支持 image/png（透明背景保留 alpha）、image/jpeg、image/webp；scale 为 1-4 倍。只读导出，不修改画布。',
      inputSchema: {
        type: 'object',
        properties: {
          format: { type: 'string', enum: ['image/png', 'image/jpeg', 'image/webp'], default: 'image/png' },
          scale: { type: 'number', minimum: 1, maximum: 4, default: 2 }
        },
        additionalProperties: false
      },
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_READ,
      execute: function (input, options) {
        input = needObject(input);
        var format = ['image/png', 'image/jpeg', 'image/webp'].indexOf(input.format) >= 0 ? input.format : 'image/png';
        var scale = Math.max(1, Math.min(4, Number(input.scale) || 2));
        if (options && options.signal && options.signal.aborted) return Promise.reject(new Error('已取消'));
        var doc = HB.state.doc;
        var w = Math.round(doc.width * scale), h = Math.round(doc.height * scale);
        return api.toDataURL(scale, format).then(function (dataUrl) {
          return { format: format, scale: scale, width: w, height: h, dataUrl: dataUrl };
        });
      }
    },
    {
      name: 'htmlboard_export_html',
      title: '导出画板 HTML',
      description: '把当前画板导出为可独立打开的单文件 HTML 文本。只读导出，不修改画布。',
      inputSchema: EMPTY_SCHEMA,
      outputSchema: ANY_OBJECT,
      annotations: ANNOT_READ,
      execute: function () {
        return { html: api.toHTML() };
      }
    }
  ];

  /* ---------- 原生 WebMCP 适配 ---------- */
  var state = { supported: false, provider: null, target: null, controller: null, registered: [], error: null };

  function detectProvider() {
    try {
      if (typeof window !== 'undefined' && window.toolManager && typeof window.toolManager.registerTool === 'function') {
        return { kind: 'toolManager', target: window.toolManager };
      }
    } catch (e) { /* ignore */ }
    try {
      var docMc = typeof document !== 'undefined' ? document.modelContext : null;
      if (docMc && typeof docMc.registerTool === 'function') return { kind: 'modelContext', target: docMc };
      if (docMc && typeof docMc.provideContext === 'function') return { kind: 'provideContext', target: docMc };
    } catch (e2) { /* ignore */ }
    try {
      var navMc = typeof navigator !== 'undefined' ? navigator.modelContext : null;
      if (navMc && typeof navMc.registerTool === 'function') return { kind: 'modelContext', target: navMc };
      if (navMc && typeof navMc.provideContext === 'function') return { kind: 'provideContext', target: navMc };
    } catch (e3) { /* ignore */ }
    return null;
  }

  function toModelContextTool(def) {
    return {
      name: def.name,
      title: def.title,
      description: def.description,
      inputSchema: def.inputSchema,
      outputSchema: def.outputSchema || { type: 'object' },
      annotations: def.annotations || {},
      execute: function (input, options) {
        return Promise.resolve().then(function () { return def.execute(input || {}, options || {}); });
      }
    };
  }

  function toToolManagerTool(def) {
    return {
      name: def.name,
      execute: function (input, options) {
        return Promise.resolve().then(function () { return def.execute(input || {}, options || {}); });
      },
      naturalLanguageProperties: {
        title: def.title,
        description: def.description,
        inputSchema: def.inputSchema,
        outputSchema: def.outputSchema || { type: 'object' },
        annotations: def.annotations || {}
      }
    };
  }

  function status() {
    return {
      supported: state.supported,
      provider: state.provider,
      registered: state.registered.slice(),
      error: state.error
    };
  }

  function register() {
    var p = detectProvider();
    if (!p) {
      state.supported = false; state.provider = null; state.target = null;
      state.registered = []; state.error = null;
      return Promise.resolve(status());
    }
    if (state.target === p.target && state.registered.length === TOOLS.length) return Promise.resolve(status());
    state.supported = true;
    state.provider = p.kind;
    state.target = p.target;
    state.registered = [];
    state.error = null;

    if (p.kind === 'provideContext') {
      var list = TOOLS.map(toModelContextTool);
      try {
        var ret = p.target.provideContext({ tools: list });
        state.registered = TOOLS.map(function (d) { return d.name; });
        if (ret && typeof ret.then === 'function') {
          return Promise.resolve(ret).then(function () { return status(); }, function (err) { state.error = errMsg(err); return status(); });
        }
      } catch (err) { state.error = errMsg(err); state.registered = []; }
      return Promise.resolve(status());
    }

    var ctrl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    state.controller = ctrl;
    var jobs = [];
    TOOLS.forEach(function (def) {
      var tool = p.kind === 'toolManager' ? toToolManagerTool(def) : toModelContextTool(def);
      var opts = {};
      if (ctrl) opts.signal = ctrl.signal;
      var ret;
      try { ret = p.target.registerTool(tool, opts); }
      catch (err) { state.error = errMsg(err); return; }
      jobs.push(Promise.resolve(ret).then(function () {
        if (state.registered.indexOf(def.name) < 0) state.registered.push(def.name);
      }, function (err) { state.error = errMsg(err); }));
    });
    return Promise.all(jobs).then(function () {
      try {
        var allPromise = Promise.all(jobs);
        if (p.kind === 'toolManager' && typeof p.target.waitForToolsUntil === 'function') p.target.waitForToolsUntil(allPromise);
        else if (typeof document !== 'undefined' && document.modelContext && typeof document.modelContext.waitForToolsUntil === 'function') {
          document.modelContext.waitForToolsUntil(allPromise);
        }
      } catch (e) { /* ignore */ }
      return status();
    });
  }

  function unregister() {
    if (state.controller) {
      try { state.controller.abort(); } catch (e) { /* ignore */ }
      state.controller = null;
    }
    if (state.provider === 'provideContext' && state.target && typeof state.target.provideContext === 'function') {
      try { state.target.provideContext({ tools: [] }); } catch (e2) { /* ignore */ }
    }
    state.registered = [];
    state.error = null;
    return status();
  }

  function execute(name, input) {
    var def = null;
    for (var i = 0; i < TOOLS.length; i++) if (TOOLS[i].name === name) { def = TOOLS[i]; break; }
    if (!def) return Promise.reject(new Error('未知 WebMCP 工具：' + name));
    return Promise.resolve().then(function () { return def.execute(input || {}, {}); });
  }

  function spec() {
    var lines = [
      'WebMCP 工具规范（仅 AI / Agent 可用，界面无入口）',
      '注册接口：优先 window.toolManager.registerTool（最新规范），其次 document.modelContext / navigator.modelContext 的 registerTool 或 provideContext；页面加载时自动注册，也可调用 HtmlBoard.webmcp.register() 重新注册。',
      '状态：HtmlBoard.webmcp.status() → {supported, provider, registered, error}；直接调用：HtmlBoard.webmcp.execute(name, input)；取消注册：HtmlBoard.webmcp.unregister()。',
      '工具列表（均为 htmlboard_*）：'
    ];
    TOOLS.forEach(function (t) {
      lines.push('- ' + t.name + '：' + t.title + '。' + t.description + (t.annotations && t.annotations.readOnlyHint ? '（只读）' : ''));
    });
    lines.push('所有工具的参数与返回均为 JSON，可直接串联：先用 htmlboard_get_state / htmlboard_describe 了解现状与 API，再用 htmlboard_run_commands / htmlboard_eval / htmlboard_add_element / htmlboard_update_element 绘图，最后用 htmlboard_export_image 导出。');
    return lines.join('\n');
  }

  var webmcp = {
    status: status,
    register: register,
    unregister: unregister,
    execute: execute,
    tools: function () {
      return TOOLS.map(function (t) {
        return { name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations || {} };
      });
    },
    spec: spec
  };
  api.webmcp = webmcp;
  HB.webmcp = webmcp;

  /* 自动注册（无原生 WebMCP 时静默跳过） */
  if (typeof document !== 'undefined' && document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () { register(); });
  } else {
    register();
  }
})(window.HB);
