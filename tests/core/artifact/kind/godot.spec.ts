import { describe, expect, it } from 'vitest'
import { detectKind, outlineOf, type KindProbe } from '../../../../src/core/artifact/kind/kind-registry.ts'
import { GODOT_ENTRY, godotFiles } from '../../../../src/core/artifact/kind/godot.ts'

const directoryProbe = (children: string[]): KindProbe => ({
  path: 'godot/项目1',
  directory: true,
  basename: '项目1',
  extension: '',
  head: '',
  children,
})

describe('godot kind detection', () => {
  it('reads a directory carrying project.godot as a godot project', () => {
    expect(detectKind(directoryProbe([GODOT_ENTRY, 'scenes', 'scripts', 'icon.svg']))).toBe('godot')
  })

  it('reads the project.godot file itself as godot, by basename before extension', () => {
    expect(detectKind({ path: 'godot/项目1/project.godot', directory: false, basename: 'project.godot', extension: 'godot', head: '', children: [] })).toBe('godot')
  })

  it('leaves other directories as folders, even with a .godot cache directory inside', () => {
    // `.godot/` 是编辑器缓存目录，里面不会有 project.godot——它不能把一个普通目录认成工程。
    expect(detectKind(directoryProbe(['.godot', 'icon.svg']))).toBe('folder')
  })

  it('does not claim a plain .godot-extension file that is not the identity file', () => {
    expect(detectKind({ path: 'notes.godot', directory: false, basename: 'notes.godot', extension: 'godot', head: '', children: [] })).toBe('file')
  })

  it('outlines a project by its sections and key facts', () => {
    const outline = outlineOf('godot', '[application]\n\nconfig/name="demo"\nrun/main_scene="res://scenes/main.tscn"\n')
    expect(outline).toEqual(['application', '名称 demo', '主场景 res://scenes/main.tscn'])
  })
})

describe('godot scaffold files', () => {
  const files = godotFiles('小游戏1')
  const byPath = new Map(files.map((file) => [file.path, file.content]))

  it('writes the identity file first, then scene, script, preset, docs', () => {
    expect(files.map((file) => file.path)).toEqual([
      GODOT_ENTRY,
      'icon.svg',
      'scenes/main.tscn',
      'scripts/main.gd',
      'export_presets.cfg',
      '.gitignore',
      'README.md',
    ])
  })

  it('encodes the WeChat-minigame baseline in project.godot', () => {
    const text = byPath.get(GODOT_ENTRY) ?? ''
    expect(text).toContain('config/name="小游戏1"')
    expect(text).toContain('renderer/rendering_method="gl_compatibility"')
    expect(text).toContain('textures/vram_compression/import_etc2_astc=true')
    expect(text).toContain('window/stretch/mode="canvas_items"')
    expect(text).toContain('run/main_scene="res://scenes/main.tscn"')
  })

  it('keeps the Web export preset thread-free and phone-friendly', () => {
    const text = byPath.get('export_presets.cfg') ?? ''
    expect(text).toContain('platform="Web"')
    expect(text).toContain('variant/thread_support=false')
    expect(text).toContain('vram_texture_compression/for_mobile=true')
    expect(text).toContain('export_path="builds/web/index.html"')
  })

  it('scene and script agree on one entry', () => {
    expect(byPath.get('scenes/main.tscn')).toContain('res://scripts/main.gd')
    expect(byPath.get('scripts/main.gd')).toContain('extends Node2D')
  })

  it('ignores the editor cache and the export output', () => {
    const text = byPath.get('.gitignore') ?? ''
    expect(text).toContain('.godot/')
    expect(text).toContain('builds/')
  })

  it('project icon is the official Godot robot logo, scaled to the 128px canvas', () => {
    // 官方素材的画布是 1024（`editor/icons/Godot.svg` 用 scale(.01563) 缩到 16px）；
    // 工程图标沿用同一条路径数据，scale 换成 .125 才是真的 128px，而不是角落一枚 16px 小图。
    const text = byPath.get('icon.svg') ?? ''
    expect(text).toContain('#478cbf')
    expect(text).toContain('scale(.125)')
    expect(text).not.toContain('scale(.01563)')
    expect(text).toContain('width="128"')
    // 两只眼睛的坐标来自官方素材，逐字保留——改一个数字就不是官方图标了。
    expect(text).toContain('cx="725"')
    expect(text).toContain('cx="299"')
  })

  it('README names the WeChat adapter, the MCP toolkit, and the baseline', () => {
    const text = byPath.get('README.md') ?? ''
    expect(text).toContain('godot-minigame')
    expect(text).toContain('Godot MCP Toolkit')
    expect(text).toContain('mcp__godot__')
    expect(text).toContain('gl_compatibility')
  })
})
