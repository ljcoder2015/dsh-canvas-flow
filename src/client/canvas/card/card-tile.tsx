/**
 * dsh-canvas — one card on the board.
 *
 * 400×252（或按产物比例）的卡面；`core/canvas/card-size.ts` 是尺寸的唯一真源，宿主
 * 排位与浏览器画图读的是同一个函数。两张卡面：名字行与产物预览。
 *
 * 名字行可以就地改名（F1.12）：按下即抬手切入输入框，拖动仍然是拖卡片。文本卡的
 * 预览区同理——按下即抬手进入**就地编辑**：左边写 markdown，右边实时渲染，编辑与
 * 预览同屏，不再有「预览 / 编辑」两档切换。停手自动落盘，⌘/Ctrl+S 立刻写，Esc 收尾。
 * 文本卡的右下角还有一枚缩放把柄，拖它自由改宽高，落点夹进合法区间后写回卡片记录。
 *
 * 卡上其余的状态都留在宿主那边：会话 running 时 card-state 亮起流光，那是唯一的
 * 「正在产出」信号；卡面自己不另设灯、不猜会话。
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { BoardCard, CardSize, CardSummary, Point } from '../../../types.ts'
import type { CardState } from '../../wire/session-read.ts'
import type { CanvasBridge } from '../../wire/bridge.ts'
import type { Translate } from '../../ui/locales.ts'
import { renderMarkdown } from '../../artifact/viewers/markdown.ts'
import { markdownImageSrc } from '../../artifact/viewers/markdown-image.ts'
import { AUTOSAVE_SETTLE_MS } from '../../artifact/editing/autosave.ts'
import { MarkdownEditor } from '../../artifact/editing/markdown-editor.tsx'
import { useDesignShot, useWebAppHtml } from './card-shot.ts'
import { useDesignEngineWarmup } from './design-warmup.ts'
import { useAspectReport, useMediaAsset } from './card-media.ts'
import { mediaFaceOf, type MediaAsset, type MediaFace } from './media-face.ts'
import { clampCardSize, sizeOfCard } from '../../../core/canvas/card/card-size.ts'

/** Props of one board tile. */
export interface CardTileProps {
  card: BoardCard
  /** Derived from the card's session and its file (see `session-read.ts`). */
  state: CardState
  /** The artifact's digest, once read; the preview shows its outline. */
  summary: CardSummary | undefined
  /** 画布所在项目：设计截图与应用迷你帧都要拿它读产物。 */
  projectId: string
  bridge: CanvasBridge
  selected: boolean
  /** Which port the user is currently dragging a source edge from, if any. */
  connecting: 'in' | 'out' | undefined
  /** 连线拖拽悬停在卡片上：碰撞高亮，放手就在它身上结关联。 */
  linkOver: boolean
  /** Board zoom, so a pointer delta in screen px becomes a canvas delta. */
  zoom: number
  t: Translate
  onSelect: (cardId: string) => void
  /** Commit a drag. */
  onMove: (cardId: string, position: Point) => void
  /** Called while a drag is in flight so the source edges can follow the card; `undefined` ends it. */
  onDragMove: (cardId: string, position: Point | undefined) => void
  /** Start dragging a source edge from one of this card's ports. */
  onConnectStart: (cardId: string, side: 'in' | 'out', at: { clientX: number; clientY: number }) => void
  /** Finish a source edge on one of this card's ports. */
  onConnectDrop: (cardId: string, side: 'in' | 'out') => void
  /** Double-click: select the card and open its artifact fullscreen (F3.8). */
  onActivate: (cardId: string) => void
  /** Commit a new name (F1.12). The host settles the path and answers with the card. */
  onRename: (cardId: string, name: string) => void
  /** Commit a user-resized size (text cards). The host clamps and persists it. */
  onResize: (cardId: string, size: CardSize) => void
  /** A text write landed on the card; the board re-reads what it draws from this. */
  onSaved: () => void
}

/** Up to four preview lines: the artifact's outline, or a fallback. */
function previewLines(summary: CardSummary | undefined, fallback: string): string[] {
  if (summary === undefined) return [fallback]
  const outline = summary.outline.filter((line) => line.trim() !== '').slice(0, 4)
  if (outline.length > 0) return outline
  const prose = summary.summary.split(/\r?\n/).filter((line) => line.trim() !== '')
  return prose.length > 0 ? prose.slice(0, 4) : [fallback]
}

/**
 * 补齐被截断的 markdown 围栏。
 * `head` 是按字符数硬切的，可能正好落在一段未闭合的 ``` 围栏中间；不补的话，
 * 渲染器把围栏记号当正文画出来。围栏记号出现奇数次＝有一段没闭合，补一个收尾。
 */
function balancedFences(head: string): string {
  const marks = head.match(/```/g)?.length ?? 0
  return marks % 2 === 1 ? `${head}\n\`\`\`` : head
}

/** 应用卡的迷你帧：入口页跑在一个缩到一半的沙箱 iframe 里，不接指针、不进 Tab 序。 */
function FramePreview({ html, title }: { html: string; title: string }) {
  return (
    <div className="dsh-canvas-card-frame">
      <iframe
        title={title}
        // 与全屏预览同一副锁（opaque origin + 放行弹窗）：全屏路径验证过的组合，
        // 迷你帧不发明自己的沙箱规则。
        sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
        srcDoc={html}
        tabIndex={-1}
      />
    </div>
  )
}

/**
 * 媒体卡的面：产物自己（图片 / 视频 / 音频）。
 *
 * 画哪个元素、谁吃指针这两条判断都在 `media-face.ts` 里（那里也写了理由）；这里只负责
 * 把元素摆上去，以及把「没有东西可画」翻成一句人话——与全屏预览用同一批文案，免得
 * 同一件事在两个地方说成两句不同的话。
 */
function MediaPreview({ asset, face, t }: { asset: MediaAsset; face: MediaFace; t: Translate }) {
  if (asset.status === 'absent') return <div className="dsh-canvas-card-note">{t('canvas.viewer.absent')}</div>
  if (asset.status === 'too-large') return <div className="dsh-canvas-card-note">{t('canvas.viewer.tooLarge')}</div>
  if (asset.status !== 'ready') return null

  // 有控件的元素自己吃掉 pointerdown（不吃的话按播放键会变成拖卡片，见 media-face.ts）；
  // 图片没有控件，于是不挂这一段——它的指针照旧留给卡片：点＝选中、拖＝拖卡。
  const hold = face.controls ? { onPointerDown: (event: React.PointerEvent) => event.stopPropagation() } : {}

  if (face.element === 'audio') {
    return (
      <div className="dsh-canvas-card-media-audio">
        <audio src={asset.dataUrl} controls {...hold} />
      </div>
    )
  }
  if (face.element === 'video') return <video className="dsh-canvas-card-media" src={asset.dataUrl} controls {...hold} />
  return <img className="dsh-canvas-card-media" src={asset.dataUrl} alt="" draggable={false} />
}

/** Render one artifact card. */
export function CardTile(props: CardTileProps) {
  const {
    card, state, summary, projectId, bridge, selected, connecting, linkOver, zoom, t,
    onSelect, onMove, onDragMove, onConnectStart, onConnectDrop, onActivate, onRename, onResize, onSaved,
  } = props
  const [offset, setOffset] = useState<Point | undefined>(undefined)
  const drag = useRef<{ x: number; y: number; moved: boolean; name: boolean; preview: boolean } | undefined>(undefined)

  /**
   * 名字面上的就地改名（F1.12）。判据落在既有那条 `moved` 上：没动过＝点，动过＝拖。
   * 输入框是非受控的，值只在提交那一刻读——粗体光标、IME 組字与全选交给浏览器。
   */
  const [renaming, setRenaming] = useState(false)
  const nameRef = useRef<HTMLDivElement | null>(null)
  const previewRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)
  const cancelled = useRef(false)

  useEffect(() => {
    if (!renaming) return
    const input = inputRef.current
    if (input === null) return
    input.focus()
    input.select()
  }, [renaming])

  const commitRename = (value: string) => {
    setRenaming(false)
    if (cancelled.current) {
      cancelled.current = false
      return
    }
    const wanted = value.trim()
    if (wanted === '' || wanted === card.name) return
    onRename(card.id, wanted)
  }

  // ── 手拖缩放（仅文本卡）───────────────────────────────────────────────────
  const [sizeOverride, setSizeOverride] = useState<CardSize | undefined>(undefined)
  const resized = useRef<CardSize | undefined>(undefined)
  const resizing = useRef<{ x: number; y: number; width: number; height: number } | undefined>(undefined)

  const resizeDown = (event: React.PointerEvent<HTMLSpanElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    event.preventDefault()
    onSelect(card.id)
    resizing.current = { x: event.clientX, y: event.clientY, width: size.width, height: size.height }
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  const resizeMove = (event: React.PointerEvent<HTMLSpanElement>) => {
    const started = resizing.current
    if (started === undefined) return
    const next = clampCardSize(started.width + (event.clientX - started.x) / zoom, started.height + (event.clientY - started.y) / zoom)
    resized.current = next
    setSizeOverride(next)
  }
  const resizeUp = (event: React.PointerEvent<HTMLSpanElement>) => {
    const started = resizing.current
    resizing.current = undefined
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (started === undefined) return
    const landed = resized.current
    resized.current = undefined
    setSizeOverride(undefined)
    if (landed !== undefined) onResize(card.id, landed)
  }

  // ── 就地编辑（仅文本卡）：左边写、右边实时渲染，同屏所见即所得 ────────────────
  const [editing, setEditing] = useState(false)
  /** 放大钮挂在卡头右上角；开着的是同一份草稿，只是搬进铺满视口的那一层。 */
  const [editorFullscreen, setEditorFullscreen] = useState(false)
  const [textLoading, setTextLoading] = useState(false)
  const [draft, setDraft] = useState('')
  const draftRef = useRef('')
  const savedRef = useRef('')
  const [textError, setTextError] = useState('')
  const saveTimer = useRef<number | undefined>(undefined)
  const writing = useRef(false)

  useEffect(() => () => {
    if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current)
  }, [])

  const flushText = async (text: string): Promise<void> => {
    if (writing.current) return
    writing.current = true
    setTextError('')
    try {
      await bridge.writeText(projectId, card.id, text)
      savedRef.current = text
      onSaved()
    } catch (reason: unknown) {
      setTextError(reason instanceof Error ? reason.message : t('canvas.error.unknown'))
    } finally {
      writing.current = false
    }
  }

  const beginEdit = (): void => {
    if (kind !== 'markdown' || editing) return
    setEditing(true)
    setTextError('')
    setTextLoading(true)
    draftRef.current = ''
    savedRef.current = ''
    setDraft('')
    void bridge.readArtifact(projectId, card.id).then(
      (view) => {
        const text = view.text ?? ''
        draftRef.current = text
        savedRef.current = text
        setDraft(text)
        setTextLoading(false)
      },
      (reason: unknown) => {
        setTextError(reason instanceof Error ? reason.message : t('canvas.error.unknown'))
        setTextLoading(false)
      },
    )
  }

  const endEdit = (): void => {
    if (saveTimer.current !== undefined) {
      window.clearTimeout(saveTimer.current)
      saveTimer.current = undefined
    }
    if (draftRef.current !== savedRef.current) void flushText(draftRef.current)
    setEditing(false)
    setEditorFullscreen(false)
    setTextError('')
  }

  const changeDraft = (value: string): void => {
    draftRef.current = value
    setDraft(value)
    if (saveTimer.current !== undefined) window.clearTimeout(saveTimer.current)
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined
      void flushText(draftRef.current)
    }, AUTOSAVE_SETTLE_MS)
  }

  // ⌘/Ctrl+S：编辑面上是「立刻写」，停止的 800ms 节流在这一按里作废。
  useEffect(() => {
    if (!editing) return
    const onKey = (event: KeyboardEvent): void => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 's') return
      event.preventDefault()
      if (saveTimer.current !== undefined) {
        window.clearTimeout(saveTimer.current)
        saveTimer.current = undefined
      }
      void flushText(draftRef.current)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const position = offset ?? card.position
  const lines = previewLines(summary, card.kindLabel)
  // 唯一尺寸来源：用户拖过角就按那个尺寸，其余按产物比例或默认 16:9。
  const size = sizeOverride ?? sizeOfCard(card)

  // ── 预览按 kind 分派 ────────────────────────────────────────────────────────
  // kind 以盘面证据（summary）为准：旧板上的记录可能盖着归并前的章（site/webapp），
  // 重探出来的 kind 才是当前的类型表认的那一个（app）。
  const kind = summary?.kind ?? card.kind
  const mdHtml = useMemo(
    () =>
      kind === 'markdown' && summary !== undefined && summary.head !== ''
        ? renderMarkdown(balancedFences(summary.head), {
            imageSrc: (src) => markdownImageSrc(projectId, card.file, src),
          })
        : '',
    [kind, summary, projectId, card.file],
  )
  const mediaFace = mediaFaceOf(kind)
  const media = useMediaAsset(bridge, projectId, card.id, summary?.bytes ?? 0, mediaFace !== undefined && summary !== undefined)
  useAspectReport(bridge, projectId, card.id, media, mediaFace, card.aspect)
  const designShot = useDesignShot(bridge, projectId, card.id, summary?.bytes ?? 0, kind === 'design' && summary !== undefined)
  useDesignEngineWarmup(kind === 'design' && designShot !== undefined)
  const frameHtml = useWebAppHtml(bridge, projectId, card.id, summary?.bytes ?? 0, kind === 'app' && summary !== undefined)

  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return
    event.stopPropagation()
    onSelect(card.id)
    drag.current = {
      x: event.clientX,
      y: event.clientY,
      moved: false,
      name: nameRef.current !== null && event.target instanceof Node && nameRef.current.contains(event.target),
      preview: previewRef.current !== null && event.target instanceof Node && previewRef.current.contains(event.target),
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const started = drag.current
    if (started === undefined) return
    const dx = (event.clientX - started.x) / zoom
    const dy = (event.clientY - started.y) / zoom
    if (!started.moved && Math.abs(dx) + Math.abs(dy) < 3) return
    started.moved = true
    const next = { x: card.position.x + dx, y: card.position.y + dy }
    setOffset(next)
    onDragMove(card.id, next)
  }

  const pointerUp = (event: React.PointerEvent<HTMLDivElement>) => {
    const started = drag.current
    drag.current = undefined
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (started === undefined || !started.moved) {
      setOffset(undefined)
      if (started?.name === true) {
        cancelled.current = false
        setRenaming(true)
      } else if (started?.preview === true) {
        // 文本卡正文上「按下即抬手」＝ 进去就地编辑；拖动依旧是拖卡片。
        beginEdit()
      }
      return
    }
    const landed = offset
    setOffset(undefined)
    onDragMove(card.id, undefined)
    if (landed !== undefined) onMove(card.id, { x: Math.round(landed.x), y: Math.round(landed.y) })
  }

  const className = ['dsh-canvas-card']
  if (selected) className.push('is-selected')
  if (linkOver) className.push('is-link-over')
  if (state === 'missing') className.push('is-absent')
  if (state === 'running') className.push('is-working')
  if (editing) className.push('is-editing')

  return (
    <div
      className={className.join(' ')}
      style={{ left: `${position.x}px`, top: `${position.y}px`, width: `${size.width}px`, height: `${size.height}px` }}
      aria-busy={state === 'running'}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={pointerUp}
      onDoubleClick={() => { if (!editing) onActivate(card.id) }}
      role="button"
      tabIndex={0}
      title={card.file}
    >
      {state === 'running' ? <span className="dsh-canvas-shimmer" aria-hidden="true" /> : null}

      <div className="dsh-canvas-card-head">
        {renaming ? (
          <input
            className="dsh-canvas-card-namefield"
            ref={inputRef}
            defaultValue={card.name}
            aria-label={t('canvas.card.rename')}
            spellCheck={false}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => {
              event.stopPropagation()
              if (event.key === 'Enter') {
                event.preventDefault()
                commitRename(event.currentTarget.value)
              } else if (event.key === 'Escape') {
                event.preventDefault()
                cancelled.current = true
                setRenaming(false)
              }
            }}
            onBlur={(event) => commitRename(event.currentTarget.value)}
          />
        ) : (
          <div className="dsh-canvas-card-name" ref={nameRef} title={`${card.name} · ${card.file}`}>
            {card.name}
          </div>
        )}
        {kind === 'markdown' && !renaming ? (
          <button
            type="button"
            className="dsh-canvas-card-editbtn"
            title={editing ? t('canvas.card.editDone') : t('canvas.card.inlineEdit')}
            aria-label={editing ? t('canvas.card.editDone') : t('canvas.card.inlineEdit')}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              if (editing) endEdit()
              else void beginEdit()
            }}
          >
            {editing ? '✓' : '✎'}
          </button>
        ) : null}
        {/* 放大编辑器：从编辑器内部挪到卡片右上角。没在编辑时点它，先开编辑器再直接
            进全屏；工具条那枚内置的全屏钮已经用 commandsFilter 去掉，这里是唯一入口。 */}
        {kind === 'markdown' && !renaming ? (
          <button
            type="button"
            className="dsh-canvas-card-editbtn"
            title={editorFullscreen ? t('canvas.editor.exitFullscreen') : t('canvas.editor.fullscreen')}
            aria-label={editorFullscreen ? t('canvas.editor.exitFullscreen') : t('canvas.editor.fullscreen')}
            onPointerDown={(event) => event.stopPropagation()}
            onDoubleClick={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation()
              if (editorFullscreen) {
                setEditorFullscreen(false)
                return
              }
              if (!editing) void beginEdit()
              setEditorFullscreen(true)
            }}
          >
            {editorFullscreen ? '⤡' : '⛶'}
          </button>
        ) : null}
      </div>

      <div className="dsh-canvas-card-preview" ref={previewRef}>
        {editing ? (
          <div className="dsh-canvas-card-edit">
            {textError !== '' ? <div className="dsh-canvas-card-edit-error">{textError}</div> : null}
            {textLoading ? (
              <div className="dsh-canvas-card-note">{t('canvas.viewer.loading')}</div>
            ) : (
              <MarkdownEditor
                value={draft}
                onChange={changeDraft}
                imageSrc={(src) => markdownImageSrc(projectId, card.file, src)}
                t={t}
                fullscreen={editorFullscreen}
                onFullscreenChange={setEditorFullscreen}
              />
            )}
          </div>
        ) : mdHtml !== '' ? (
          // 文本卡片：最新原文的头部（host 截取），渲染成 markdown——大纲行是目录，
          // 这才是文章本身。
          <div className="dsh-canvas-card-md" dangerouslySetInnerHTML={{ __html: mdHtml }} />
        ) : media !== undefined && mediaFace !== undefined && media.status !== 'empty' ? (
          <MediaPreview asset={media} face={mediaFace} t={t} />
        ) : kind === 'design' && designShot !== undefined ? (
          <img className="dsh-canvas-card-shot" src={designShot} alt="" draggable={false} />
        ) : kind === 'app' && frameHtml !== undefined ? (
          <FramePreview html={frameHtml} title={card.name} />
        ) : (
          lines.map((line, index) => (
            <div className="dsh-canvas-card-preview-line" key={`${index}:${line}`}>
              {line}
            </div>
          ))
        )}
      </div>

      {/* 文本卡右下角的缩放把柄：拖动改宽高，夹进合法区间后写回卡片记录。 */}
      {kind === 'markdown' && !renaming ? (
        <span
          className="dsh-canvas-card-resize"
          role="button"
          aria-label={t('canvas.card.resize')}
          title={t('canvas.card.resize')}
          onPointerDown={resizeDown}
          onPointerMove={resizeMove}
          onPointerUp={resizeUp}
          onPointerCancel={resizeUp}
          onDoubleClick={(event) => event.stopPropagation()}
        />
      ) : null}

      {/* Ports: `out` declares this card as material, `in` declares it as the consumer. */}
      <span
        className="dsh-canvas-port"
        data-side="out"
        role="button"
        title={t('canvas.action.link')}
        onPointerDown={(event) => {
          event.stopPropagation()
          onConnectStart(card.id, 'out', event)
        }}
        onPointerUp={(event) => {
          event.stopPropagation()
          onConnectDrop(card.id, 'out')
        }}
      >
        +
      </span>
      <span
        className="dsh-canvas-port"
        data-side="in"
        role="button"
        title={t('canvas.action.link')}
        onPointerUp={(event) => {
          event.stopPropagation()
          onConnectDrop(card.id, 'in')
        }}
        onPointerDown={(event) => {
          event.stopPropagation()
          onConnectStart(card.id, 'in', event)
        }}
      >
        {connecting === undefined ? '+' : '→'}
      </span>
    </div>
  )
}
