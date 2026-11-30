/**
 * 文本卡编辑器的接线判据（开源 WYSIWYG 编辑器 @mdxeditor/editor）。
 *
 * 四件事只会在浏览器里看得见，Node 里没有 DOM，所以按本仓库的老规矩读源码文本钉住：
 *
 * 1. 用的是开源 WYSIWYG 编辑器本体（MDXEditor），编辑区就是渲染后的文档，没有左右分栏；
 * 2. 相对路径的插图经 imagePreviewHandler 换写成工作区路由；
 * 3. 拖的是卡片：编辑区的指针在编辑器里截断，卡片拖拽交给名字行与边框；
 * 4. 一按编辑区就选中卡片（提示词框跟着出现），右上角放大钮进全屏。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), 'utf8')
const EDITOR = read('../../../../src/client/artifact/editing/markdown-editor.tsx')
const TILE = read('../../../../src/client/canvas/card/card-tile.tsx')
const STYLES = read('../../../../src/client/ui/styles.ts')
const CSS = read('../../../../src/client/ui/mdx-editor-css.ts')

describe('文本卡：所见即所得编辑器的接线', () => {
  it('用 MDXEditor 本体，编辑区就是渲染后的文档，没有左右分栏', () => {
    expect(EDITOR).toContain("from '@mdxeditor/editor'")
    expect(EDITOR).toContain('<Editor')
    expect(EDITOR).toContain('markdown={value}')
    expect(EDITOR).toContain('headingsPlugin()')
    expect(EDITOR).toContain('tablePlugin()')
    // 没有 MDEditor 那套 preview 模式 / 左右分栏。
    expect(EDITOR).not.toContain('preview="live"')
    expect(EDITOR).not.toContain('preview={preview}')
  })

  it('相对路径插图走 imagePreviewHandler 换写', () => {
    expect(EDITOR).toContain('imagePreviewHandler: async (source) => imageSrc(source) ?? source')
  })

  it('空行最左侧的「+」点开工具栏：标题/列表/代码块/引用/表格/图片 + 行内格式', () => {
    expect(EDITOR).toContain('function BlockInsert(')
    expect(EDITOR).toContain("'.dsh-canvas-wysiwyg'")
    expect(EDITOR).toContain('insertMarkdown(markdown)')
    // 卡片在 transform 层里，用 offsetTop（布局坐标、不受缩放影响）而不是
    // getBoundingClientRect（屏幕坐标），再减去内容区滚动；全屏因此也对。
    expect(EDITOR).toContain('top += cursor.offsetTop')
    expect(EDITOR).toContain('top -= content instanceof HTMLElement ? content.scrollTop : 0')
    expect(EDITOR).not.toContain('range.getBoundingClientRect()')
    expect(EDITOR).toContain("host.addEventListener('scroll', schedule, true)")
    expect(EDITOR).toContain('window.requestAnimationFrame(measure)')
    expect(EDITOR).toContain("['▦', '| 列 1 | 列 2 |\\n| --- | --- |\\n|  |  |', '表格']")
    expect(EDITOR).toContain("['▣', '![图片](图片.png)', '图片']")
    for (const glyph of ['H1', 'H2', 'H3', 'H4', 'H5', 'H6', '1.', '•', '☑', '{}', '❝']) {
      expect(EDITOR).toContain(`['${glyph}',`)
    }
    for (const glyph of ['B', 'S', 'I', '</>', 'U']) {
      expect(EDITOR).toContain(`['${glyph}',`)
    }
    expect(STYLES).toContain('.dsh-canvas-blockinsert-row')
    expect(STYLES).toContain('.dsh-canvas-blockinsert-menu')
  })

  it('编辑器没有顶部工具条：格式靠 markdown 快捷输入', () => {
    expect(EDITOR).not.toContain('toolbarPlugin(')
    expect(EDITOR).toContain('markdownShortcutPlugin()')
    expect(STYLES).not.toContain('.dsh-canvas-mdeditor .mdxeditor-toolbar')
  })

  it('拖动的是卡片，但编辑区归编辑器：按下不能被卡片的指针捕获吃掉', () => {
    expect(EDITOR).toContain("'.dsh-canvas-wysiwyg'")
    expect(EDITOR).toContain('closest(EDIT_SURFACES)')
    expect(TILE).toContain('onPointerDown={pointerDown}')
    expect(TILE).toContain('onPointerMove={pointerMove}')
    expect(TILE).toContain('onPointerUp={pointerUp}')
  })

  it('卡片缩放编辑器跟着变：高度交给卡面，编辑器填满那块地方', () => {
    expect(TILE).toContain('<MarkdownEditor')
    expect(EDITOR).toContain("height = '100%'")
    expect(EDITOR).toContain('style={fullscreen ? undefined : { height }}')
    // 全屏整条链 flex 铺满，不写百分比高度。
    expect(STYLES).toContain('.dsh-canvas-mdeditor-full .dsh-canvas-mdeditor{flex:1 1 auto;min-height:0;height:auto;display:flex;flex-direction:column}')
  })

  it('编辑区里一按就选中卡片，底部提示词框不用先点名字行才出现', () => {
    expect(EDITOR).toContain('onInteract?.()')
    expect(TILE).toContain('onInteract={() => onSelect(card.id)}')
  })

  it('放大钮在卡片右上角，全屏层铺满视口，Esc 可退', () => {
    expect(TILE).toContain('canvas.editor.fullscreen')
    expect(EDITOR).toContain('createPortal(')
    expect(EDITOR).toContain('dsh-canvas-mdeditor-full')
    expect(EDITOR).toContain("event.key === 'Escape'")
    expect(STYLES).toContain('.dsh-canvas-mdeditor-full{position:fixed;inset:0')
  })

  it('卡头不再有预览/同屏/编辑那三枚模式钮', () => {
    expect(TILE).not.toContain('dsh-canvas-card-modes')
    expect(TILE).not.toContain('ModeIcon')
    expect(TILE).not.toContain('previewMode')
  })

  it('全屏层带主题变量与不透明底色，滚轮不回画布', () => {
    expect(EDITOR).toContain('className="dsh-canvas-root dsh-canvas-mdeditor-full"')
    expect(STYLES).toContain('background:var(--dsh-surface,#EBEEF2)')
    expect(EDITOR).toContain('onWheel={(event) => event.stopPropagation()}')
  })

  it('编辑器 CSS 随画布那张注入表进页面', () => {
    expect(CSS).toContain('MDX_EDITOR_CSS')
    expect(CSS).toContain('.mdxeditor')
    expect(STYLES).toContain('MDX_EDITOR_CSS')
  })
})
