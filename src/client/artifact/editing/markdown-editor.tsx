/**
 * dsh-canvas — 文本卡的编辑器：开源的 `@mdxeditor/editor`（MIT），真·所见即所得。
 *
 * 没有「左边写源码、右边看预览」两栏：编辑区就是渲染后的文档，打字即所见。底层仍是
 * markdown 文件（`value` / `onChange` 都是 markdown 文本），MDXEditor 负责 DOM ↔ markdown
 * 的往返；相对路径的插图经 `imagePreviewHandler` 换写成工作区路由。
 *
 * 三件事由这一层钉住：
 *
 * 1. **拖的是卡片，不是编辑器**：编辑区里的指针在这里截断（卡片拖拽只交给名字行与边框）。
 * 2. **卡片缩放，编辑器跟着变**：高度交给卡面（`height` 是 CSS 尺寸），编辑器填满那块地方。
 * 3. **右上角放大钮**：点一下把同一份草稿搬进铺满视口的 portal；再点或 Esc 回卡上。
 */
import { useEffect, useRef, useState } from 'react'
import type { ComponentType } from 'react'
import { createPortal } from 'react-dom'
import {
  MDXEditor,
  headingsPlugin,
  listsPlugin,
  linkPlugin,
  linkDialogPlugin,
  imagePlugin,
  tablePlugin,
  codeBlockPlugin,
  codeMirrorPlugin,
  quotePlugin,
  markdownShortcutPlugin,
} from '@mdxeditor/editor'
import type { Translate } from '../../ui/locales.ts'

/** 编辑器只用得上的 props；NodeNext / CJS 包解析下按结构声明，避免拖进包的类身份。 */
interface EditorProps {
  markdown: string
  onChange?: (markdown: string) => void
  plugins?: readonly unknown[]
  contentEditableClassName?: string
  className?: string
  autoFocus?: boolean
}
const Editor = MDXEditor as unknown as ComponentType<EditorProps & { ref?: React.Ref<EditorHandle> }>

/** 编辑器的两只手：在空行插入一块内容，以及把焦点还给编辑区。 */
interface EditorHandle {
  insertMarkdown(value: string): void
  focus(callbackFn?: () => void): void
}

/**
 * 空行最左侧的「+」与插入菜单（Notion 风格）。
 *
 * 只在光标落在空行时出现：从 selection 找到内容区里那个空块，量它的顶边把「+」摆到
 * 最左侧。菜单里的每一项都是一段 markdown，交给编辑器的 `insertMarkdown` 就地落笔——
 * 产物仍是 markdown 文本，和键盘敲出来的一模一样。
 */
function BlockInsert({ editorRef, hostRef }: { editorRef: React.Ref<EditorHandle>; hostRef: React.RefObject<HTMLDivElement | null> }) {
  const [top, setTop] = useState<number | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const openRef = useRef(false)

  useEffect(() => {
    const host = hostRef.current
    if (host === null) return
    const measure = (): void => {
      if (openRef.current) return // 菜单开着时别因为焦点变化把「+」收掉
      const content = host.querySelector('.mdxeditor-root-contenteditable')
      const selection = window.getSelection()
      if (content === null || selection === null || selection.rangeCount === 0) {
        setTop(undefined)
        return
      }
      const range = selection.getRangeAt(0)
      if (!content.contains(range.startContainer)) {
        setTop(undefined)
        return
      }
      // 找到内容块的直接子级（段落/标题/列表项……），只有空块才给「+」。
      let node: Node | null = range.startContainer
      while (node !== null && node.parentElement !== content) node = node.parentElement
      const block = node as HTMLElement | null
      if (block === null || (block.textContent ?? '').trim() !== '') {
        setTop(undefined)
        return
      }
      setTop(block.getBoundingClientRect().top - host.getBoundingClientRect().top)
    }
    document.addEventListener('selectionchange', measure)
    host.addEventListener('input', measure, true)
    return () => {
      document.removeEventListener('selectionchange', measure)
      host.removeEventListener('input', measure, true)
    }
  }, [hostRef])

  const insert = (markdown: string): void => {
    openRef.current = false
    setOpen(false)
    const editor = (editorRef as React.MutableRefObject<EditorHandle | null>).current
    editor?.focus(() => editor.insertMarkdown(markdown))
  }

  if (top === undefined) return null
  // 工具条分两组：块级（标题/列表/代码块/引用/表格/图片）与行内（粗体/删除线/斜体/代码/下划线）。
  // 每一项都是一段 markdown，交给编辑器的 insertMarkdown 就地落笔。
  const blocks = [
    ['H1', '# ', '一级标题'],
    ['H2', '## ', '二级标题'],
    ['H3', '### ', '三级标题'],
    ['H4', '#### ', '四级标题'],
    ['H5', '##### ', '五级标题'],
    ['H6', '###### ', '六级标题'],
    ['1.', '1. ', '有序列表'],
    ['•', '- ', '无序列表'],
    ['☑', '- [ ] ', '任务列表'],
    ['{}', '```\n', '代码块'],
    ['❝', '> ', '引用'],
    ['▦', '| 列 1 | 列 2 |\n| --- | --- |\n|  |  |', '表格'],
    ['▣', '![图片](图片.png)', '图片'],
  ] as const
  const inlines = [
    ['B', '**粗体**', '粗体'],
    ['S', '~~删除线~~', '删除线'],
    ['I', '*斜体*', '斜体'],
    ['</>', '`代码`', '行内代码'],
    ['U', '<u>下划线</u>', '下划线'],
  ] as const
  return (
    <div className="dsh-canvas-blockinsert" style={{ top: `${top}px` }}>
      <button
        type="button"
        className="dsh-canvas-blockinsert-plus"
        title="插入内容"
        aria-label="插入内容"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          openRef.current = !open
          setOpen(!open)
        }}
      >
        +
      </button>
      {open ? (
        <div className="dsh-canvas-blockinsert-menu" onPointerDown={(event) => event.stopPropagation()}>
          <div className="dsh-canvas-blockinsert-row">
            {blocks.map(([glyph, markdown, label]) => (
              <button type="button" key={glyph} title={label} aria-label={label} onClick={(event) => {
                event.stopPropagation()
                insert(markdown)
              }}>
                {glyph}
              </button>
            ))}
          </div>
          <div className="dsh-canvas-blockinsert-sep" />
          <div className="dsh-canvas-blockinsert-row">
            {inlines.map(([glyph, markdown, label]) => (
              <button type="button" key={glyph} title={label} aria-label={label} onClick={(event) => {
                event.stopPropagation()
                insert(markdown)
              }}>
                {glyph}
              </button>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}

/** 编辑器要的两样东西：草稿与回写；其余是画布上下文。 */
export interface MarkdownEditorProps {
  value: string
  onChange(value: string): void
  /** CSS 高度；卡上给 `100%`，全屏也是 `100%` 的 flex 容器。 */
  height?: string | number
  imageSrc(src: string): string | undefined
  t: Translate
  autoFocus?: boolean
  /** WYSIWYG 只有一面；此 prop 保留只为兼容旧的调用点（卡头已不再有模式钮）。 */
  preview?: 'preview' | 'live' | 'edit'
  fullscreen?: boolean
  onFullscreenChange?(next: boolean): void
  /** 指针落进编辑器时通知外面（卡片据此选中自己、把底部提示词框带出来）。 */
  onInteract?(): void
}

/** 只把编辑区留在编辑器里（没有工具条）；卡片拖拽只交给名字行与边框。 */
const EDIT_SURFACES = '.mdxeditor-root-contenteditable'

export function MarkdownEditor({
  value, onChange, height = '100%', imageSrc, t, autoFocus, fullscreen: external, onFullscreenChange, onInteract,
}: MarkdownEditorProps) {
  const [internalFullscreen, setInternalFullscreen] = useState(false)
  const controlled = onFullscreenChange !== undefined
  const fullscreen = controlled ? (external ?? false) : internalFullscreen
  const setFullscreen = (next: boolean): void => {
    if (controlled) onFullscreenChange?.(next)
    else setInternalFullscreen(next)
  }
  const editorRef = useRef<HTMLDivElement | null>(null)
  const editorHandle = useRef<EditorHandle | null>(null)

  useEffect(() => {
    if (!fullscreen) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        setFullscreen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [fullscreen])

  const editor = (
    <div
      ref={editorRef}
      className="dsh-canvas-mdeditor"
      // 全屏时完全交给 flex 链铺满剩余高度，不写内联 height（会和头部叠加把容器撑出屏）。
      style={fullscreen ? undefined : { height }}
      onPointerDown={(event) => {
        onInteract?.()
        // 文本选择和工具条按钮归编辑器；卡片拖拽归卡片的把柄（名字行、边框）。
        if ((event.target as HTMLElement).closest(EDIT_SURFACES) !== null) event.stopPropagation()
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest(EDIT_SURFACES) !== null) event.stopPropagation()
      }}
      onWheel={(event) => event.stopPropagation()}
    >
      {controlled ? null : (
        <button
          type="button"
          className="dsh-canvas-mdeditor-max"
          title={fullscreen ? t('canvas.editor.exitFullscreen') : t('canvas.editor.fullscreen')}
          aria-label={fullscreen ? t('canvas.editor.exitFullscreen') : t('canvas.editor.fullscreen')}
          onPointerDown={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.stopPropagation()
            setFullscreen(!fullscreen)
          }}
        >
          {fullscreen ? '⤡' : '⛶'}
        </button>
      )}
      <BlockInsert editorRef={editorHandle} hostRef={editorRef} />
      <Editor
        ref={editorHandle}
        markdown={value}
        onChange={(next) => onChange(next)}
        autoFocus={autoFocus ?? !fullscreen}
        className="mdxeditor-full-height dsh-canvas-wysiwyg-shell"
        contentEditableClassName="dsh-canvas-wysiwyg"
        plugins={[
          headingsPlugin(),
          listsPlugin(),
          quotePlugin(),
          linkPlugin(),
          linkDialogPlugin(),
          imagePlugin({
            imagePreviewHandler: async (source) => imageSrc(source) ?? source,
            disableImageResize: true,
          }),
          tablePlugin(),
          codeBlockPlugin({ defaultCodeBlockLanguage: 'text' }),
          codeMirrorPlugin({ codeBlockLanguages: { text: 'Text', js: 'JavaScript', ts: 'TypeScript', json: 'JSON', html: 'HTML', css: 'CSS', bash: 'Bash' } }),
          // 没有 toolbarPlugin：卡上的编辑器不画顶部工具条，格式靠 markdown 快捷输入。
          markdownShortcutPlugin(),
        ] as readonly unknown[]}
      />
    </div>
  )

  if (!fullscreen) return editor
  return createPortal(
    <div
      // `dsh-canvas-root` 把 --dsh-* 那一整套主题变量带进 portal：它挂在 document.body 上，
      // 不在真正的 .dsh-canvas-root 里，少了这个类 --dsh-surface / --dsh-fg 全部落空。
      className="dsh-canvas-root dsh-canvas-mdeditor-full"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      onWheel={(event) => event.stopPropagation()}
    >
      <div className="dsh-canvas-mdeditor-full-head">
        <span>{t('canvas.editor.fullscreenTitle')}</span>
        <button
          type="button"
          className="dsh-canvas-chipbtn"
          onClick={() => setFullscreen(false)}
          title={t('canvas.editor.exitFullscreen')}
        >
          {t('canvas.editor.exitFullscreen')}
        </button>
      </div>
      {editor}
    </div>,
    document.body,
  )
}
