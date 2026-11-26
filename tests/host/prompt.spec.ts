/**
 * The prompt layer: how a card describes itself and its material (F5.2).
 *
 * `renderMaterial` is the payload the pull path injects, so its shape is
 * checked literally: identity, path and structure lead, the body is indented
 * under them, and a card that sources from nothing contributes no heading at
 * all rather than an empty section.
 *
 * `installCardScope` is checked on what it actually hands the model: the
 * design card's preset (F3.16) and the rules it must carry (v1.55 — one page
 * is one continuous container, no per-screen split) — asserted through the
 * section it installs rather than on the module's private strings.
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { installCardScope, renderMaterial, userPromptMessage } from '../../src/host/prompt.ts'
import { TOOL_NAMES } from '../../src/contract.ts'
import type { CardSummary, Project } from '../../src/types.ts'

/** One digest, with only the fields under test spelled out. */
const digest = (over: Partial<CardSummary> = {}): CardSummary => ({
  cardId: 'brief.md',
  kind: 'markdown',
  path: '/proj/brief.md',
  summary: 'A short brief.',
  outline: ['Goal', 'Audience'],
  head: '',
  bytes: 16,
  updatedAt: 0,
  ...over,
})

const project: Project = {
  id: 'p',
  name: 'demo',
  root: '/proj',
  viewport: { x: 0, y: 0, zoom: 1 },
  style: { tone: '', font: '', palette: [] },
  createdAt: 0,
}

/** Run one card's `installCardScope` against a stub context, return its text. */
function sectionTextOf(kind: string, imageGeneration?: boolean): string {
  const sections: string[] = []
  const agentCtx = {
    systemPrompt: {
      section: (entry: { text: string }) => sections.push(entry.text),
      variable: () => undefined,
      context: () => undefined,
    },
  } as unknown as Context
  installCardScope(agentCtx, {
    project,
    cardId: 'abcdef',
    file: '文本1.md',
    kind,
    kindLabel: '文本',
    ...(imageGeneration === undefined ? {} : { imageGeneration }),
    material: () => '',
  })
  return sections.join('\n')
}

describe('renderMaterial', () => {
  it('contributes nothing when the card sources from nothing', () => {
    expect(renderMaterial([])).toBe('')
  })

  it('leads with identity, path and structure, then the body', () => {
    const lines = renderMaterial([digest()]).split('\n')
    expect(lines[0]).toBe('### Sourced material')
    expect(lines[1]).toBe('')
    expect(lines[2]).toBe('- **brief.md** (markdown) → /proj/brief.md')
    expect(lines[3]).toBe('  Structure: Goal / Audience')
    expect(lines[4]).toBe('  A short brief.')
  })

  it('indents every line of a multi-line body so it stays under its entry', () => {
    expect(renderMaterial([digest({ summary: 'first\nsecond' })])).toContain('  first\n  second')
  })

  it('omits the structure line when the artifact has no outline', () => {
    expect(renderMaterial([digest({ outline: [] })])).not.toContain('Structure:')
  })

  it('keeps one entry per digest, in the order given', () => {
    const text = renderMaterial([digest(), digest({ cardId: 'deck.html', kind: 'app' })])
    expect(text.match(/^- \*\*/gm)).toHaveLength(2)
    expect(text.indexOf('brief.md')).toBeLessThan(text.indexOf('deck.html'))
  })
})

describe('userPromptMessage', () => {
  it('attributes the words to the user, not to the plugin', () => {
    const message = userPromptMessage('把封面改成横版')
    expect(message.role).toBe('user')
    expect(message.source).toEqual({ kind: 'user' })
  })

  it('carries the prompt as its single text block', () => {
    const message = userPromptMessage('按 brief 生成 deck')
    expect(message.content).toEqual([{ type: 'text', text: '按 brief 生成 deck' }])
  })
})

describe('设计卡的预设（F3.16 / v1.55）', () => {
  it('设计卡带容器尺寸与「一页一个容器」的规矩', () => {
    const text = sectionTextOf('design')
    expect(text).toContain('design** card')
    expect(text).toContain('height follow the content')
    expect(text).toContain('Do not split one page into per-screen containers')
    // 网页 / 应用的高度按内容给，菜单里的固定值只是**宽度**与「整块给出」的稿件尺寸。
    expect(text).toContain('Phones 375 wide')
    expect(text).toContain('poster 1242×1660')
  })

  it('组织口径按 Figma：区域（section）归类容器（frame），容器里再拆模块容器', () => {
    const text = sectionTextOf('design')
    expect(text).toContain('a **page** holds **regions** (sections)')
    expect(text).toContain('a region holds **containers** (frames)')
    expect(text).toContain('Regions sit at the top level only')
  })

  it('菜单里不再给出「一屏高」的网页稿（那正是分屏的由来）', () => {
    expect(sectionTextOf('design')).not.toContain('官网首屏 1440×900')
  })

  it('非设计卡不带这套容器规矩', () => {
    const text = sectionTextOf('markdown')
    expect(text).not.toContain('Container sizes')
    expect(text).not.toContain('No pagination')
  })
})

describe('媒体卡的预设（F2.7）', () => {
  it('三种媒体各指到自己的生成工具上，且明说产物不是文本', () => {
    const expected = {
      image: TOOL_NAMES.generateImage,
      video: TOOL_NAMES.generateVideo,
      audio: TOOL_NAMES.generateAudio,
    } as const
    for (const [kind, tool] of Object.entries(expected)) {
      const text = sectionTextOf(kind)
      expect(text).toContain(`\`${tool}\``)
      // 「别拿文件工具去写它」必须是这一条的主体，否则模型会挑好走的那条路。
      expect(text).toContain('not text')
      expect(text).toContain('canvas_card_id')
    }
  })

  it('不把别的媒体的工具名混进来', () => {
    expect(sectionTextOf('image')).not.toContain(TOOL_NAMES.generateVideo)
    expect(sectionTextOf('image')).not.toContain(TOOL_NAMES.generateAudio)
    expect(sectionTextOf('video')).not.toContain(TOOL_NAMES.generateImage)
    expect(sectionTextOf('audio')).not.toContain(TOOL_NAMES.generateVideo)
  })

  it('视频卡额外交代时长是钱，音频卡额外交代 prompt 是导演指令且同步返回', () => {
    expect(sectionTextOf('video')).toContain('billed per second')
    // 音频卡最容易写错的一件事：把 prompt 当成「朗读稿」。这一条钉的是那句话本身。
    expect(sectionTextOf('audio')).toContain("director's brief")
    expect(sectionTextOf('audio')).toContain('synchronously')
  })

  it('文本卡与设计卡都不带媒体那套', () => {
    for (const kind of ['markdown', 'design', 'app']) {
      const text = sectionTextOf(kind)
      expect(text).not.toContain(TOOL_NAMES.generateVideo)
      expect(text).not.toContain(TOOL_NAMES.generateAudio)
    }
  })
})

describe('文本卡的图文引导（v1.92）', () => {
  it('带「图文并茂」的纪律：先有图再有引用，路径相对本文件', () => {
    const text = sectionTextOf('markdown')
    expect(text).toContain('图文并茂')
    expect(text).toContain('![caption](path)')
    expect(text).toContain('relative to this file')
    // 这条纪律的主体：引用不许先于文件存在——破图就是这条没守住。
    expect(text).toContain('the image exists before the reference does')
  })

  it('提到已安装的技能可用，但产物仍然是这份 markdown', () => {
    const text = sectionTextOf('markdown')
    expect(text).toContain('skill tools (installed skills)')
    expect(text).toContain('stays this markdown file')
  })

  it('配置了图片路线时，教完整的两步：落图片卡的座次，再对那张卡生成', () => {
    const text = sectionTextOf('markdown', true)
    expect(text).toContain('image-generation model configured')
    expect(text).toContain(`\`${TOOL_NAMES.createOnBoard}\``)
    expect(text).toContain(`\`${TOOL_NAMES.generateImage}\``)
    expect(text).toContain("kind: 'image'")
    expect(text).toContain('images/figure-1.png')
  })

  it('没配置图片路线时，明令不许引用不存在的图片，且不给生成流程', () => {
    // 中间态（「试试看」）只会让模型编出一个引用，用户看到的是破图——两个分支必须互斥。
    // （`canvas_create_on_board` 本来就在「不许另开一座」那句纪律里出现，所以这里只判
    // 生成工具名与插图流程句的缺席。）
    for (const text of [sectionTextOf('markdown'), sectionTextOf('markdown', false)]) {
      expect(text).toContain('No image-generation model is configured')
      expect(text).not.toContain('image-generation model configured')
      expect(text).not.toContain(TOOL_NAMES.generateImage)
    }
  })

  it('别的形态不带这套图文分支', () => {
    for (const kind of ['design', 'app', 'image', 'file']) {
      expect(sectionTextOf(kind, true)).not.toContain('图文并茂')
    }
  })
})

/** 与 {@link sectionTextOf} 同一回事，但产物路径由用例点名（Godot 卡绑 project.godot）。 */
function godotSectionText(): string {
  const sections: string[] = []
  const agentCtx = {
    systemPrompt: {
      section: (entry: { text: string }) => sections.push(entry.text),
      variable: () => undefined,
      context: () => undefined,
    },
  } as unknown as Context
  installCardScope(agentCtx, {
    project,
    cardId: 'abcdef',
    file: 'godot/小游戏1/project.godot',
    kind: 'godot',
    kindLabel: 'Godot',
    material: () => '',
  })
  return sections.join('\n')
}

describe('Godot 卡的预设', () => {
  it('产物是整个工程目录，project.godot 只是身份文件', () => {
    const text = godotSectionText()
    expect(text).toContain('**Godot** card')
    expect(text).toContain('whole Godot project directory')
    expect(text).toContain('identity file')
  })

  it('godot MCP 指到打开着的编辑器，失败先说「开编辑器」而不是猜网络', () => {
    const text = godotSectionText()
    expect(text).toContain('mcp__godot__')
    expect(text).toContain('Godot MCP Toolkit')
    expect(text).toContain('the editor must be open')
  })

  it('小游戏工程基线是硬前提，不是建议', () => {
    const text = godotSectionText()
    expect(text).toContain('gl_compatibility')
    expect(text).toContain('SharedArrayBuffer')
    expect(text).toContain('~4 MB')
    expect(text).toContain('ETC2/ASTC')
  })

  it('非 Godot 卡不带这套预设', () => {
    expect(sectionTextOf('app')).not.toContain('Godot MCP')
    expect(sectionTextOf('markdown')).not.toContain('mcp__godot__')
  })
})
