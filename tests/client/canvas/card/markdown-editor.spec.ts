/**
 * 文本卡编辑器的接线判据（开源编辑器 @uiw/react-md-editor）。
 *
 * 四件事只会在浏览器里看得见，Node 里没有 DOM，所以按本仓库的老规矩读源码文本钉住：
 *
 * 1. 用的是开源编辑器本体（`MDEditor`），不是自己手搓的 textarea；
 * 2. 预览槽换成画布的 `renderMarkdown`（相对插图仍走工作区路由）；
 * 3. 拖的是卡片：编辑器只在编辑 / 预览面上截断指针，工具条与边框留给卡片拖拽；
 * 4. 卡片缩放编辑器跟着变（`height="100%"` 由卡面尺寸决定），右上角放大钮进全屏。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), 'utf8')
const EDITOR = read('../../../../src/client/artifact/editing/markdown-editor.tsx')
const TILE = read('../../../../src/client/canvas/card/card-tile.tsx')
const STYLES = read('../../../../src/client/ui/styles.ts')
const CSS = read('../../../../src/client/ui/md-editor-css.ts')

describe('文本卡：开源编辑器的接线', () => {
  it('用 MDEditor 本体，预览槽接画布的 renderMarkdown', () => {
    expect(EDITOR).toContain("from '@uiw/react-md-editor'")
    expect(EDITOR).toContain('<MDEditor')
    expect(EDITOR).toContain('preview={preview}')
    expect(EDITOR).toContain("preview = 'live'")
    expect(EDITOR).toContain('renderMarkdown(source, { imageSrc })')
  })

  it('文本卡默认就是编辑器、只展开预览：编辑器常驻，卡上给 preview=preview', () => {
    // 不需要「点一下才进编辑」：编辑器一直挂在卡上，默认只看渲染。
    expect(TILE).toContain('preview={previewMode}')
    expect(TILE).toContain("useState(kind === 'markdown')") // 挂载即读全文
    expect(TILE).not.toContain('beginEdit')
    expect(TILE).not.toContain('canvas.card.inlineEdit') // 那枚「进入编辑」的钮已移除
    expect(EDITOR).toContain("preview?: 'preview' | 'live' | 'edit'")
  })

  it('拖动的是卡片，但工具条归工具条：按钮按下不能被卡片的指针捕获吃掉', () => {
    expect(EDITOR).toContain("'.w-md-editor-text, .w-md-editor-preview, .w-md-editor-toolbar'")
    expect(EDITOR).toContain('closest(EDIT_SURFACES)')
    // 工具条那一行的注释钉住根因：冒泡到卡片 ⇒ setPointerCapture ⇒ click 不响。
    expect(EDITOR).toContain('setPointerCapture')
    // 卡片自己那套 pointer 拖拽仍然挂在卡根上。
    expect(TILE).toContain('onPointerDown={pointerDown}')
    expect(TILE).toContain('onPointerMove={pointerMove}')
    expect(TILE).toContain('onPointerUp={pointerUp}')
  })

  it('卡片缩放编辑器跟着变：编辑器高度交给卡面，关掉自己的拖高条', () => {
    expect(TILE).toContain('<MarkdownEditor')
    expect(EDITOR).toContain("height = '100%'")
    expect(EDITOR).toContain('visibleDragbar={false}')
  })

  it('三枚模式钮从工具条挪到卡头、排在放大钮左边', () => {
    // 工具条里去掉（edit/live/preview 共用 keyCommand='preview'）。
    expect(EDITOR).toContain("command.keyCommand === 'preview' ? false : command")
    // 卡头上三枚，先于放大钮渲染，受卡上的 previewMode 控制。
    const modes = TILE.indexOf('<div className="dsh-canvas-card-modes">')
    const maximize = TILE.indexOf('className="dsh-canvas-card-editbtn"', modes)
    expect(modes).toBeGreaterThan(-1)
    expect(maximize).toBeGreaterThan(modes)
    expect(TILE).toContain("<ModeIcon mode={mode} />")
    // 图标是「左中右展开收起」：半边实心表示该侧展开，收起侧只剩淡框。
    expect(TILE).toContain('const left = mode !== \'preview\'')
    expect(TILE).toContain('const right = mode !== \'edit\'')
    expect(TILE).toContain("['preview', 'canvas.editor.mode.preview']")
    expect(TILE).toContain("['live', 'canvas.editor.mode.live']")
    expect(TILE).toContain("['edit', 'canvas.editor.mode.edit']")
    expect(TILE).toContain('preview={previewMode}')
  })

  it('放大钮在卡片右上角，不在编辑器内部：编辑器只听外部传进来的全屏状态', () => {
    expect(TILE).toContain('className="dsh-canvas-card-editbtn"') // 卡头那一行
    expect(TILE).toContain('canvas.editor.fullscreen')
    expect(TILE).toContain('onFullscreenChange={setEditorFullscreen}')
    // 卡上受控时，编辑器自己不再画那枚钮。
    expect(EDITOR).toContain('{controlled ? null : (')
    expect(EDITOR).toContain('onFullscreenChange?.(next)')
  })

  it('全屏层铺满视口，Esc 可退', () => {
    expect(EDITOR).toContain('createPortal(')
    expect(EDITOR).toContain('dsh-canvas-mdeditor-full')
    expect(EDITOR).toContain("event.key === 'Escape'")
    expect(STYLES).toContain('.dsh-canvas-mdeditor-full{position:fixed;inset:0')
    expect(EDITOR).toContain('canvas.editor.fullscreen')
    expect(EDITOR).toContain('canvas.editor.exitFullscreen')
  })

  it('编辑器 CSS 随画布那张注入表进页面', () => {
    expect(CSS).toContain('MD_EDITOR_CSS')
    expect(CSS).toContain('.w-md-editor')
    expect(STYLES).toContain('MD_EDITOR_CSS')
  })

  it('全屏层带主题变量与不透明底色，滚轮不回画布', () => {
    expect(EDITOR).toContain('className="dsh-canvas-root dsh-canvas-mdeditor-full"')
    expect(STYLES).toContain('background:var(--dsh-surface,#EBEEF2)')
    expect(EDITOR).toContain('onWheel={(event) => event.stopPropagation()}')
  })

  it('编辑器自己会滚的面归它自己：画布的 wheelOwner 名单里有它们', () => {
    const WHEEL = read('../../../../src/client/canvas/board/wheel-owner.ts')
    expect(WHEEL).toContain('.w-md-editor-area')
    expect(WHEEL).toContain('.w-md-editor-preview')
  })

  it('去掉编辑器内置的那枚透明全屏钮，只留本组件的 portal', () => {
    expect(EDITOR).toContain("command.keyCommand === 'fullscreen' || command.keyCommand === 'preview' ? false : command")
    expect(EDITOR).not.toContain('fullscreen={fullscreen}')
  })
})
