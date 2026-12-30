# HtmlBoard · DOM 元素画板

> 浏览器里的「DOM 元素画板」—— 画布上的每个图形都是真实 HTML 元素，样式全部内联，所见即所得。适合做海报、封面、示意图、架构图与信息卡片，也适合让 AI 直接生成可继续编辑的网页画面。当前版本 **v1.0**。

- **纯前端、零构建、零后端**：双击 `index.html` 即可离线使用，不加载任何外部资源。
- **DOM 即图元**：矩形、椭圆、文字、线条、图片、SVG、任意 HTML 与分组都是绝对定位的 DOM 节点，可直接写任意 CSS。
- **产物可再编辑**：既能导出 PNG / JPG / WebP，也能导出可独立打开的单文件 HTML（内嵌文档 JSON，可再次导入还原）。
- **面向 AI**：内置 `window.HtmlBoard` 编程接口、11 个标准 WebMCP 工具，以及隔离在 Web Worker 沙箱中的 JS 绘图元素。

## 功能特性

**画布**

- 默认 1200×800；新建弹窗内置 1920×1080 / 1080×1080 / 750×1334 预设，也可自定义尺寸与背景色，调整尺寸时可保留现有元素
- 背景支持纯色或透明（导出 PNG / WebP 保留透明通道）
- 快照式撤销 / 重做

**元素与编辑**

- 顶栏可添加文字、矩形、椭圆、线条、图片（本地文件 ≤ 15MB，支持位图与 SVG）
- 拖动移动、8 个手柄缩放、旋转手柄旋转（按住 Shift 以 15° 步进）；方向键微调 1px，Shift + 方向键 10px
- 拖动时自动吸附辅助线、画布边缘 / 中心与其他元素的边缘 / 中心，并显示参考线
- 双击文字就地编辑；双击元素唤起右侧面板；双击画布空白切换面板；Esc 取消选中并收起面板
- 图层：属性 / 图层两个标签页；显隐、锁定、复制、删除、编组 / 解组（Ctrl 点击多选）与分组折叠；层级顺序可通过 API `reorder / reorderTo` 调整
- 属性面板：位置与尺寸、旋转、不透明度、名称；文字字号 / 字重 / 对齐 / 颜色；线条颜色 / 线宽 / 虚线 / 箭头；图片上传、替换与填充方式（裁剪填满 / 完整显示 / 拉伸）

**视图**

- 顶部 / 左侧标尺随缩放换算；从标尺拖出水平 / 垂直辅助线，双击辅助线或拖回标尺即可删除
- 滚轮以光标为锚点缩放；空格 + 拖动平移画布；缩放条支持适配窗口、100%、放大、缩小
- 网格与吸附可通过 `HtmlBoard.setUI({ showGrid, showSnap, showRulers, showGuides })` 开关

**导入与导出**

- 导出图片：PNG / JPG / WebP，可选 1×–4× 倍率（JPG 自动铺白底）
- 导出 HTML：生成自包含的单文件网页，末尾内嵌 `#htmlboard-doc` JSON 文档，可再次导入继续编辑
- 导入 HTML：HtmlBoard 导出的 HTML 会完整还原画板；其他 HTML 经清洗（剥离 `<script>` 与事件属性）后作为「HTML 元素」放入画布
- 图片、SVG 通过「添加图片」上传并以内联 Data URL 保存

## 快速开始

1. 克隆本仓库；
2. 双击 `index.html`（或拖进浏览器）即可使用，无需 Node.js、无需安装依赖、无需构建。

查看 `examples/` 下的示例时，`?doc=` 参数通过 `fetch` 读取 JSON，需要 HTTP 环境：

```bash
python -m http.server 8000
# 然后打开：
# http://localhost:8000/?doc=examples/architecture.json
# http://localhost:8000/?doc=examples/china_map.json
# http://localhost:8000/?doc=examples/hui_tailang.json
# http://localhost:8000/?doc=examples/sphinx_sunset.json
```

建议使用较新版本的 Chrome / Edge / Firefox / Safari。

## 示例

| 文件 | 内容 |
| --- | --- |
| `examples/architecture.json` | 架构示意海报（1440×960，分组、卡片与连线） |
| `examples/china_map.json` | 中国地图（1200×800，SVG 省级区块） |
| `examples/hui_tailang.json` | 灰太狼卡通形象（1200×800，基本图形拼合） |
| `examples/sphinx_sunset.json` | 狮身人面像落日海报（1440×900，含 JS 绘图元素） |

## 快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl + Z` / `Ctrl + Shift + Z` 或 `Ctrl + Y` | 撤销 / 重做 |
| `Ctrl + D` | 复制所选元素 |
| `Ctrl + 0` / `Ctrl + 1` | 适配窗口 / 恢复 100% |
| `Ctrl + +` / `Ctrl + -` | 放大 / 缩小 |
| `空格` + 拖动 | 平移画布 |
| `方向键` / `Shift` + 方向键 | 移动所选元素 1px / 10px |
| `Delete` / `Backspace` | 删除所选元素（未锁定） |
| `Esc` | 取消选中并收起面板 |
| `R` / `G` | 显示或隐藏标尺 / 辅助线 |
| 双击 | 编辑文字、打开面板；双击画布空白切换面板 |

在输入框、文本域、下拉框内输入时，单键快捷键不生效。

## AI 编程接口（`window.HtmlBoard`）

编辑器暴露稳定的编程接口，控制台、自动化脚本（如 Playwright）或支持 WebMCP 的 AI Agent 都可以直接驱动画板。坐标单位为文档像素，原点在画布左上角；所有操作都走与界面相同的历史与导出管线。

```js
HtmlBoard.newDoc({ width: 1200, height: 800, background: '#f7f5f0' });

HtmlBoard.rect({
  name: '卡片', x: 120, y: 150, w: 460, h: 260,
  style: {
    background: 'linear-gradient(135deg, #ffffff 0%, #eef3ff 100%)',
    borderRadius: '24px',
    boxShadow: '0 24px 60px rgba(15, 23, 42, 0.14)'
  }
});

HtmlBoard.text('HtmlBoard 1.0', {
  x: 160, y: 190, w: 380, h: 56,
  style: { fontSize: '34px', fontWeight: '700', color: '#1b1a18' }
});

HtmlBoard.exportPNG('hello-htmlboard', 2);
```

完整用法可在浏览器控制台调用 `HtmlBoard.describe()` 查看。

主要方法：

- **文档与画布**：`newDoc / setCanvas / setBackground / toJSON / loadJSON / info / clear`
- **元素**：`add / rect / ellipse / text / line / image / svg / html / update / setStyle / setCSS / getCSS / rename / duplicate / remove / group / ungroup / align / lock / hide / reorder / reorderTo`
- **选择与视图**：`select / selectMany / zoom / pan / uiState / setUI / guides / clearGuides / setTab / setPanel / togglePanel`
- **预设与导入**：`presets / applyPreset / importHTML / importSVG`
- **JS 绘图元素**：`js / setJS / getJS / jsRender / jsState / jsSpec`，代码在独立 Web Worker 沙箱中执行（`OffscreenCanvas`，超时 2500ms 自动终止），不接触主页面 DOM
- **历史与导出**：`undo / redo / toHTML / exportHTML / exportPNG / exportImage / toDataURL`
- **批处理**：`run([{ op, ... }])`（整批只记一步历史）与 `eval(code)`

通过 `HtmlBoard.run()` 可一次提交多条命令，支持 `add / rect / ellipse / text / line / image / svg / html / update / rename / duplicate / group / ungroup / remove / select / reorder / align / lock / hide / preset / importHTML / importSVG / js / setJS / clear / zoom / pan / guides / undo / redo / exportPNG / exportImage / exportHTML` 等 `op`。

**WebMCP 工具**：页面加载时自动向浏览器注册 11 个 `htmlboard_*` 工具——`get_state / describe / add_element / update_element / remove_element / select_elements / set_canvas / run_commands / eval / export_image / export_html`，兼容 `window.toolManager`、`document.modelContext` 与 `navigator.modelContext` 三种接口形态。可用 `HtmlBoard.webmcp.status()` 查看注册状态、`HtmlBoard.webmcp.spec()` 查看说明；浏览器不支持时静默跳过，不影响其他功能。

## 目录结构

```
.
├─ index.html            入口：舞台、顶栏、缩放条、右侧面板、弹窗容器
├─ css
│  ├─ base.css           主题变量、全局重置、按钮与表单控件
│  ├─ layout.css         顶栏、舞台、标尺、面板骨架与响应式
│  └─ components.css     元素控制框、吸附线、辅助线、弹窗、提示等组件
├─ js
│  ├─ utils.js           通用工具（DOM、颜色、深拷贝、下载、清理 HTML）
│  ├─ state.js           文档状态、历史、元素增删与编组
│  ├─ runtime.js         JS 绘图元素运行时（Web Worker + OffscreenCanvas）
│  ├─ elements.js        元素 DOM 渲染（内联样式，导出即所见）
│  ├─ canvas.js          画布渲染、选择变换、拖拽、旋转与吸附
│  ├─ rulers.js          标尺与辅助线
│  ├─ zoom.js            视图缩放与平移
│  ├─ panels.js          属性 / 图层面板
│  ├─ ai-api.js          window.HtmlBoard 编程接口与命令执行器
│  ├─ webmcp.js          标准 WebMCP 工具注册
│  ├─ raster.js          自研 DOM → Canvas 光栅化
│  ├─ exporter.js        单文件 HTML / PNG / JPG / WebP 导出
│  ├─ shortcuts.js       全局快捷键
│  ├─ app.js             装配、弹窗、导入导出绑定与示例加载
│  └─ vendor/snapdom.js  第三方 DOM 截图库（SnapDOM v3.11.1，MIT，备用）
├─ examples              示例文档 JSON
├─ LICENSE               MIT
└─ README.md
```

## 已知限制

- 图片导出使用自研 DOM → Canvas 光栅化，覆盖背景、渐变、圆角、边框、阴影、文字、图片、内联 SVG、旋转、透明度，以及 `filter`、`mix-blend-mode` 与基础 `clip-path`；伪元素、`background-image: url(...)` 等复杂 CSS 不保证还原。需要 100% 保真时请用「导出 HTML」或浏览器截图。
- 外部链接图片在导出图片时可能因跨域而空白，建议先上传为本地图片（表单会转为内联 Data URL）。
- HTML 元素与导入的 HTML 始终剥离 `<script>` 与内联事件；JS 绘图元素只能通过 API 创建，不提供界面入口。
- WebMCP 工具依赖浏览器支持；不支持的环境下自动跳过。

## 许可

本项目基于 [MIT License](LICENSE) 开源。

`js/vendor/snapdom.js` 为 [SnapDOM](https://github.com/zumerlab/snapdom) v3.11.1（MIT License），作为图片导出的备用通道随仓库分发。

## 版本说明

v1.0 是 HtmlBoard 的首个正式版本。本仓库上一代的 DoIMG 像素画布编辑器（v3.3）已归档到 `legacy/doimg-v3.3` 分支。
