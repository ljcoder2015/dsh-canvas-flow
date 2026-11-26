/**
 * dsh-canvas — 文本卡的编辑器：开源的 `@uiw/react-md-editor`（MIT）。
 *
 * 编辑与预览由编辑器本体的 `preview="live"` 同屏给出：左写 markdown，右边实时渲染。
 * 预览槽换成画布自己的 `renderMarkdown`，于是产物里相对路径的插图仍能换写成工作区
 * 路由——编辑器自带的预览器不认识这张卡在哪个项目、产物叫什么。
 *
 * 三件事由这一层钉住：
 *
 * 1. **拖的是卡片，不是编辑器**：编辑区里的指针事件在这里截断（只截 `.w-md-editor-text`
 *    与预览面），工具条与编辑器边框上的按下仍然冒泡给卡片——那才是拖卡片的把柄。
 * 2. **卡片缩放，编辑器跟着变**：`height` 是 CSS 尺寸（卡面给的是 `100%`），编辑器没有
 *    自己的拖高条，卡片右下角的把柄改的是卡，编辑器只是把卡给的这块地方填满。
 * 3. **右上角的放大钮**：点一下进全屏——同一份草稿搬进铺满视口的 portal，再点（或 Esc）
 *    回卡上；编辑内容、自动保存与图片路由不变。
 */
import { useEffect, useRef, useState } from 'react'
import type { ComponentType, ReactNode } from 'react'
import { createPortal } from 'react-dom'
// 编辑器走包入口；esm 入口 `import './index.css'` 会让 esbuild 额外吐一份 CSS 文件
// （浏览器加载不到，无所谓），真正的样式由 `ui/md-editor-css.ts` 注入。
import * as MDEditorModule from '@uiw/react-md-editor'
import type { Translate } from '../../ui/locales.ts'
import { renderMarkdown } from '../viewers/markdown.ts'

/** 只声明这一面用到的 props；NodeNext 下包的 CJS 默认导出会被推成命名空间，故显式取 default。 */
interface EditorProps {
  value?: string
  onChange?: (value?: string) => void
  preview?: 'preview' | 'live' | 'edit'
  height?: string | number
  visibleDragbar?: boolean
  autoFocus?: boolean
  highlightEnable?: boolean
  components?: { preview?: (source: string) => ReactNode }
  /** 过滤内置命令（全屏那条由本组件自己的 portal 实现，不用编辑器内嵌的那一份）。 */
  commandsFilter?: (command: { keyCommand?: string }) => false | unknown
}
const MDEditor = ((MDEditorModule as unknown as { default?: ComponentType<EditorProps> }).default ??
  MDEditorModule) as ComponentType<EditorProps>

/** 编辑器要的两样东西：草稿与回写；其余是画布上下文。 */
export interface MarkdownEditorProps {
  value: string
  onChange(value: string): void
  /** CSS 高度；卡上给 `100%`，全屏给 `100%` 的 flex 容器。 */
  height?: string | number
  imageSrc(src: string): string | undefined
  t: Translate
  autoFocus?: boolean
  /**
   * 编辑器默认展示的那一面：`preview` 只展开预览（卡上的默认），`live` 左写右预览，
   * `edit` 只写。编辑器工具条上的三枚模式钮仍可在运行中各档之间切。
   */
  preview?: 'preview' | 'live' | 'edit'
  /**
   * 全屏状态可以由外面那张卡来管（放大钮挂在卡头右上角）；给了 `onFullscreenChange`
   * 就只听外部的，编辑器自己不再画那枚钮。弹窗里没外部控制时才用内置的那枚。
   */
  fullscreen?: boolean
  onFullscreenChange?(next: boolean): void
}

/**
 * 编辑器里**自己会吃掉指针**的几块：正文、预览、工具条。
 *
 * 工具条必须在这里截断：按下若冒泡到卡片，卡片的 `pointerDown` 会在自己身上
 * `setPointerCapture`，随后的 pointerup 被重定向回卡片，按钮的 `click` 就永远不响——
 * 症状正是「工具栏点了没反应」。卡片仍然能拖——把柄是名字行与编辑器外面的边框，
 * 不是工具条上那些按钮。
 */
const EDIT_SURFACES = '.w-md-editor-text, .w-md-editor-preview, .w-md-editor-toolbar'

export function MarkdownEditor({
  value, onChange, height = '100%', imageSrc, t, autoFocus, preview = 'live', fullscreen: external, onFullscreenChange,
}: MarkdownEditorProps) {
  const [internalFullscreen, setInternalFullscreen] = useState(false)
  const controlled = onFullscreenChange !== undefined
  const fullscreen = controlled ? (external ?? false) : internalFullscreen
  const setFullscreen = (next: boolean): void => {
    if (controlled) onFullscreenChange?.(next)
    else setInternalFullscreen(next)
  }
  const editorRef = useRef<HTMLDivElement | null>(null)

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
      onPointerDown={(event) => {
        // 文本选择归编辑器；卡片拖拽归卡片的把柄（名字行、工具条与边框）。
        if ((event.target as HTMLElement).closest(EDIT_SURFACES) !== null) event.stopPropagation()
      }}
      onDoubleClick={(event) => {
        if ((event.target as HTMLElement).closest(EDIT_SURFACES) !== null) event.stopPropagation()
      }}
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
      <MDEditor
        value={value}
        onChange={(next) => onChange(next ?? '')}
        preview={preview}
        height={height}
        visibleDragbar={false}
        autoFocus={autoFocus ?? !fullscreen}
        highlightEnable={false}
        // 编辑器自带的那枚全屏钮把 `position:fixed` 的编辑器留在画布 DOM 里：既没有底色
        // （它的 CSS 只给了定位，没给 background），滚轮又会被画布那层原生监听吃掉。
        // 三枚模式钮（edit/live/preview 共用 keyCommand='preview'）也挪到卡头上去——
        // 那里更靠近卡片，且和放大钮排在一起。这里只留本组件自己的放大钮。
        commandsFilter={(command) =>
          command.keyCommand === 'fullscreen' || command.keyCommand === 'preview' ? false : command
        }
        components={{
          preview: (source) => {
            const html = renderMarkdown(source, { imageSrc })
            return <div className="dsh-canvas-md dsh-canvas-mdeditor-preview" dangerouslySetInnerHTML={{ __html: html }} />
          },
        }}
      />
    </div>
  )

  if (!fullscreen) return editor
  return createPortal(
    <div
      // `dsh-canvas-root` 把 --dsh-* 那一整套主题变量带进 portal：它挂在 document.body 上，
      // 不在真正的 .dsh-canvas-root 里，少了这个类 --dsh-surface / --dsh-fg 全部落空，
      // 全屏层就是一张透明的纸（暗色/亮色也跟着宿主切换）。
      className="dsh-canvas-root dsh-canvas-mdeditor-full"
      onPointerDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
      // 滚轮归编辑器自己：React 的 wheel 是被动监听，preventDefault 无效也用不着——
      // 这里只拦冒泡，默认动作（编辑器内滚）照常发生，画布那层不会替它做主。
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
