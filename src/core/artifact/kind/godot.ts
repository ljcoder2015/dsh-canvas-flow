/**
 * dsh-canvas — the Godot project scaffold (Godot 节点).
 *
 * A Godot card is a *Godot project directory*: `project.godot`, a main scene,
 * a main script, an export preset aimed at the WeChat minigame target, and
 * the docs that make the next reader productive without leaving the folder.
 * The card itself binds `project.godot` — the one file every Godot tool agrees
 * identifies a project — and the kind registry reads that basename as kind
 * evidence, the same way `index.html` reads as an app.
 *
 * The template encodes the WeChat-minigame engineering baseline, not just a
 * runnable project:
 *
 * - **Compatibility renderer** (`gl_compatibility`, desktop and mobile). Godot's
 *   Web export runs on WebGL 2; the Forward+ / Mobile renderers need Vulkan and
 *   do not exist in a browser at all, so a project that starts on the wrong
 *   renderer has to rebuild its visuals before its first export.
 * - **Portrait viewport (720×1280) with `canvas_items` stretch.** The minigame
 *   audience lives on phones; one decision covers the common case and the
 *   README names where to change it for a landscape game.
 * - **`variant/thread_support=false`.** WeChat's minigame runtime has no
 *   `SharedArrayBuffer`, so a thread-supporting Web export fails at startup;
 *   GDScript threads must not be the architecture either.
 * - **`import_etc2_astc=true`.** Phone GPUs in the WeChat runtime speak
 *   ETC2/ASTC; without it textures transcode on load or fail on devices that
 *   cannot decode desktop formats.
 * - **A Web export preset** (`export_presets.cfg`) with an export path under
 *   `builds/`, which `.gitignore` excludes — builds are reproducible, never
 *   committed.
 *
 * What the template deliberately does *not* do: vendor the WeChat adapter
 * (`godothub/godot-minigame` is a binary GDExtension plugin distributed through
 * its own releases) or the MCP toolkit plugin (`godot-mcp-toolkit`, installed
 * from the Godot Asset Library). Both are one-time, per-project installs the
 * README walks through; vendoring them here would drift from upstream the day
 * after the scaffold ships.
 */

/** The file that identifies a Godot project directory (kind evidence). */
export const GODOT_ENTRY = 'project.godot'

/** One scaffold file: a path relative to the project folder, and its content. */
export interface GodotFile {
  path: string
  content: string
}

/** The Godot version line the template is written against. */
const GODOT_FEATURES = '4.4'

/**
 * `project.godot`: the kind evidence, the minigame-safe defaults, and nothing
 * else. Sections Godot writes itself (input map, autoloads, layer names) are
 * left out — the editor adds them when the project needs them, and a scaffold
 * that pre-writes them owns their upkeep forever.
 */
function projectGodot(title: string): string {
  return `; Godot 项目（微信小游戏基线模板）。
; 渲染器锁 Compatibility：Godot 的 Web/小游戏导出跑在 WebGL 2 上，Forward+ / Mobile
; 两种 Vulkan 渲染器在浏览器里不存在。改游戏类型（横屏 / 分辨率）只动 [display]。

config_version=5

[application]

config/name="${title}"
run/main_scene="res://scenes/main.tscn"
config/features=PackedStringArray("${GODOT_FEATURES}", "GL Compatibility")
config/icon="res://icon.svg"

[display]

window/size/viewport_width=720
window/size/viewport_height=1280
window/stretch/mode="canvas_items"
window/stretch/aspect="keep"

[rendering]

renderer/rendering_method="gl_compatibility"
renderer/rendering_method.mobile="gl_compatibility"
textures/vram_compression/import_etc2_astc=true
`
}

/**
 * The project icon: the official Godot robot logo, verbatim — the same vector
 * asset the engine itself ships (`godotengine/godot` `editor/icons/Godot.svg`,
 * Godot Foundation brand asset, used to name the engine it belongs to; the
 * the coordinates are unchanged, only the scale (the asset's own canvas is
 * 1024 units; `.125` maps it to the 128px a fresh Godot project's default
 * `icon.svg` has always carried).
 */
function iconSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128"><g fill="#fff" transform="scale(.125)"><path d="M105 673v33q407 354 814 0v-33z"/><path fill="#478cbf" d="m105 673 152 14q12 1 15 14l4 67 132 10 8-61q2-11 15-15h162q13 4 15 15l8 61 132-10 4-67q3-13 15-14l152-14V427q30-39 56-81-35-59-83-108-43 20-82 47-40-37-88-64 7-51 8-102-59-28-123-42-26 43-46 89-49-7-98 0-20-46-46-89-64 14-123 42 1 51 8 102-48 27-88 64-39-27-82-47-48 49-83 108 26 42 56 81zm0 33v39c0 276 813 276 814 0v-39l-134 12-5 69q-2 10-14 13l-162 11q-12 0-16-11l-10-65H446l-10 65q-4 11-16 11l-162-11q-12-3-14-13l-5-69z"/><path d="M483 600c0 34 58 34 58 0v-86c0-34-58-34-58 0z"/><circle cx="725" cy="526" r="90"/><circle cx="299" cy="526" r="90"/></g><g fill="#414042" transform="scale(.125)"><circle cx="307" cy="532" r="60"/><circle cx="717" cy="532" r="60"/></g></svg>
`
}

/** The main scene: a Node2D root carrying the script, one label centered. */
function mainScene(): string {
  return `[gd_scene load_steps=2 format=3]

[ext_resource type="Script" path="res://scripts/main.gd" id="1_main"]

[node name="Main" type="Node2D"]
script = ExtResource("1_main")

[node name="Hello" type="Label" parent="."]
offset_left = 60.0
offset_top = 560.0
offset_right = 660.0
offset_bottom = 720.0
theme_override_font_sizes/font_size = 44
text = "Hello, 小游戏!"
horizontal_alignment = 1
vertical_alignment = 1
`
}

/**
 * The main script: prints the runtime once, so the first run — in the editor,
 * in a browser, or inside the minigame — says something true in all three.
 */
function mainGd(): string {
  return `extends Node2D
## 模板主场景脚本：启动时报一次运行环境。
## 微信小游戏里 OS.get_name() 返回 "Web"（运行在适配层提供的浏览器环境里），
## 编辑器里是 "macOS" / "Windows" / "Linux"。想区分小游戏与普通浏览器，
## 用引擎特性（OS.has_feature("web_android") 等）或宿主传入的查询参数判断。

func _ready() -> void:
	print("Godot 小游戏模板就绪，运行环境：", OS.get_name())
`
}

/**
 * The Web export preset: one preset, named for the target it serves, exporting
 * under `builds/` (git-ignored). Thread support is off — WeChat's minigame
 * runtime has no `SharedArrayBuffer` — and both texture compression families
 * are on so one export serves desktop-preview and phone alike. Godot rewrites
 * this file whenever the preset is edited in the export dialog; the fields
 * here are the starting baseline, not a lock.
 */
function exportPresets(): string {
  return `[preset.0]

name="Web 小游戏"
platform="Web"
runnable=true
advanced_options=false
dedicated_server=false
custom_features=""
export_filter="all_resources"
include_filter=""
exclude_filter=""
export_path="builds/web/index.html"
patches=PackedStringArray()
encryption_preset=""

[preset.0.options]

custom_template/debug=""
custom_template/release=""
variant/extensions_support=false
variant/thread_support=false
vram_texture_compression/for_desktop=true
vram_texture_compression/for_mobile=true
html/export_icon=true
html/custom_html_shell=""
html/head_include=""
html/canvas_resize_policy=2
html/experimental_virtual_keyboard=false
progressive_web_app/enabled=false
`
}

/** Godot's own cache is generated; exports are reproducible. Neither is committed. */
function gitignore(): string {
  return `# Godot 缓存与导入产物（编辑器按需重建）
.godot/

# 导出产物（由 export_presets.cfg 的 export_path 落在这里）
builds/
`
}

/**
 * The README every scaffolded project carries: how to run it, how to export it
 * to a WeChat minigame, how to drive it with the godot MCP tools this deployment
 * registers, and the engineering rules the template already encodes.
 *
 * It names the two one-time installs (the WeChat adapter plugin, the MCP toolkit
 * plugin) with their canonical sources, because those are the steps a fresh
 * project actually stalls on — and it states the DSH-side MCP registration as
 * an assumption of *this* deployment, with the profile row to restore it if a
 * deployment ships without the built-in one.
 */
function readme(title: string): string {
  return `# ${title}

一个面向微信小游戏的 Godot 4.4+ 项目，由画布的 Godot 节点脚手架生成。
画布卡片绑在 \`project.godot\` 上；**旁边的所有文件都是同一份产物**，卡片会话里的改动直接落到这个目录。

## 本地运行

用 Godot 4.4+（含 4.5 / 4.6）打开本目录，按 F5 运行 \`scenes/main.tscn\`。

## 导出微信小游戏

导出走 **[godothub/godot-minigame](https://github.com/godothub/godot-minigame)** 插件（Godot 4.4+ 的 C++ 编辑器插件，按引擎版本自动匹配小游戏导出模板）：

1. 安装插件：Godot Asset Library 搜 \`godot-minigame\`，或从仓库 Release 取 \`addons/godot-minigame/\` 放进本项目。
2. 编辑器里启用插件（项目设置 → 插件）。
3. 在插件设置面板配置模板分发源：\`Source / Owner / Repo / Tag\`（GitHub 或 Gitee Release）。
4. 用导出对话框里的 **「Web 小游戏」** 预设导出（本模板已带 \`export_presets.cfg\`）；插件会自动解压模板并生成小游戏目录。

## Godot MCP（AI 驱动编辑器）

本画布部署已内置注册 godot MCP server（\`@npgamedev/godot-mcp-server\`，工具名 \`mcp__godot__*\`）。
它通过 WebSocket 连接**打开着的 Godot 编辑器**，所以使用前只差两步：

1. 项目里装 companion 插件 **Godot MCP Toolkit**：Asset Library 搜 \`Godot MCP Toolkit\` 下载安装，启用后重启编辑器（dock 显示 \`[MCPServer] listening\` 即就绪）。
2. 在卡片会话里直接说「构建一个 xx 玩法的场景并试玩」——模型会调 \`mcp__godot__*\` 工具操作场景、跑试玩、读调试输出。

注意：

- server 靠项目注册表自动发现编辑器，多项目同时开着时用环境变量 \`GODOT_MCP_PROJECT_PATH\` 指到本项目。
- 受监管环境可以设 \`GODOT_MCP_READ_ONLY=1\` 隐藏全部可变更工具。
- 若部署没带内置注册，往 profile 配置加一行即可：

  \`\`\`yaml
  - id: dsh-canvas-godot-mcp
    name: '@deepseek-ai/dsh-mcp-client'
    config:
      serverName: godot
      transport: stdio
      command: npx
      args: ['-y', '@npgamedev/godot-mcp-server']
      failOnStartupError: false
  \`\`\`

## 小游戏工程规矩（模板已内置，改动别破坏）

- **渲染器只许 Compatibility**（\`gl_compatibility\`）：Web 导出跑 WebGL 2，没有 Vulkan。
- **别用 GDScript 线程**：小游戏运行时没有 \`SharedArrayBuffer\`，\`variant/thread_support=false\` 是硬前提。
- **主包体积是第一约束**：微信小游戏首包有严格上限（约 4 MB），默认资源全部打进主包很快超限 —— 大资源走小游戏分包或远端资源，导出后核对包体。
- **纹理压缩保持 ETC2/ASTC**：手机 GPU 只认这一族，\`import_etc2_astc=true\` 别关。
- **别碰 \`[rendering]\` 之外的引擎级开关**，横竖屏 / 分辨率只改 \`[display]\` 的四行。
- \`.godot/\` 与 \`builds/\` 不入库（\`.gitignore\` 已排除）。
`
}

/**
 * The Godot scaffold, in write order: `project.godot` first, so a scaffold
 * interrupted partway still leaves kind evidence behind — the folder reads as
 * a Godot project, not as a half-built directory (the webapp manifest carries
 * the same rule).
 *
 * @param title - the project's display name; lands in `config/name` and the README.
 */
export function godotFiles(title: string): GodotFile[] {
  return [
    { path: GODOT_ENTRY, content: projectGodot(title) },
    { path: 'icon.svg', content: iconSvg() },
    { path: 'scenes/main.tscn', content: mainScene() },
    { path: 'scripts/main.gd', content: mainGd() },
    { path: 'export_presets.cfg', content: exportPresets() },
    { path: '.gitignore', content: gitignore() },
    { path: 'README.md', content: readme(title) },
  ]
}
