# AllDe 唯一 UI 设计规范（Single Source of Truth）

AllDe 全端（主工作台、所有内置 Webview 面板、云服务器、设置类弹窗、任务工作台、用量统计、悬浮球、Web 远程界面、测试站）只允许使用**这一套统一设计系统**。历史遗留的 VS Code 原生 `2px` 尖角样式、`OC_VSC_CSS` 覆盖层、`panel.js` 内联旧样式、以及独立重复编写的 `<select>` / 滚动条 hack 均已彻底删除，严禁重新引入。

## 1. 权威样式来源（Architecture）

1. **主工作台**：`assets/resources/app/out/vs/workbench/workbench.desktop.main.css`
2. **所有 AllDe Webview 共享宿主层**：`assets/resources/app/out/vs/workbench/contrib/webview/browser/pre/index.html` 中的 `<style id="_alldeUiStyles">`（严格限定 `:root[data-allde-ui="1"]`，置于 `<meta http-equiv="Content-Security-Policy">` 之前，不影响第三方扩展 Webview）。
3. **Webview 白名单识别**：
   - `recovered/esm/027-workbench.desktop.main.js/module-4041.mjs`
   - `recovered/esm/018-sessions.desktop.main.js/module-4152.mjs`
   - 新增 AllDe 自研 Webview 面板时，**必须**将其 `viewType` 加入两处 `alldeUi` 判定正则，自动继承 `--ad-*` 令牌、暗/亮色 `color-scheme`、统一圆角自定义 `<select>`（`appearance: base-select`）、隐藏数字输入框微调箭头、无蓝框聚焦以及圆角复选框。
4. **各模块专属样式（仅写布局与业务组件，不再重复定义全局控件 hack）**：
   - 云服务器：`recovered/cloud-extension/lib/console.css`（`panel.js` 禁止内联 `<style>`）
   - 设置类弹窗（模型提供商、工具、命令、技能、插件、市场、记忆库、主题、子代理、添加上下文）：`recovered/esm/000-extension.js/module-0161.mjs` 中的 `OC_UI_CSS` 与 `recovered/shared/provider-insights-ui.mjs`
   - 任务工作台（工作、自动化、工作流、规则、团队协作、人设）：`assets/resources/app/extensions/allde/media/task-workbench/{controls,work,automation,collaboration-native}.css`
   - 悬浮球与 Web 远程：`assets/resources/app/extensions/allde/media/floatball/panel.css`、`recovered/web-remote-ui/app.css`（修改后必须运行 `node scripts/gen-web-remote-ui.cjs`）
   - 共享模块：`recovered/shared/*`（修改后必须运行 `node scripts/sync-shared.cjs`）

## 2. 核心视觉令牌（`--ad-*`）

| 维度 | 规范值 | 说明 |
|---|---|---|
| 现代 Bento 悬浮架构 | 默认开启 `workbench.experimental.modernUI: true` | 启用 `floating-panels` 悬浮圆角岛屿、`modern-ui-tabs` 胶囊页签、`modern-ui` 胶囊活动栏与内缩胶囊列表行 |
| 空间材质与亚克力浮层 | Windows 11 原生 DWM `tabbed`（Mica Alt，`allde.window.material` 可选 `tabbed`/`mica`/`none`）+ Acrylic 毛玻璃弹层 | 顶栏/底座半透承接系统壁纸色温（启用材质时不设 `frame: false` 以激活 Win32 DWM 背景合成）；菜单/命令面板/悬停框采用 `backdrop-filter: blur(22px) saturate(150%)` |
| 4 级明度纵深层级 | 暗色 `#0B0D12` → `#141720` → `#191D27` → `#272D3D`；亮色 `#E6ECF5` → `#F6F8FC` → `#FFFFFF` → `#E4EFFC` | 外壳底座、侧栏/聊天卡片、主编辑器岛屿、活跃胶囊页签四层明度拉开，配合 `--ad-bg-*` 令牌与高对比正文 |
| 环境微描边与高光 | `--ad-surface-stroke` + 岛屿顶部 `inset 0 1px 0` 高光边缘 | 卡片、输入框、内容岛屿具备立体顶部微高光与柔和投影；宏观外壳禁止悬停闪白线 |
| 悬停/聚焦描边 | `--ad-line-hover`（暗色 `rgba(255,255,255,0.14~0.15)` / 亮色 `rgba(0,0,0,0.14~0.15)`） | 仅可交互控件、AI 输入舱与卡片在悬停/聚焦时平滑提亮 |
| 细分割线 | `--ad-line-subtle`（`color-mix(in srgb, var(--vscode-foreground) 7%, transparent)`） | 仅用于区块分割，不用于组件外框 |
| 圆角体系 | `--ad-radius-s: 6px`、`--ad-radius-m: 8px`、`--ad-radius-l: 12px`；工作台令牌 `4/6/8/11/14px` | 禁止在控件与卡片上使用 `2px` 尖角；用户聊天气泡采用 `14px 14px 4px 14px` 非对称现代圆角 |
| 光学字体栈 | `"Segoe UI Variable Text", "Segoe WPC", "Segoe UI", "HarmonyOS Sans SC", "Microsoft YaHei UI"` | 全局可变字重与清晰中英混排，代码等宽优先 `Cascadia Code` / `Cascadia Mono` |
| 主题强调色 | `--ad-accent`（`var(--vscode-button-background)` / `var(--vscode-textLink-foreground)`） | 仅用于主 CTA 按钮、选中竖条、胶囊活动栏激活态与活跃页签 |
| 聚焦反馈 | 禁用蓝色 `:focus` / `outline: 1px solid var(--vscode-focusBorder)` | 键盘 `:focus-visible` 统一使用 `--ad-line-hover` |
| 物理阻尼动效 | `--ad-ease: 140ms cubic-bezier(0.2, 0, 0, 1)`，浮层 `--ad-ease-flyout: 160ms cubic-bezier(0.16, 1, 0.3, 1)` | 按钮按下采用合成层微弹簧缩放（`scale(0.968)` / Webview `scale(0.97)`，严禁移动虚拟列表行），面板与页签切换具备 `175ms~180ms` 平滑滑入动效（`alldePaneGlideIn` / `alldeWvPaneIn`），默认开启列表与编辑器惯性平滑滚动 |

## 3. 严禁重新引入的历史错误写法（红线）

- **禁止**在次按钮、幽灵按钮、输入框或通用按钮上使用 `var(--vscode-button-border)`（在 Dark 2026 主题下该变量为亮蓝色 `#297AA0`，会导致中性按钮外围出现刺眼蓝框）。
- **禁止**在业务 CSS 中重复编写 `@supports (appearance: base-select)`、`input[type=number]::-webkit-inner-spin-button` 或 `::-webkit-scrollbar`（统一由宿主 `_alldeUiStyles` 或浏览器原生负责）。
- **禁止**重新引入 `OC_VSC_CSS`、`oc-unified-ui-v1`、`panel.js` 内联 `<style>` 或已退役的 `workspace-hub.html` / `workspace-hub.css`。
- **禁止**在 UI 按钮、输入框、下拉框、卡片上写 `border-radius: 2px`。
- **禁止**在 SVG 内创建 `<title>` 子元素（`svg('title')`、`createElementNS(..., 'title')`、`<g><title>...</title>`）或在 Shadow DOM 中直接赋原生 `.title =`（两者都会触发 Win32 0px 白边黑框原生提示；统一改为 `data-ad-tip` + `aria-label`，并由宿主 Fluent Tooltip 拦截器自动兜底）。
- **禁止**在 Webview、Web 远程、测试站与桌面控制层直接调用浏览器原生 `alert()` / `confirm()` / `prompt()`（统一使用 12px 圆角 Fluent 主题模态弹窗）。
- **禁止**写死无法跟随浅色/深色主题的固定背景色（独立外部页如测试站除外，但须与 Dark 2026 保持同一中性灰阶与 `#297aa0` 强调色）。

## 4. 验证门禁

每次涉及 UI 的修改后，必须运行并通过：

```powershell
npm run test:ui-system
```
