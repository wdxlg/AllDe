// hark-winctl v2 (Skydive Engine): AllDe 新一代原生 Windows 桌面感知、引导与低延迟操控工具集。
// 底层是随扩展发布的 runtime/winctl/allde-winctl.exe（源码 vendor/allde-winctl，C#/.NET Framework 4.x，JSON 行协议走 stdin/stdout）。
// 与 see_now 一样登记在文件工具表（module-0030）里，编辑器原生对话与 Bridge 共用同一套定义、门禁与权限类别。
// v2.1 精简为 9 个高能力工具（由旧 14 个碎片工具升级合并而来）：
//   查看/引导/就地确认（screen 权限，只读不抢鼠标）：desktop_see / desktop_inspect / desktop_guide / desktop_prompt / desktop_wait
//   操控（desktop 权限）：desktop_act / desktop_uia / desktop_send_text / desktop_app
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const WINDOW_PARAM = { type: 'string', description: '目标窗口："hwnd:<id>"（来自 desktop_inspect view="windows" 或 desktop_see）、标题或进程名的一部分；不填 = 当前前台窗口。' };
const TARGET_PARAM = { type: 'string', description: '控件：上一次 desktop_see / desktop_inspect 的标签（如 12 或 "#12"），或控件名字。' };
const ALLOW_SELF_PARAM = { type: 'boolean', description: '允许操作 AllDe 自己的窗口（默认拒绝；仅在用户明确要求时设为 true）。' };
const POINT_X = { type: 'integer', description: '屏幕 X（物理像素）。' };
const POINT_Y = { type: 'integer', description: '屏幕 Y（物理像素）。' };
const GATE_NOTE = '用户键鼠活动时自动礼让 0.2s；双击 Esc、Ctrl+Shift+Alt+Backspace 或物理移鼠抢占将立即返回 USER_INTERRUPTED / CONTROL_OFF，切勿自动重试。';

function tool(name, title, description, properties, required, annotations) {
  return {
    name,
    title,
    description,
    inputSchema: { type: 'object', properties, ...(required?.length ? { required } : {}), additionalProperties: false },
    annotations: { title, readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false, ...annotations }
  };
}

const ACT_STEP_SCHEMA = {
  type: 'object',
  description: '单个动作步骤，按 op 决定所需字段。',
  properties: {
    op: {
      type: 'string',
      enum: ['click', 'click_text', 'double_click', 'right_click', 'move', 'drag', 'scroll', 'type', 'send_text', 'shortcut', 'uia', 'app', 'wait', 'sleep', 'guide'],
      description: '动作类型：click（坐标/控件#n/OCR文字）/ double_click / right_click / click_text（按OCR文字点击）/ move / drag / scroll / type / send_text（私有剪贴板安全发送）/ shortcut / uia（后台控件操作）/ app / wait / sleep / guide。'
    },
    window: WINDOW_PARAM,
    target: TARGET_PARAM,
    automation_id: { type: 'string', description: 'UIA 控件的 AutomationId。' },
    x: POINT_X,
    y: POINT_Y,
    from: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' }, description: 'drag 起点 [x, y]；省略则从当前光标位置开始。' },
    points: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' } }, description: 'click 依次点多个 [x, y]（可配合 modifiers=["ctrl"] 多选）。' },
    button: { type: 'string', enum: ['left', 'right', 'middle'] },
    clicks: { type: 'integer', minimum: 1, maximum: 3 },
    modifiers: { type: 'array', items: { type: 'string', enum: ['ctrl', 'shift', 'alt', 'win'] } },
    text: { type: 'string', description: 'click/click_text 要点的文字；type/send_text 要输入的文字；wait text_exists 要等的文字。' },
    occurrence: { type: 'integer', minimum: 1, description: 'click_text 多处匹配时指定第几处（从上到下 1 开始）。' },
    lang: { type: 'string', description: 'OCR 语言，默认 zh-Hans-CN。' },
    clear: { type: 'boolean', description: 'type / send_text 前先全选清空。' },
    press_enter: { type: 'boolean', description: 'type 完成后按回车。' },
    caret_position: { type: 'string', enum: ['start', 'idle', 'end'] },
    edits: { type: 'array', minItems: 1, maxItems: 50, items: { type: 'array', minItems: 3, maxItems: 3 }, description: 'type 批量改多处：[[x, y, text], …]。' },
    submit: { type: 'boolean', description: 'send_text 回读核对一致后是否提交。' },
    submit_key: { type: 'string', enum: ['enter', 'ctrl+enter', 'shift+enter', 'alt+s'] },
    submit_unverified: { type: 'boolean' },
    restore_focus: { type: 'boolean' },
    keys: { type: 'string', description: 'shortcut 按键组合，如 "ctrl+l"、"alt+tab"、"enter"、"f5"。' },
    repeat: { type: 'integer', minimum: 1, maximum: 50 },
    direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
    amount: { type: 'integer', minimum: 1, maximum: 30 },
    duration_ms: { type: 'integer', minimum: 50, maximum: 15000 },
    action: { type: 'string', description: 'uia 动作（invoke/set_value/toggle/select/expand/collapse/scroll/scroll_into_view/focus）或 guide 动作（show/clear）。' },
    value: { type: 'string', description: 'uia set_value 的值。' },
    mode: { type: 'string', description: 'app 模式（launch/launch_executable/switch/resize/minimize/maximize/restore/close/clipboard_get/clipboard_set）。' },
    name: { type: 'string' },
    executable: { type: 'string' },
    args: { type: 'array', items: { type: 'string' } },
    cwd: { type: 'string' },
    width: { type: 'integer', minimum: 10 },
    height: { type: 'integer', minimum: 10 },
    condition: { type: 'string', enum: ['window_exists', 'window_gone', 'foreground', 'text_exists', 'element_exists', 'element_enabled', 'focused', 'user_idle', 'screen_change', 'screen_stable'] },
    ocr: { type: 'boolean' },
    seconds: { type: 'number', minimum: 0, maximum: 60 },
    ms: { type: 'integer', minimum: 0, maximum: 30000 },
    timeout: { type: 'number', minimum: 0.1, maximum: 120 },
    threshold: { type: 'number', minimum: 0.2, maximum: 100 },
    stable_ms: { type: 'integer', minimum: 150, maximum: 15000 },
    type: { type: 'string', enum: ['box', 'arrow', 'spotlight', 'banner'] },
    label: { type: 'string' },
    title: { type: 'string' },
    step: { type: 'integer', minimum: 0, maximum: 99 },
    color: { type: 'string', enum: ['blue', 'green', 'amber', 'red'] },
    allow_self: ALLOW_SELF_PARAM
  },
  required: ['op'],
  additionalProperties: false
};

const GUIDE_ITEM_SCHEMA = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['box', 'arrow', 'spotlight', 'banner'], description: '标注类型：box（高亮框）、arrow（指向箭头）、spotlight（聚光圆环）、banner（顶部/底部步骤提示卡）。默认 box。' },
    window: WINDOW_PARAM,
    target: TARGET_PARAM,
    automation_id: { type: 'string' },
    x: POINT_X,
    y: POINT_Y,
    width: { type: 'integer', minimum: 10, maximum: 10000 },
    height: { type: 'integer', minimum: 10, maximum: 10000 },
    from: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' }, description: 'arrow 起点 [x, y]。' },
    to: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' }, description: 'arrow 终点 [x, y]（给 target 时自动指向控件中心）。' },
    radius: { type: 'integer', minimum: 10, maximum: 200, description: 'spotlight 半径，默认 28。' },
    title: { type: 'string', description: 'banner 标题，如 "第 1 步"。' },
    label: { type: 'string', description: '气泡或卡片提示文字，如 "点击这里导出"。' },
    step: { type: 'integer', minimum: 0, maximum: 99, description: '步骤序号圆标（1, 2, 3…）。' },
    color: { type: 'string', enum: ['blue', 'green', 'amber', 'red'], description: '强调色，默认 blue。' },
    position: { type: 'string', enum: ['top', 'bottom'], description: 'banner 位置，默认 top。' }
  },
  additionalProperties: false
};

export const DESKTOP_TOOL_DEFINITIONS = Object.freeze([
  // ---------------- 查看与引导（screen 权限，只读不抢鼠标） ----------------
  tool('desktop_see', '实时看屏与控件标注',
    '毫秒级截取屏幕、区域或单窗口（PrintWindow 穿透遮挡）并支持 Set-of-Mark 标注：annotate="controls" 标 UIA #1/#2… 并缓存快照供 target="#n" 点击；"ocr" 标离线 OCR O1/O2…（自绘/游戏/微信）；"grid" 像素网格；"none" 原图。连续录屏/视频请用 see_now。',
    {
      window: WINDOW_PARAM,
      monitor: { type: 'string', description: '显示器："primary"（默认）、"all" 或索引 "0"/"1"。指定 window 或 region 时忽略。' },
      region: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'integer' }, description: '物理像素区域 [x, y, width, height]。' },
      annotate: { type: 'string', enum: ['none', 'controls', 'ocr', 'grid'], description: 'Set-of-Mark 标注模式；传了 window 时默认 controls，否则默认 none。' },
      query: { type: 'string', description: 'annotate="controls"/"ocr" 时按关键词过滤只标注匹配项，大幅减少遮挡。' },
      max_labels: { type: 'integer', minimum: 1, maximum: 300, description: '最多标注多少个标签，默认 80。' },
      max_width: { type: 'integer', minimum: 320, maximum: 2560, description: '输出图像最大宽度，默认 1280。' },
      quality: { type: 'integer', minimum: 30, maximum: 95, description: 'JPEG 质量，默认 76。' },
      cursor: { type: 'boolean', description: '是否绘制当前鼠标光标，默认 true。' },
      diff_from_last: { type: 'boolean', description: '是否计算与上次同区域截图的变化百分比，默认 true。' },
      include_windows: { type: 'boolean', description: '文字结果中顺带列出前 10 个可见顶层窗口。' },
      include_status: { type: 'boolean', description: '文字结果中顺带附带 AI 控制开关、光标与用户静止状态。' },
      lang: { type: 'string', description: 'OCR 语言，默认 zh-Hans-CN。' },
      timeout: { type: 'integer', minimum: 2, maximum: 30, description: 'UIA 遍历超时秒数，默认 10。' }
    }, [], { readOnlyHint: true, idempotentHint: true }),

  tool('desktop_inspect', '读取窗口与状态',
    '免图像 token 读取桌面结构：view="controls"（默认，列 UIA 控件与 #n 标签，支持 query 过滤）、"windows"（顶层窗口/hwnd/前台）、"status"（控制开关/DPI/光标）、"text"、"tree"、"ocr"（离线 OCR 文字与坐标）。需看画面时用 desktop_see。',
    {
      view: { type: 'string', enum: ['controls', 'text', 'tree', 'ocr', 'windows', 'status'], description: '默认 controls。' },
      window: WINDOW_PARAM,
      query: { type: 'string', description: '过滤关键词：windows 按标题/进程名过滤；controls/ocr 只返回匹配项。' },
      include_minimized: { type: 'boolean', description: 'view="windows" 是否包含最小化窗口，默认 true。' },
      max_controls: { type: 'integer', minimum: 1, maximum: 1000, description: 'controls 最多列出几个，默认 150。' },
      include_disabled: { type: 'boolean', description: 'controls 是否包含禁用控件，默认 true。' },
      max_chars: { type: 'integer', minimum: 200, maximum: 20000, description: 'text / ocr 最多返回字数，默认 3500。' },
      max_nodes: { type: 'integer', minimum: 10, maximum: 5000, description: 'tree 最多节点数，默认 400。' },
      depth: { type: 'integer', minimum: 1, maximum: 60, description: 'tree 最大深度，默认 12。' },
      lang: { type: 'string', description: 'ocr 语言，默认 zh-Hans-CN。' },
      timeout: { type: 'number', minimum: 1, maximum: 60, description: '秒，默认 15。' }
    }, [], { readOnlyHint: true, idempotentHint: true }),

  tool('desktop_guide', '屏幕视觉引导标注',
    '在用户屏幕绘制鼠标穿透、不抢焦点、不入截图的引导层（box 高亮框 / arrow 箭头 / spotlight 聚光环 / banner 横幅；支持 window + target 自动贴合控件，双击 Esc 或到期自动清除）。',
    {
      action: { type: 'string', enum: ['show', 'clear'], description: 'show 显示标注（会替换旧标注），clear 立即清除。默认 show。' },
      window: WINDOW_PARAM,
      duration_ms: { type: 'integer', minimum: 0, maximum: 60000, description: '自动消失毫秒数，默认 10000；0 表示持续显示直到 clear 或用户连按 Esc。' },
      items: { type: 'array', minItems: 1, maxItems: 20, items: GUIDE_ITEM_SCHEMA, description: '要同时显示的标注列表。' },
      type: { type: 'string', enum: ['box', 'arrow', 'spotlight', 'banner'], description: '单条快捷模式：不传 items 时直接描述一个标注。' },
      target: TARGET_PARAM,
      automation_id: { type: 'string' },
      x: POINT_X, y: POINT_Y,
      width: { type: 'integer', minimum: 10, maximum: 10000 },
      height: { type: 'integer', minimum: 10, maximum: 10000 },
      from: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' } },
      to: { type: 'array', minItems: 2, maxItems: 2, items: { type: 'integer' } },
      radius: { type: 'integer', minimum: 10, maximum: 200 },
      title: { type: 'string' },
      label: { type: 'string' },
      step: { type: 'integer', minimum: 0, maximum: 99 },
      color: { type: 'string', enum: ['blue', 'green', 'amber', 'red'] },
      position: { type: 'string', enum: ['top', 'bottom'] }
    }, [], { readOnlyHint: true }),

  tool('desktop_prompt', '就地确认与反问浮窗',
    '桌面高风险操作（付款/删除/外发/未保存关闭）确认或多目标歧义反问卡：在目标控件/坐标旁弹出不抢焦点的交互浮窗并同步显示于悬浮球面板，任一端或语音作答即返回结果。',
    {
      kind: { type: 'string', enum: ['confirm', 'ask'], description: 'confirm = 风险操作确认；ask = 歧义反问/多选一。默认 confirm。' },
      risk: { type: 'string', enum: ['low', 'medium', 'high'], description: '风险等级：high 显示醒目红色警示，medium 琥珀色，low 蓝色。' },
      title: { type: 'string', description: '简明标题或问题（如 "确认永久删除这 3 个文件？" 或 "检测到两个同名窗口，操作哪一个？"）。' },
      message: { type: 'string', description: '补充说明或评估依据（1～2 句简短说明）。' },
      options: {
        type: 'array',
        minItems: 1,
        maxItems: 6,
        items: {
          type: 'object',
          properties: {
            id: { type: 'string', description: '选项标识，如 "confirm" / "cancel" / "opt_1"。' },
            label: { type: 'string', description: '按钮显示文字，如 "确认删除" / "取消"。' },
            style: { type: 'string', enum: ['primary', 'danger', 'secondary'], description: '按钮样式：primary 蓝色主操作，danger 红色高危操作，secondary 次要按钮。' }
          },
          required: ['label'],
          additionalProperties: false
        },
        description: '供用户一键点击的选项列表；省略时 confirm 默认生成 [继续/确认执行, 取消]，ask 默认生成 [是, 否]。'
      },
      window: WINDOW_PARAM,
      target: TARGET_PARAM,
      automation_id: { type: 'string', description: '目标控件 AutomationId（用于把浮窗精准贴靠在对应按钮旁）。' },
      target_label: { type: 'string', description: '目标简短名称（显示在浮窗徽标旁）。' },
      x: POINT_X,
      y: POINT_Y,
      width: { type: 'integer', minimum: 8, maximum: 4000 },
      height: { type: 'integer', minimum: 8, maximum: 4000 },
      region: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'integer' }, description: '目标区域 [x, y, width, height]。' },
      timeout_sec: { type: 'integer', minimum: 3, maximum: 600, description: '等待用户选择超时秒数，默认 120。' }
    }, ['title'], { readOnlyHint: true }),

  tool('desktop_wait', '智能等待界面与画面变化',
    '工具内毫秒级轮询等待（避免循环调用）：传 seconds 纯等待，或传 condition 等待 window_exists / window_gone / foreground / text_exists / element_exists / element_enabled / focused / user_idle / screen_change / screen_stable。',
    {
      seconds: { type: 'number', minimum: 0, maximum: 60 },
      condition: { type: 'string', enum: ['window_exists', 'window_gone', 'foreground', 'text_exists', 'element_exists', 'element_enabled', 'focused', 'user_idle', 'screen_change', 'screen_stable'] },
      window: WINDOW_PARAM, text: { type: 'string' }, target: TARGET_PARAM, automation_id: { type: 'string' },
      monitor: { type: 'string', description: 'screen_change / screen_stable 监控显示器。' },
      region: { type: 'array', minItems: 4, maxItems: 4, items: { type: 'integer' }, description: 'screen_change / screen_stable 监控物理像素区域 [x, y, w, h]。' },
      threshold: { type: 'number', minimum: 0.2, maximum: 100, description: '画面变化阈值百分比，默认 1.5。' },
      stable_ms: { type: 'integer', minimum: 150, maximum: 15000, description: 'screen_stable 持续静止毫秒数，默认 600。' },
      ocr: { type: 'boolean' }, lang: { type: 'string' },
      timeout: { type: 'number', minimum: 0.1, maximum: 120 }, interval: { type: 'number', minimum: 0.1, maximum: 5 }
    }, [], { readOnlyHint: true, idempotentHint: true }),

  // ---------------- 桌面操控（desktop 权限） ----------------
  tool('desktop_act', '低延迟复合桌面操作',
    '单次调用顺序执行 1～30 个桌面动作（click / double_click / right_click / click_text / move / drag / scroll / type / send_text / shortcut / uia / app / wait / sleep / guide）；优先合并连续步骤并设 after_see="controls"|"ocr"|"clean" 一轮闭环回传操作后截图。' + GATE_NOTE,
    {
      steps: { type: 'array', minItems: 1, maxItems: 30, items: ACT_STEP_SCHEMA, description: '按顺序执行的动作列表。例：[{op:"app",mode:"switch"},{op:"shortcut",keys:"ctrl+l"},{op:"type",text:"https://...",press_enter:true},{op:"wait",condition:"screen_change"}]。' },
      window: WINDOW_PARAM,
      after_see: { type: 'string', enum: ['none', 'controls', 'ocr', 'grid', 'clean'], description: '执行完毕并稳定后是否自动附带一张截图反馈（controls/ocr 会同步叠加 Set-of-Mark 编号），默认 none。' },
      settle_ms: { type: 'integer', minimum: 0, maximum: 5000, description: 'after_see 截图前等待界面稳定的毫秒数，默认 60。' },
      step_delay_ms: { type: 'integer', minimum: 0, maximum: 5000, description: '相邻步骤间默认间隔毫秒数，默认 10。' },
      interrupt_on_user: { type: 'boolean', description: '步骤间检测到用户物理键鼠操作或大幅移鼠（>28px）时立刻中断并交还控制权，默认 true。' },
      max_width: { type: 'integer', minimum: 320, maximum: 2560, description: 'after_see 图像最大宽度，默认 1280。' },
      quality: { type: 'integer', minimum: 30, maximum: 95, description: 'after_see JPEG 质量，默认 76。' },
      lang: { type: 'string', description: 'OCR 语言，默认 zh-Hans-CN。' },
      allow_self: ALLOW_SELF_PARAM
    }, ['steps'], { destructiveHint: true }),

  tool('desktop_uia', '后台控件操作（不动鼠标）',
    '通过 UI Automation 后台操作控件（不动鼠标不抢焦点）：invoke / set_value / toggle / select / expand / collapse / scroll / scroll_into_view / focus；target 传 #n 标签或控件名。',
    {
      action: { type: 'string', enum: ['invoke', 'set_value', 'toggle', 'select', 'expand', 'collapse', 'scroll', 'scroll_into_view', 'focus'] },
      window: WINDOW_PARAM, target: TARGET_PARAM,
      automation_id: { type: 'string', description: '控件的 AutomationId。' },
      value: { type: 'string', description: 'set_value 的值。' },
      direction: { type: 'string', enum: ['up', 'down', 'left', 'right'], description: 'scroll 方向，默认 down。' },
      amount: { type: 'string', enum: ['line', 'page'], description: 'scroll 幅度，默认 line。' },
      timeout: { type: 'number', minimum: 1, maximum: 30, description: '秒，默认 6。' },
      allow_self: ALLOW_SELF_PARAM
    }, ['action'], { destructiveHint: true }),

  tool('desktop_send_text', '安全发送文字到窗口',
    '经私有剪贴板安全粘贴整段文字（不污染 Win+V，自动恢复原剪贴板）并在 UIA 回读一致后按 submit_key 提交；PASTE_UNVERIFIED 表示未提交需看屏核对，SUBMITTED 后切勿重发。' + GATE_NOTE,
    {
      text: { type: 'string', minLength: 1 }, window: WINDOW_PARAM, target: TARGET_PARAM,
      clear: { type: 'boolean' }, submit: { type: 'boolean' },
      submit_key: { type: 'string', enum: ['enter', 'ctrl+enter', 'shift+enter', 'alt+s'], description: '默认 enter。' },
      submit_unverified: { type: 'boolean', description: '回读无法确认时仍然提交（默认 false）。' },
      restore_focus: { type: 'boolean', description: '完成后把焦点还给原来的前台窗口。' },
      allow_self: ALLOW_SELF_PARAM
    }, ['text'], { destructiveHint: true, openWorldHint: true }),

  tool('desktop_app', '应用、窗口与剪贴板',
    '启动应用、管理窗口或读写剪贴板：launch（应用名）/ launch_executable / switch / resize / minimize / maximize / restore / close（WM_CLOSE）/ clipboard_get / clipboard_set。' + GATE_NOTE,
    {
      mode: { type: 'string', enum: ['launch', 'launch_executable', 'switch', 'resize', 'minimize', 'maximize', 'restore', 'close', 'clipboard_get', 'clipboard_set'] },
      name: { type: 'string', description: 'launch：应用名；窗口模式可代替 window。' }, window: WINDOW_PARAM,
      executable: { type: 'string' }, args: { type: 'array', items: { type: 'string' } }, cwd: { type: 'string' },
      x: { type: 'integer' }, y: { type: 'integer' }, width: { type: 'integer', minimum: 50 }, height: { type: 'integer', minimum: 50 },
      text: { type: 'string', description: 'clipboard_set 写入的文字。' },
      max_chars: { type: 'integer', minimum: 100, maximum: 200000, description: 'clipboard_get 最多返回字数。' },
      allow_self: ALLOW_SELF_PARAM
    }, ['mode'], { destructiveHint: true })
]);

export const DESKTOP_TOOL_NAMES = Object.freeze(DESKTOP_TOOL_DEFINITIONS.map(item => item.name));
// 只读/视觉引导工具（不改变桌面、不抢鼠标）：权限归入「屏幕查看」；其余归入「桌面控制」
export const DESKTOP_READ_TOOL_NAMES = Object.freeze(['desktop_see', 'desktop_inspect', 'desktop_guide', 'desktop_prompt', 'desktop_wait']);
export const DESKTOP_ACT_TOOL_NAMES = Object.freeze(DESKTOP_TOOL_NAMES.filter(name => !DESKTOP_READ_TOOL_NAMES.includes(name)));
// 旧工具名 → v2 新工具名（用于迁移与说明）
export const DESKTOP_LEGACY_TOOL_MAP = Object.freeze({
  ControlStatus: 'desktop_inspect(view="status")', DisplayInventory: 'desktop_inspect(view="status")',
  ListWindows: 'desktop_inspect(view="windows")', InspectWindow: 'desktop_inspect',
  desktop_status: 'desktop_inspect(view="status")', desktop_windows: 'desktop_inspect(view="windows")',
  desktop_click: 'desktop_act(op="click")', desktop_click_text: 'desktop_act(op="click_text")',
  desktop_type: 'desktop_act(op="type")', desktop_scroll: 'desktop_act(op="scroll")',
  desktop_move: 'desktop_act(op="move"|"drag")', desktop_shortcut: 'desktop_act(op="shortcut")',
  desktop_clipboard: 'desktop_app(mode="clipboard_get"|"clipboard_set")',
  UiaAction: 'desktop_uia', ClickText: 'desktop_act(op="click_text")', SendToWindow: 'desktop_send_text',
  Click: 'desktop_act(op="click")', MultiSelect: 'desktop_act(op="click")', Type: 'desktop_act(op="type")',
  MultiEdit: 'desktop_act(op="type")', Scroll: 'desktop_act(op="scroll")', Move: 'desktop_act(op="move")',
  Shortcut: 'desktop_act(op="shortcut")', App: 'desktop_app', Clipboard: 'desktop_app', Wait: 'desktop_wait', WaitFor: 'desktop_wait',
  PowerShell: 'run_command', FileSystem: 'read_files / apply_patch', Process: 'run_command', Registry: 'run_command',
  Scrape: 'browser_open', Screenshot: 'desktop_see', Snapshot: 'desktop_see(annotate="controls")', Notification: 'send_notification'
});
export const DESKTOP_ROUTING_NOTE = '【Skydive 桌面操控】看屏定位优先用 desktop_see（传 window 默认 annotate="controls" 标 #n；自绘/游戏用 "ocr"/"grid"；动态视频用 see_now；纯查窗口/文字用 desktop_inspect 省 token）。连续操作合并进单次 desktop_act(steps, after_see) 一轮闭环；后台点标准控件用 desktop_uia；长文本输入用 desktop_send_text；只教不点用 desktop_guide；付款/删除/外发等高危或歧义选择必调 desktop_prompt 让用户拍板。';

export function isDesktopToolName(name) {
  return DESKTOP_TOOL_NAMES.includes(name);
}

// ---------------------------------------------------------------- 助手进程
let configuredExe;
let controlEnabled = true;
let hotWatchState = null;
let client;
const activePrompts = new Map();
const promptListeners = new Set();

function notifyPromptListeners() {
  const snapshot = Array.from(activePrompts.values());
  for (const fn of promptListeners) {
    try { fn(snapshot); } catch {}
  }
}

/** 扩展激活时告知扩展目录，用来定位 runtime/winctl/allde-winctl.exe。 */
export function configureDesktopControl({ extensionPath } = {}) {
  if (extensionPath) configuredExe = path.join(extensionPath, 'runtime', 'winctl', 'allde-winctl.exe');
}

export function desktopControlExecutable() {
  const candidates = [process.env.ALLDE_WINCTL_EXE, configuredExe];
  // 打包后本模块位于 extensions/allde/dist/extension.js
  if (typeof __dirname === 'string') candidates.push(path.join(__dirname, '..', 'runtime', 'winctl', 'allde-winctl.exe'));
  for (const item of candidates) if (item && fs.existsSync(item)) return item;
  return undefined;
}

class WinctlClient {
  constructor(exe) {
    this.exe = exe;
    this.nextId = 1;
    this.pending = new Map();
    this.chunks = [];
    this.idleTimer = undefined;
    this.ready = new Promise((resolve, reject) => { this.readyResolve = resolve; this.readyReject = reject; });
    const hostExe = path.basename(process.execPath || '');
    const env = { ...process.env, ALLDE_WINCTL_HOST_EXE: /^node(\.exe)?$/i.test(hostExe) ? '' : hostExe };
    delete env.ELECTRON_RUN_AS_NODE;
    this.child = spawn(exe, ['--enabled', controlEnabled ? '1' : '0'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, env });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', chunk => this.onData(chunk));
    this.child.stderr.on('data', () => {});
    this.child.on('error', error => this.fail(error));
    this.child.on('exit', code => this.fail(new Error('桌面控制助手已退出（' + code + '）')));
    this.readyTimer = setTimeout(() => this.fail(new Error('桌面控制助手 10 秒内没有就绪')), 10000);
  }

  onData(chunk) {
    let nl = chunk.indexOf('\n');
    if (nl < 0) {
      this.chunks.push(chunk);
      return;
    }
    let data = this.chunks.length ? (this.chunks.push(chunk), this.chunks.join('')) : chunk;
    this.chunks.length = 0;
    let start = 0;
    let index;
    while ((index = data.indexOf('\n', start)) >= 0) {
      const line = data.slice(start, index).trim();
      start = index + 1;
      if (!line) continue;
      let message;
      try { message = JSON.parse(line); } catch { continue; }
      if (message.event === 'ready') { clearTimeout(this.readyTimer); this.readyResolve(message); continue; }
      if (message.event === 'control') { controlEnabled = message.enabled !== false; continue; }
      if (message.event === 'prompt_open' && message.prompt?.id) {
        activePrompts.set(String(message.prompt.id), message.prompt);
        notifyPromptListeners();
        continue;
      }
      if (message.event === 'prompt_closed' && message.id) {
        activePrompts.delete(String(message.id));
        notifyPromptListeners();
        continue;
      }
      const entry = this.pending.get(message.id);
      if (!entry) continue;
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      entry.resolve(message);
    }
    if (start < data.length) this.chunks.push(data.slice(start));
  }

  fail(error) {
    clearTimeout(this.readyTimer);
    if (client === this) client = undefined;
    if (activePrompts.size) { activePrompts.clear(); notifyPromptListeners(); }
    this.readyReject(error);
    for (const entry of this.pending.values()) { clearTimeout(entry.timer); entry.reject(error); }
    this.pending.clear();
    clearTimeout(this.idleTimer);
    try { this.child.kill(); } catch {}
  }

  async call(cmd, args, timeoutMs, signal) {
    await this.ready;
    clearTimeout(this.idleTimer);
    const id = this.nextId++;
    const request = { ...args, id, cmd };
    return new Promise((resolve, reject) => {
      const done = () => { signal?.removeEventListener?.('abort', onAbort); this.armIdle(); };
      const onAbort = () => {
        if (!this.pending.has(id)) return;
        clearTimeout(this.pending.get(id).timer);
        this.pending.delete(id);
        done();
        reject(Object.assign(new Error('已取消'), { code: 'CANCELLED' }));
      };
      const timer = setTimeout(() => {
        this.pending.delete(id);
        done();
        reject(Object.assign(new Error('桌面控制助手 ' + Math.round(timeoutMs / 1000) + ' 秒内没有回应'), { code: 'TIMEOUT' }));
      }, timeoutMs);
      this.pending.set(id, { timer, resolve: value => { done(); resolve(value); }, reject: error => { done(); reject(error); } });
      if (signal?.aborted) return onAbort();
      signal?.addEventListener?.('abort', onAbort, { once: true });
      this.child.stdin.write(JSON.stringify(request) + '\n');
    });
  }

  // 闲置 30 分钟后退出（下次调用自动重启，开关状态会带过去；实时热帧监控开启时不退出）
  armIdle() {
    clearTimeout(this.idleTimer);
    if (this.pending.size || hotWatchState?.enabled) return;
    this.idleTimer = setTimeout(() => this.close(), 30 * 60 * 1000);
    this.idleTimer.unref?.();
  }

  close() {
    if (client === this) client = undefined;
    try { this.child.stdin.end(JSON.stringify({ cmd: 'shutdown' }) + '\n'); } catch {}
    setTimeout(() => { try { this.child.kill(); } catch {} }, 3000).unref?.();
  }
}

function getClient() {
  if (client) return client;
  const exe = desktopControlExecutable();
  if (!exe) {
    const error = new Error('找不到桌面控制助手 runtime/winctl/allde-winctl.exe（安装不完整，或源码未编译：node vendor/allde-winctl/build.cjs）。');
    error.code = 'WINCTL_MISSING';
    throw error;
  }
  client = new WinctlClient(exe);
  if (hotWatchState?.enabled) {
    void client.call('desktop_hot_watch', hotWatchState, 8000).catch(() => {});
  }
  return client;
}

export function shutdownDesktopControl() {
  client?.close();
}

function timeoutFor(name, args) {
  if (name === 'desktop_wait') return (Math.max(Number(args.timeout) || 10, Number(args.seconds) || 0) + 15) * 1000;
  if (name === 'desktop_prompt') return ((Number(args.timeout_sec) || 120) + 15) * 1000;
  if (name === 'desktop_guide') return 20000;
  if (name === 'desktop_see') return ((Number(args.timeout) || 10) + 30) * 1000;
  if (name === 'desktop_inspect') return ((Number(args.timeout) || 15) + 20) * 1000;
  if (name === 'desktop_act') return 180000;
  // 输入类工具可能要等用户静止（最多 60 秒）
  return 150000;
}

function errorResult(code, message) {
  const text = ['=== DESKTOP BEGIN ===', 'status: error', 'error_code: ' + code, 'message: ' + String(message).replace(/[\r\n]+/g, ' '), '=== DESKTOP END ==='].join('\n');
  return { text, structuredContent: { status: 'error', error_code: code, message: String(message) }, isError: true };
}

/** 执行一个桌面工具；返回 { text, structuredContent, content?, isError }（支持多模态图像返回）。 */
export async function invokeDesktopTool(name, args = {}, context = {}) {
  if (!isDesktopToolName(name)) return errorResult('UNKNOWN_TOOL', '未知桌面工具：' + name);
  if (process.platform !== 'win32') return errorResult('UNSUPPORTED_PLATFORM', '桌面控制工具只支持 Windows 10/11。');
  let reply;
  try {
    const helper = getClient();
    reply = await helper.call(name, args && typeof args === 'object' ? args : {}, timeoutFor(name, args || {}), context.signal);
  } catch (error) {
    return errorResult(error?.code || 'WINCTL_FAILED', error?.message || String(error));
  }
  if (reply.ok) {
    const text = String(reply.text ?? '');
    const rawData = reply.data && typeof reply.data === 'object' ? reply.data : undefined;
    if (rawData && typeof rawData.image_base64 === 'string' && rawData.image_base64.length > 0) {
      const { image_base64: imageBase64, mime_type: mimeType, ...metadata } = rawData;
      const content = [
        { type: 'text', text },
        { type: 'image', data: imageBase64, mimeType: mimeType || 'image/jpeg' }
      ];
      return { text, structuredContent: { status: 'ok', data: metadata }, content };
    }
    return { text, structuredContent: { status: 'ok', ...(rawData ? { data: rawData } : {}) } };
  }
  const code = reply.code || 'FAILED';
  return { text: String(reply.text || code), structuredContent: { status: 'error', error_code: code, message: String(reply.text || '') }, isError: true };
}

/** 扩展侧切换 AI 桌面控制开关（与 Ctrl+Shift+Alt+Backspace / 连按 Esc 相同）。 */
export async function setDesktopControlEnabled(enabled) {
  controlEnabled = Boolean(enabled);
  if (!client) return controlEnabled;
  await client.call('set_enabled', { enabled: controlEnabled, source: 'extension' }, 10000);
  return controlEnabled;
}

export function desktopControlEnabled() {
  return controlEnabled;
}

/** 获取当前正在等待用户选择的双端同步桌面确认/反问浮窗列表。 */
export function getActiveDesktopPrompts() {
  return Array.from(activePrompts.values());
}

/** 订阅桌面确认/反问浮窗变化。 */
export function onDesktopPromptsChanged(listener) {
  if (typeof listener !== 'function') return { dispose() {} };
  promptListeners.add(listener);
  return { dispose() { promptListeners.delete(listener); } };
}

/** 从悬浮球对话面板或语音识别结果同步回答/关闭屏幕确认浮窗。 */
export async function resolveDesktopPrompt({ promptId = '', optionId = '', customText = '', cancelled = false, source = 'panel' } = {}) {
  if (process.platform !== 'win32' || !client) return { ok: false };
  try {
    const reply = await client.call('desktop_prompt_resolve', {
      prompt_id: String(promptId || ''),
      ...(optionId ? { option_id: String(optionId) } : {}),
      ...(customText ? { custom_text: String(customText) } : {}),
      cancelled: Boolean(cancelled),
      source: String(source || 'panel')
    }, 8000);
    return { ok: Boolean(reply?.ok && reply?.data?.ok !== false), text: reply?.text || '' };
  } catch {
    return { ok: false };
  }
}

/** 开启/关闭准全双工语音对话的后台低开销桌面热帧池。 */
export async function setDesktopHotWatch({ enabled = true, intervalMs = 420, maxWidth = 960, quality = 65 } = {}) {
  if (process.platform !== 'win32') return { ok: false };
  if (!enabled) {
    hotWatchState = null;
    if (!client) return { ok: true, enabled: false };
    try {
      await client.call('desktop_hot_watch', { enabled: false }, 6000);
      client.armIdle();
    } catch {}
    return { ok: true, enabled: false };
  }
  hotWatchState = { enabled: true, interval_ms: intervalMs, max_width: maxWidth, quality };
  try {
    const helper = getClient();
    await helper.call('desktop_hot_watch', hotWatchState, 8000);
    return { ok: true, enabled: true };
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  }
}

/** 亚毫秒级提取最近一帧桌面热帧截图及光标/前台窗口/悬停控件元数据。 */
export async function peekDesktopHotFrame({ maxAgeMs = 4500, force = false } = {}) {
  if (process.platform !== 'win32') return { ok: false };
  try {
    const helper = getClient();
    const reply = await helper.call('desktop_hot_peek', { max_age_ms: maxAgeMs, force: Boolean(force) }, 8000);
    if (!reply?.ok || !reply?.data) return { ok: false, error: reply?.text || '热帧不可用' };
    return { ok: true, text: String(reply.text || ''), ...reply.data };
  } catch (error) {
    return { ok: false, error: error?.message || String(error) };
  }
}

/** 用户开口说话（VAD Speech Onset）时立即软挂起正在执行的桌面动作，支持语音插话改道。 */
export async function setDesktopVoiceHold(hold, maxMs = 8000) {
  if (process.platform !== 'win32' || (!client && !hold)) return { ok: true, hold: false };
  try {
    const helper = getClient();
    await helper.call('desktop_voice_hold', { hold: Boolean(hold), max_ms: maxMs }, 5000);
    return { ok: true, hold: Boolean(hold) };
  } catch {
    return { ok: false, hold: false };
  }
}

/** 网页端内部远程查看/操控接口（desktop_capture / remote_input / desktop_status / desktop_windows / desktop_app），不暴露给 AI 工具表。 */
export async function invokeDesktopRemote(cmd, args = {}, context = {}) {
  if (process.platform !== 'win32') return errorResult('UNSUPPORTED_PLATFORM', '远程电脑画面仅支持 Windows 10/11。');
  const allowed = new Set(['desktop_capture', 'remote_input', 'desktop_status', 'desktop_windows', 'desktop_app']);
  if (!allowed.has(cmd)) return errorResult('UNKNOWN_COMMAND', '不支持的远程桌面命令：' + cmd);
  const timeoutMs = cmd === 'desktop_capture' ? 15000 : cmd === 'remote_input' ? 15000 : 20000;
  let reply;
  try {
    const helper = getClient();
    reply = await helper.call(cmd, args && typeof args === 'object' ? args : {}, timeoutMs, context.signal);
  } catch (error) {
    return errorResult(error?.code || 'WINCTL_FAILED', error?.message || String(error));
  }
  if (reply.ok) {
    return { text: String(reply.text ?? ''), structuredContent: { status: 'ok', ...(reply.data ? { data: reply.data } : {}) }, data: reply.data };
  }
  const code = reply.code || 'FAILED';
  return { text: String(reply.text || code), structuredContent: { status: 'error', error_code: code, message: String(reply.text || '') }, isError: true };
}

// ---------- 本地 AllDe Voice v2（SenseVoiceSmall + Silero VAD + Edge Neural TTS）按需自启与热升级 ----------
const ocLocalAsrBoot = { ensuring: null, spawnedAt: 0 };

function isV2VoiceDir(dir) {
  if (!dir) return false;
  try {
    const py = path.join(dir, 'hark_asr_server.py');
    if (!fs.existsSync(py)) return false;
    return fs.readFileSync(py, 'utf8').includes('ALLDE_VOICE_ENGINE_V2');
  } catch {
    return false;
  }
}

function resolveDefaultHarkHome() {
  if (process.env.HARK_ASR_HOME) return process.env.HARK_ASR_HOME;
  try {
    const ptr = path.join(process.env.APPDATA || os.homedir(), 'AllDe', 'data-location.json');
    if (fs.existsSync(ptr)) {
      const dr = String(JSON.parse(fs.readFileSync(ptr, 'utf8'))?.dataRoot || '').trim();
      if (dr && fs.existsSync(dr)) return path.join(dr, 'hark-asr');
    }
  } catch {}
  return path.join(process.env.LOCALAPPDATA || os.homedir(), 'AllDe', 'hark-asr');
}

function resolveHarkAsrPaths(extensionPath) {
  const envDir = process.env.HARK_ASR_DIR || '';
  const bundledCandidates = [
    extensionPath ? path.join(extensionPath, 'runtime', 'hark-asr') : '',
    process.resourcesPath ? path.join(process.resourcesPath, 'app', 'extensions', 'allde', 'runtime', 'hark-asr') : ''
  ].filter(Boolean);
  const ordered = (envDir && isV2VoiceDir(envDir))
    ? [envDir, ...bundledCandidates]
    : bundledCandidates;

  let dir = ordered[0] || '';
  for (const c of ordered) {
    try {
      if (fs.existsSync(path.join(c, 'hark-asr.vbs')) || fs.existsSync(path.join(c, 'start-asr.cmd'))) {
        dir = c;
        break;
      }
    } catch {}
  }
  const home = resolveDefaultHarkHome();
  const logFile = path.join(home, 'asr.log');
  return {
    dir,
    home,
    hasModels: fs.existsSync(path.join(home, 'models', 'sense-voice-zh-en-ja-ko-yue', 'model.int8.onnx')),
    isV2: isV2VoiceDir(dir),
    vbs: dir ? path.join(dir, 'hark-asr.vbs') : '',
    cmd: dir ? path.join(dir, 'start-asr.cmd') : '',
    logFile
  };
}

async function stopLegacyLocalAsrOnPort(port) {
  if (process.platform !== 'win32' || !Number.isFinite(port) || port <= 0) return;
  try {
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync('netstat.exe', ['-ano', '-p', 'tcp'], { encoding: 'utf8', windowsHide: true, timeout: 4000 });
    const pids = new Set();
    for (const line of out.split(/\r?\n/)) {
      const m = /^\s*TCP\s+127\.0\.0\.1:(\d+)\s+\S+\s+LISTENING\s+(\d+)\s*$/i.exec(line);
      if (m && Number(m[1]) === port && Number(m[2]) > 0) pids.add(Number(m[2]));
    }
    for (const pid of pids) {
      try { execFileSync('taskkill.exe', ['/F', '/T', '/PID', String(pid)], { stdio: 'ignore', windowsHide: true, timeout: 4000 }); } catch {}
    }
    if (pids.size) await new Promise((r) => setTimeout(r, 350));
  } catch {}
}

export async function ocPingLocalAsr(baseUrl) {
  const base = String(baseUrl || process.env.ALLDE_SEE_NOW_ASR_BASE_URL || 'http://127.0.0.1:8765/v1').replace(/\/+$/, '');
  let u;
  try { u = new URL(base); } catch { return { state: 'down', base }; }
  if (!/^(127\.0\.0\.1|localhost|::1|\[::1\])$/i.test(u.hostname)) {
    return { state: 'ready', version: 2, tts: false, loaded: true, remote: true, base };
  }
  const mod = u.protocol === 'https:' ? https : http;
  return await new Promise((resolve) => {
    const req = mod.request({
      hostname: u.hostname,
      port: u.port || (u.protocol === 'https:' ? 443 : 80),
      path: '/health',
      method: 'GET',
      timeout: 2000,
      agent: false
    }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        if ((res.statusCode || 500) >= 400) return resolve({ state: 'down', base });
        try {
          const j = JSON.parse(Buffer.concat(chunks).toString('utf8'));
          const meta = { version: Number(j.version) || 1, engine: String(j.engine || 'sensevoice-small'), tts: !!j.tts, base };
          if (j.download && j.download.state === 'failed') return resolve({ state: 'failed', error: String(j.download.error || ''), ...meta });
          if (j.download && j.download.state === 'downloading') return resolve({ state: 'downloading', percent: Number(j.download.percent) || 0, ...meta });
          if (j.loaded) return resolve({ state: 'ready', loaded: true, device: String(j.device || ''), ...meta });
          if (j.ok) return resolve({ state: 'loading', loaded: false, ...meta });
          resolve({ state: 'loading', loaded: false, ...meta });
        } catch {
          resolve({ state: 'loading', version: 1, loaded: false, base });
        }
      });
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => resolve({ state: 'down', base }));
    req.end();
  });
}

export async function ocEnsureLocalAsr(opts = {}) {
  const base = String(opts.baseUrl || process.env.ALLDE_SEE_NOW_ASR_BASE_URL || 'http://127.0.0.1:8765/v1').replace(/\/+$/, '');
  const paths = resolveHarkAsrPaths(opts.extensionPath);
  let st = await ocPingLocalAsr(base);
  const needsUpgrade = paths.isV2 && !st.remote && (st.state === 'ready' || st.state === 'loading') && (st.version || 1) < 2;
  if (!needsUpgrade && (st.state === 'ready' || (st.state === 'loading' && !opts.waitLoaded))) {
    ocLocalAsrBoot.spawnedAt = 0;
    return st;
  }
  if (!ocLocalAsrBoot.ensuring) {
    ocLocalAsrBoot.ensuring = (async () => {
      let cur = await ocPingLocalAsr(base);
      if (paths.isV2 && !cur.remote && cur.state !== 'down' && (cur.version || 1) < 2) {
        try {
          const u = new URL(base);
          await stopLegacyLocalAsrOnPort(Number(u.port) || 8765);
          cur = await ocPingLocalAsr(base);
        } catch {}
      }
      if (cur.state === 'down' && Date.now() - ocLocalAsrBoot.spawnedAt > 30000) {
        const spawnEnv = { ...process.env, HARK_ASR_HOME: paths.home };
        if (paths.vbs && fs.existsSync(paths.vbs)) {
          ocLocalAsrBoot.spawnedAt = Date.now();
          try {
            const c = spawn('wscript.exe', ['//B', '//Nologo', paths.vbs], { detached: true, stdio: 'ignore', windowsHide: true, env: spawnEnv });
            c.on('error', () => {});
            c.unref();
          } catch {}
        } else if (paths.cmd && fs.existsSync(paths.cmd)) {
          ocLocalAsrBoot.spawnedAt = Date.now();
          try {
            const c = spawn('cmd.exe', ['/d', '/s', '/c', paths.cmd], { detached: true, stdio: 'ignore', windowsHide: true, env: spawnEnv });
            c.on('error', () => {});
            c.unref();
          } catch {}
        }
      }
      for (let i = 0; i < 240; i++) {
        await new Promise((r) => setTimeout(r, 180));
        cur = await ocPingLocalAsr(base);
        if ((cur.state === 'ready' || cur.state === 'loading') && (!paths.isV2 || (cur.version || 1) >= 2)) {
          ocLocalAsrBoot.spawnedAt = 0;
          return cur;
        }
        if (cur.state === 'failed') {
          ocLocalAsrBoot.spawnedAt = 0;
          throw new Error('本地语音模型准备失败：' + (cur.error || '未知错误') + '。日志：' + paths.logFile);
        }
        if (cur.state === 'downloading' && i >= 16) {
          throw new Error('首次使用正在下载轻量级 SenseVoice 语音模型（约 230MB，已完成 ' + (cur.percent || 0) + '%），请稍候再试。');
        }
      }
      ocLocalAsrBoot.spawnedAt = 0;
      throw new Error((cur.state === 'down'
        ? '首次使用正在后台准备 AllDe Voice v2 语音组件（约 15～40 秒），请稍候再试。'
        : '本地语音服务启动超时（' + base + '）。') + ' 日志：' + paths.logFile);
    })().finally(() => { ocLocalAsrBoot.ensuring = null; });
  }
  if (opts.background) {
    ocLocalAsrBoot.ensuring.catch(() => {});
    return st.state === 'down' || needsUpgrade ? { state: 'starting', loaded: false, base } : st;
  }
  st = await ocLocalAsrBoot.ensuring;
  if (opts.waitLoaded && st.state === 'loading') {
    for (let i = 0; i < 100; i++) {
      await new Promise((r) => setTimeout(r, 200));
      st = await ocPingLocalAsr(base);
      if (st.state === 'ready') break;
    }
  }
  return st;
}

/** 后台预热本地 SenseVoice 模型与 Edge Neural TTS 热连接池，消除首次开口与首句播报冷启动等待。 */
export async function ocWarmLocalVoice(opts = {}) {
  const base = String(opts.baseUrl || process.env.ALLDE_SEE_NOW_ASR_BASE_URL || 'http://127.0.0.1:8765/v1').replace(/\/+$/, '');
  const paths = resolveHarkAsrPaths(opts.extensionPath);
  if (opts.onlyIfModelsPresent && !paths.hasModels) return { ok: false, skipped: true };
  try {
    const st = await ocEnsureLocalAsr({ baseUrl: base, extensionPath: opts.extensionPath, background: Boolean(opts.background) });
    if (st.state === 'ready' || st.state === 'loading') {
      const u = new URL(base + '/warm');
      const mod = u.protocol === 'https:' ? https : http;
      const body = Buffer.from(JSON.stringify({ tts: opts.tts !== false }), 'utf8');
      const req = mod.request({
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: u.pathname,
        method: 'POST',
        timeout: 2500,
        headers: { 'content-type': 'application/json', 'content-length': String(body.length) },
        agent: false
      }, (res) => res.resume());
      req.on('error', () => {});
      req.on('timeout', () => req.destroy());
      req.end(body);
    }
    return { ok: true, state: st.state };
  } catch {
    return { ok: false };
  }
}
