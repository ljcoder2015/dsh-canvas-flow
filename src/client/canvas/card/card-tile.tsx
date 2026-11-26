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
import { useEffect, useRef, useState } from 'react'
import type { BoardCard, CardSize, CardSummary, Point } from '../../../types.ts'
import type { CardState } from '../../wire/session-read.ts'
import type { CanvasBridge } from '../../wire/bridge.ts'
import type { Translate } from '../../ui/locales.ts'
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
  /** Called while a resize is in flight so the selection cluster (pill + composer) follows; `undefined` ends it. */
  onResizeMove: (cardId: string, size: CardSize | undefined) => void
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
 * 编辑器模式钮的图标：一个外框 + 左右两半，谁展开谁就是实心。
 *
 * - `edit`：左半展开、右半收起（只剩一道竖条）
 * - `live`：两半都展开
 * - `preview`：右半展开、左半收起
 * 用 SVG 而不是字体字形—— glyph 在不同系统上的字形差异很大，而这三枚要一眼看出
 * 「左 / 中 / 右」三种展开收起。
 */
function ModeIcon({ mode }: { mode: 'preview' | 'live' | 'edit' }) {
  const left = mode !== 'preview'
  const right = mode !== 'edit'
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <rect x="0.5" y="1.5" width="11" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1" />
      <rect x="2" y="3" width="3.5" height="6" rx="0.5" fill={left ? 'currentColor' : 'none'} opacity={left ? 1 : 0.35} />
      <rect x="6.5" y="3" width="3.5" height="6" rx="0.5" fill={right ? 'currentColor' : 'none'} opacity={right ? 1 : 0.35} />
    </svg>
  )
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
    onSelect, onMove, onDragMove, onResizeMove, onConnectStart, onConnectDrop, onActivate, onRename, onResize, onSaved,
  } = props
  const [offset, setOffset] = useState<Point | undefined>(undefined)
  const drag = useRef<{ x: number; y: number; moved: boolean; name: boolean } | undefined>(undefined)

  /**
   * 名字面上的就地改名（F1.12）。判据落在既有那条 `moved` 上：没动过＝点，动过＝拖。
   * 输入框是非受控的，值只在提交那一刻读——粗体光标、IME 組字与全选交给浏览器。
   */
  const [renaming, setRenaming] = useState(false)
  const nameRef = useRef<HTMLDivElement | null>(null)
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
    // 每帧把夹过的尺寸报给画布：选中胶囊与底部提示词框按这张卡的实时尺寸重新落位。
    onResizeMove(card.id, next)
  }
  const resizeUp = (event: React.PointerEvent<HTMLSpanElement>) => {
    const started = resizing.current
    resizing.current = undefined
    event.currentTarget.releasePointerCapture(event.pointerId)
    if (started === undefined) return
    const landed = resized.current
    resized.current = undefined
    setSizeOverride(undefined)
    onResizeMove(card.id, undefined)
    if (landed !== undefined) onResize(card.id, landed)
  }

  // kind 以盘面证据（summary）为准：旧板上的记录可能盖着归并前的章（site/webapp），
  // 重探出来的 kind 才是当前类型表认的那一个（app）。
  const kind = summary?.kind ?? card.kind

  // ── 文本卡就是编辑器：挂载即开，默认只展开预览 ────────────────────────────────
  // 不需要「点一下才进入编辑」那一步。编辑器本体一直在卡上，默认 preview 面只看渲染；
  // 要写字时用编辑器工具条上的模式钮切到 live / edit。整篇文字挂载时读一次，之后草稿
  // 由 onChange 接管，停手自动落盘。
  /** 放大钮挂在卡头右上角；开着的是同一份草稿，只是搬进铺满视口的那一层。 */
  const [editorFullscreen, setEditorFullscreen] = useState(false)
  /** 编辑器的模式（预览 / 同屏 / 只写）：三枚钮从工具条挪到卡头，默认只展开预览。 */
  const [previewMode, setPreviewMode] = useState<'preview' | 'live' | 'edit'>('preview')
  const [textLoading, setTextLoading] = useState(kind === 'markdown')
  const [draft, setDraft] = useState(summary?.head ?? '')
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

  // 挂载时把整篇产物读回来。草稿先用摘要里的头部顶上（避免一帧空白），读回后替换成
  // 全文；用户若在读完之前就打了字，那一次回读不覆盖已经写下的内容。
  useEffect(() => {
    if (kind !== 'markdown') return
    let cancelled = false
    setTextLoading(true)
    void bridge.readArtifact(projectId, card.id).then(
      (view) => {
        if (cancelled) return
        const text = view.text ?? ''
        if (draftRef.current === (summary?.head ?? '')) {
          draftRef.current = text
          savedRef.current = text
          setDraft(text)
        }
        setTextLoading(false)
      },
      (reason: unknown) => {
        if (cancelled) return
        setTextError(reason instanceof Error ? reason.message : t('canvas.error.unknown'))
        setTextLoading(false)
      },
    )
    return () => {
      cancelled = true
    }
    // bridge / projectId / card.id 稳定；summary.head 只作初值，不进依赖，免得板面每次
    // 重读都把正在编辑的草稿重置一遍。
  }, [kind, projectId, card.id, bridge])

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
    if (kind !== 'markdown') return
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

  // ── 其余形态的预览分派 ────────────────────────────────────────────────────────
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
  // 文本卡本体就是编辑器，常驻 is-editing（给样式一个稳定的判据，不再随点击翻转）。
  if (kind === 'markdown') className.push('is-editing')

  return (
    <div
      className={className.join(' ')}
      style={{ left: `${position.x}px`, top: `${position.y}px`, width: `${size.width}px`, height: `${size.height}px` }}
      aria-busy={state === 'running'}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onPointerUp={pointerUp}
      onPointerCancel={pointerUp}
      onDoubleClick={() => onActivate(card.id)}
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
        {/* 三枚模式钮：从编辑器工具条挪到卡头、排在放大钮左边。编辑器常驻卡上，
            这里的切换就是改它的 preview 档；工具条那三枚已用 commandsFilter 去掉。 */}
        {kind === 'markdown' && !renaming ? (
          <div className="dsh-canvas-card-modes">
            {(
              [
                ['preview', 'canvas.editor.mode.preview'],
                ['live', 'canvas.editor.mode.live'],
                ['edit', 'canvas.editor.mode.edit'],
              ] as const
            ).map(([mode, key]) => (
              <button
                key={mode}
                type="button"
                className={`dsh-canvas-card-modebtn${previewMode === mode ? ' is-on' : ''}`}
                title={t(key)}
                aria-label={t(key)}
                aria-pressed={previewMode === mode}
                onPointerDown={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation()
                  setPreviewMode(mode)
                }}
              >
                <ModeIcon mode={mode} />
              </button>
            ))}
          </div>
        ) : null}
        {/* 放大编辑器：从编辑器内部挪到卡片右上角。编辑器常驻卡上，这一枚只管把
            同一份草稿搬进铺满视口的那一层；工具条那枚内置全屏钮已用 commandsFilter 去掉。 */}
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
              setEditorFullscreen((value) => !value)
            }}
          >
            {editorFullscreen ? '⤡' : '⛶'}
          </button>
        ) : null}
      </div>

      <div className="dsh-canvas-card-preview">
        {kind === 'markdown' ? (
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
                preview={previewMode}
                fullscreen={editorFullscreen}
                onFullscreenChange={setEditorFullscreen}
              />
            )}
          </div>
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
