/**
 * dsh-canvas — the browser half of the Typert wire contract.
 *
 * The descriptors come from {@link DSH_CANVAS_INVOCATIONS}, the same array the
 * host manifest publishes, so the two halves cannot describe different
 * contracts. What this module adds is the *consumer* face: the two namespace
 * classes the gateway materializes (`canvas`, `card`), keyed by the hex
 * encoding of their service keys.
 *
 * The two hex names (`TypertRemoteNamespace$63616e766173` = "canvas",
 * `$63617264` = "card") are the wire identity of the namespaces. Renaming a
 * service means renaming its hex class here and its `id` in `contract.ts` in
 * the same edit — `tests/contract.spec.ts` pins the pair.
 */
import type { RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import type {
  ArtifactView,
  BoardCard,
  BoardSnapshot,
  BoardSource,
  BundleView,
  CardSize,
  CardSummary,
  ExportResult,
  FolderEntry,
  LastPrompt,
  MediaParams,
  Note,
  PendingIntent,
  Point,
  Project,
  ProjectBinding,
  ReferencedFiles,
  SessionBinding,
  SourceChain,
  StyleProfile,
  Viewport,
  WriteResult,
} from '../../types.ts'
import { DSH_CANVAS_INVOCATIONS, PACKAGE_NAME, type DesignDocumentWire, type DesignEditResultWire, type DesignImageResultWire } from '../../contract.ts'

/** What the browser mounts to obtain `ctx.remote.canvas` and `ctx.remote.card`. */
export const DSH_CANVAS_REMOTE: TypertRemoteContribution = {
  package: PACKAGE_NAME,
  descriptors: DSH_CANVAS_INVOCATIONS,
}

/**
 * The `canvas` namespace — projects, seating, source edges, notes.
 *
 * Every method is the exact shape the host runtime implements: the leading
 * business parameters, the injected trailing `signal` the protocol appends to
 * a cancellable endpoint, and the `RemoteResult` envelope the gateway always
 * returns. Callers that want a plain value or an exception go through
 * `bridge.ts` instead of unwrapping the envelope at each call site.
 */
export interface CanvasFace {
  listProjects(signal?: AbortSignal): Promise<RemoteResult<Project[]>>
  createProject(name: string, path: string, signal?: AbortSignal): Promise<RemoteResult<ProjectBinding>>
  removeProject(projectId: string, signal?: AbortSignal): Promise<RemoteResult<boolean>>
  listFolders(path: string, signal?: AbortSignal): Promise<RemoteResult<FolderEntry[]>>
  setActiveProject(projectId: string, signal?: AbortSignal): Promise<RemoteResult<Project>>
  readBoard(projectId: string, signal?: AbortSignal): Promise<RemoteResult<BoardSnapshot>>
  setViewport(projectId: string, viewport: Viewport, signal?: AbortSignal): Promise<RemoteResult<Project>>
  setStyle(projectId: string, style: StyleProfile, signal?: AbortSignal): Promise<RemoteResult<StyleProfile>>
  moveCard(projectId: string, cardId: string, position: Point, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  arrange(projectId: string, strategy: string, signal?: AbortSignal): Promise<RemoteResult<BoardSnapshot>>
  linkSource(projectId: string, upstream: string, downstream: string, signal?: AbortSignal): Promise<RemoteResult<BoardSource>>
  unlinkSource(projectId: string, sourceId: string, signal?: AbortSignal): Promise<RemoteResult<boolean>>
  getSources(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<SourceChain>>
  reconcile(projectId: string, signal?: AbortSignal): Promise<RemoteResult<BoardSource[]>>
  createNote(projectId: string, text: string, position: Point, signal?: AbortSignal): Promise<RemoteResult<Note>>
  removeNote(projectId: string, noteId: string, signal?: AbortSignal): Promise<RemoteResult<boolean>>
}

/** The `card` namespace — artifact digests, session binding, writes, export. */
export interface CardFace {
  /**
   * `file` is the artifact's project-relative path; the host mints the card id.
   *
   * `spawnStem`（v2.10）：新建判撞的词干——给了它，宿主先对磁盘落定再切绑（已删卡
   * 留下的文件同样占名）；空串/缺省表示精确切绑（资料库「上板」认领确切文件）。
   */
  createCard(projectId: string, file: string, kind: string, position: Point, spawnStem?: string, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  scaffoldWebapp(projectId: string, name: string, position: Point, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  scaffoldGodot(projectId: string, name: string, position: Point, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  scaffoldDesign(projectId: string, name: string, position: Point, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  readDesign(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<DesignDocumentWire>>
  editDesign(projectId: string, cardId: string, ops: unknown[], signal?: AbortSignal): Promise<RemoteResult<DesignEditResultWire>>
  /**
   * 给一张卡生成一张图片（v1.96）：宿主按模型配置生成并落盘到项目里，字节（base64）
   * 随结果带回——设计预览拿它落图片图层；失败走 `ok: false` + `reason`。
   */
  generateImage(projectId: string, cardId: string, prompt: string, signal?: AbortSignal): Promise<RemoteResult<DesignImageResultWire>>
  /** Rename a card (F1.12): the artifact moves with the name, and the card comes back as it now is. */
  renameCard(projectId: string, cardId: string, name: string, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  /**
   * 记下这张卡由哪个模型生成（F2.7）；空串回到「自动挑」。
   *
   * 与 `renameCard` 同一类：改卡片记录上的一个字段，回改完之后的卡。
   */
  setMediaModel(projectId: string, cardId: string, model: string, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  /**
   * 记下这张卡设下的生成参数（媒体编辑台）；空对象清除全部参数。
   *
   * 与 `setMediaModel` 同一类：改卡片记录上的一个字段，回改完之后的卡。
   */
  setMediaParams(projectId: string, cardId: string, params: MediaParams, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  setAspect(projectId: string, cardId: string, aspect: number, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  /** 记下用户手动缩放后的卡片宽高（文本卡）；宿主夹进合法区间后写进记录。 */
  setSize(projectId: string, cardId: string, size: CardSize, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  /**
   * 把本地选中的一个文件导入成这张卡的产物（F2.7）。
   *
   * `content` 是 base64：浏览器手里只有字节，没有路径——这是本机唯一的一条通道，所以
   * 上限（`IMPORT_MAX_BYTES`）在客户端先判一次，别让几十兆走完 wire 再被拒。
   */
  importArtifact(projectId: string, cardId: string, name: string, content: string, signal?: AbortSignal): Promise<RemoteResult<BoardCard>>
  removeCard(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<boolean>>
  removeMissingCards(projectId: string, signal?: AbortSignal): Promise<RemoteResult<number>>
  readSummary(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<CardSummary>>
  readArtifact(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<ArtifactView>>
  /** Every file of an application artifact, for packing into a `.zip` (F10.1). */
  readBundle(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<BundleView>>
  readSources(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<CardSummary[]>>
  referenceFiles(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<ReferencedFiles>>
  injectCard(
    projectId: string,
    cardId: string,
    sourceCardId: string,
    mode: string,
    signal?: AbortSignal,
  ): Promise<RemoteResult<CardSummary>>
  openSession(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<SessionBinding>>
  releaseSession(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<boolean>>
  writeText(projectId: string, cardId: string, content: string, signal?: AbortSignal): Promise<RemoteResult<WriteResult>>
  editText(
    projectId: string,
    cardId: string,
    content: string,
    version: string,
    signal?: AbortSignal,
  ): Promise<RemoteResult<WriteResult>>
  queueIntent(
    projectId: string,
    cardId: string,
    kind: string,
    payload: string,
    image: string,
    signal?: AbortSignal,
  ): Promise<RemoteResult<PendingIntent[]>>
  readPending(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<PendingIntent[]>>
  exportCard(projectId: string, cardId: string, format: string, signal?: AbortSignal): Promise<RemoteResult<ExportResult>>
  publishCard(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<ExportResult>>
  sendMessage(projectId: string, cardId: string, prompt: string, signal?: AbortSignal): Promise<RemoteResult<SessionBinding>>
  readLastPrompt(projectId: string, cardId: string, signal?: AbortSignal): Promise<RemoteResult<LastPrompt>>
}

declare module '@deepseek-ai/dsh-typert-protocol' {
  /** Mounted `canvas` namespace face (hex of "canvas"). */
  interface TypertRemoteNamespace$63616e766173 extends CanvasFace {}
  /** Mounted `card` namespace face (hex of "card"). */
  interface TypertRemoteNamespace$63617264 extends CardFace {}

  interface TypertRemoteMap {
    'canvas/listProjects': CanvasFace['listProjects']
    'canvas/createProject': CanvasFace['createProject']
    'canvas/removeProject': CanvasFace['removeProject']
    'canvas/listFolders': CanvasFace['listFolders']
    'canvas/setActiveProject': CanvasFace['setActiveProject']
    'canvas/readBoard': CanvasFace['readBoard']
    'canvas/setViewport': CanvasFace['setViewport']
    'canvas/setStyle': CanvasFace['setStyle']
    'canvas/moveCard': CanvasFace['moveCard']
    'canvas/arrange': CanvasFace['arrange']
    'canvas/linkSource': CanvasFace['linkSource']
    'canvas/unlinkSource': CanvasFace['unlinkSource']
    'canvas/getSources': CanvasFace['getSources']
    'canvas/reconcile': CanvasFace['reconcile']
    'canvas/createNote': CanvasFace['createNote']
    'canvas/removeNote': CanvasFace['removeNote']

    'card/createCard': CardFace['createCard']
    'card/scaffoldWebapp': CardFace['scaffoldWebapp']
    'card/scaffoldGodot': CardFace['scaffoldGodot']
    'card/scaffoldDesign': CardFace['scaffoldDesign']
    'card/readDesign': CardFace['readDesign']
    'card/editDesign': CardFace['editDesign']
    'card/generateImage': CardFace['generateImage']
    'card/removeCard': CardFace['removeCard']
    'card/setMediaModel': CardFace['setMediaModel']
    'card/setMediaParams': CardFace['setMediaParams']
    'card/setAspect': CardFace['setAspect']
    'card/setSize': CardFace['setSize']
    'card/importArtifact': CardFace['importArtifact']
    'card/removeMissingCards': CardFace['removeMissingCards']
    'card/readSummary': CardFace['readSummary']
    'card/readArtifact': CardFace['readArtifact']
    'card/readBundle': CardFace['readBundle']
    'card/readSources': CardFace['readSources']
    'card/referenceFiles': CardFace['referenceFiles']
    'card/injectCard': CardFace['injectCard']
    'card/openSession': CardFace['openSession']
    'card/releaseSession': CardFace['releaseSession']
    'card/writeText': CardFace['writeText']
    'card/editText': CardFace['editText']
    'card/queueIntent': CardFace['queueIntent']
    'card/readPending': CardFace['readPending']
    'card/exportCard': CardFace['exportCard']
    'card/publishCard': CardFace['publishCard']
    'card/sendMessage': CardFace['sendMessage']
    'card/readLastPrompt': CardFace['readLastPrompt']
  }

  interface TypertRemoteNamespaceMap {
    canvas: CanvasFace
    card: CardFace
  }
}
