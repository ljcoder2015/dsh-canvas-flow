/**
 * dsh-canvas — 媒体卡参数面板的那组参数（媒体编辑台）。
 *
 * 这份参数住在**卡片记录**上（`cardRecord.mediaParams`），由卡面底栏的「参数」面板写入
 * （`setMediaParams`），在**生成的时候**被读出来拼进请求。它是「这张卡怎么做图 / 做片」
 * 的常设设定，与提示词里随口说的那一句不同层：提示词每轮都换，参数设一次就一直生效。
 *
 * **归一是这里的职责**：面板送上来的是一整包用户点过的东西（包括「没设」的字段），写进
 * 记录之前必须在这里收敛成「只存差异」——没设的字段删掉、全没设就是整个不写。这条规则
 * 只在这一处，宿主的 `setMediaParams` 与板面文件的窄读者都调它；抄到第二处就会漂移成
 * 「同一个东西两个来源」。
 *
 * 本模块是纯的：不认识 ctx、不认识卡片、不认识请求体——请求体那一侧在 `core/media/ark.ts`。
 */

/** 图片卡上可设的编辑模式。 */
export const IMAGE_EDIT_MODES = ['inpaint', 'outpaint', 'matting'] as const
export type ImageEditMode = (typeof IMAGE_EDIT_MODES)[number]

/**
 * 图片卡上的**生成参数**档位（面板里的两组 chip）：清晰度、比例。
 *
 * 去向只有一层：两样一起换算成 `arkImageBody` 的 `size`（协议字段，真约束出图的画幅）。
 *
 * 早先这里还有画质、背景、生成数量三组，v1.9x 按方舟的图片生成 API 文档删掉了：
 * - **画质**：协议里没有这个旋钮。它此前是一句追加在 prompt 后的「导演指令」，
 *   而 Seedream 5.x 的清晰度由 `size` 档位决定，多写那句话只是噪音。
 * - **背景**：协议里有 `background`，但只为**透明通道**服务（`auto` / `transparent` /
 *   `opaque`），而面板上的「保留背景 / 透明背景」在文生图里本来就只能是 prompt 里的一句话。
 *   它的语义与协议字段并不一一对应，留着只会让人以为设了「透明」就一定拿到 RGBA 图。
 * - **生成数量**：一张卡一个产物，生成数量写死 1（协议一次本来也只返回一张）。
 *
 * 方舟文档（图片生成 API）给 Seedream 5.5 / 5.0 pro / 5.0 flash 的分辨率档位是
 * `1K` / `1.5K` / `2K`（默认 2K），比例由 `size` 的像素值（宽x高）表达——协议里**没有**
 * 单独的 `ratio` 字段。所以这里的两组 chip 是同一件事的两个维度，见 {@link IMAGE_SIZE_TABLE}。
 */
export const IMAGE_RESOLUTIONS = ['1K', '1.5K', '2K'] as const
export type ImageResolution = (typeof IMAGE_RESOLUTIONS)[number]

/**
 * 出图画幅。顺序即面板顺序，取值即方舟文档里那 8 档（文档的像素映射表就列了这 8 档）。
 *
 * 不列 1:2 / 2:1 / 5:4 这类：协议虽然接受任意 [1/16, 16] 的比例，但文档没有给出它们的
 * 像素映射值，而面板一旦列出就该给出**文档认识的那一个尺寸**，而不是我们自己算一个。
 */
export const IMAGE_RATIOS = ['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'] as const
export type ImageRatio = (typeof IMAGE_RATIOS)[number]

/**
 * 清晰度 × 比例 → 方舟文档给出的 `size` 像素值（宽x高）。
 *
 * 这张表是**照抄**方舟图片生成 API 文档的「分辨率 / 宽高比 / 宽高像素值」映射表，不是
 * 现场算出来的：文档为每档比例给了确定的像素值（例如 2K 16:9 是 2816x1584、21:9 是
 * 3136x1344），自己按面积换算会得到一组「差不多但不相等」的数字，而服务端对总像素区间
 * [921600, 4624220] 是有硬约束的。照抄的好处是每一格都必然合法，也对得上官方示例。
 */
export const IMAGE_SIZE_TABLE: Readonly<Record<ImageResolution, Readonly<Record<ImageRatio, string>>>> = {
  '1K': {
    '1:1': '1024x1024',
    '4:3': '1152x864',
    '3:4': '864x1152',
    '16:9': '1424x800',
    '9:16': '800x1424',
    '3:2': '1248x832',
    '2:3': '832x1248',
    '21:9': '1568x672',
  },
  '1.5K': {
    '1:1': '1536x1536',
    '4:3': '1792x1344',
    '3:4': '1344x1792',
    '16:9': '2048x1152',
    '9:16': '1152x2048',
    '3:2': '1872x1248',
    '2:3': '1248x1872',
    '21:9': '2352x1008',
  },
  '2K': {
    '1:1': '2048x2048',
    '4:3': '2368x1776',
    '3:4': '1776x2368',
    '16:9': '2816x1584',
    '9:16': '1584x2816',
    '3:2': '2496x1664',
    '2:3': '1664x2496',
    '21:9': '3136x1344',
  },
}

/** 没设清晰度时按文档的默认档位（2K）换算比例。 */
export const DEFAULT_IMAGE_RESOLUTION: ImageResolution = '2K'

/**
 * 视频卡上可设的相机模式。
 *
 * 协议层（Seedance 的请求体）只有**一个**相机字段：`camera_fixed` 布尔——「固定机位」。
 * 推、拉、摇这些运镜语言在协议里没有承载位置，它们属于**提示词层**（Seedance 的提示词
 * 指南就是这么教的），所以这里的运镜档位最终由 {@link cameraPromptOf} 变成一句写进
 * prompt 的导演指令，而 `fixed` 由 `arkVideoBody` 变成协议字段。两种去向都必须各自诚实：
 * 把运镜硬塞进协议等于发明一个服务端不认识的字段。
 */
export const CAMERA_MODES = ['fixed', 'push_in', 'pull_out', 'pan_left', 'pan_right', 'tilt_up', 'tilt_down'] as const
export type CameraMode = (typeof CAMERA_MODES)[number]

/** 一张媒体卡上设下的生成参数。每个字段都是「设了才有」，没设即不出现。 */
export interface MediaParams {
  /** 图片编辑模式（仅图片卡）。 */
  editMode?: ImageEditMode
  /** 局部重绘的蒙版：项目相对路径、`https://…` 或 `data:…`（仅图片卡）。 */
  maskPath?: string
  /** 扩图的目标尺寸，如 `2048x2048`；空 = 交给模型（仅图片卡）。 */
  outpaintSize?: string
  /** 首帧参考图（仅视频卡）；与调用方当次给的参考图是同一个槽位。 */
  firstFramePath?: string
  /** 尾帧参考图（仅视频卡）。 */
  lastFramePath?: string
  /** 相机模式（仅视频卡）。 */
  camera?: CameraMode
  /** 清晰度档位（仅图片卡）；与 ratio 一起换算成协议的 `size`。 */
  resolution?: ImageResolution
  /** 出图画幅（仅图片卡）；与 resolution 一起换算成协议的 `size`。 */
  ratio?: ImageRatio
}

/**
 * 记录的**存储形状**：与 {@link MediaParams} 同名字段，但清晰度 / 比例是任意字符串。
 *
 * 为什么要两种形状：清单收窄过（`4K`、1:2 / 2:1 / 5:4 / 4:5 / 9:21 已不在文档的映射表里，
 * 画质 / 背景 / 数量整组删掉了），而卡片记录是**持久化**的。按窄形状去校验，一条带着
 * `4K` 的老记录会让整份存储域打不开（`dsh-storage-domain` 一条不合就拒绝 open）；按宽形状
 * 校验，老记录读得回来，收窄发生在两处读投影上：`normalizeMediaParams`（生成）与
 * `paramsSlotOf`（板面交给浏览器的投影）。
 *
 * 新写入的值只会是窄形状——写入口先归一，所以这个宽类型只描述「磁盘上可能是什么」。
 */
export interface StoredMediaParams {
  editMode?: ImageEditMode
  maskPath?: string
  outpaintSize?: string
  firstFramePath?: string
  lastFramePath?: string
  camera?: CameraMode
  /** 存储里可能是老的 `4K`；清单真源是 {@link IMAGE_RESOLUTIONS}。 */
  resolution?: string
  /** 存储里可能是老的 `1:2`；清单真源是 {@link IMAGE_RATIOS}。 */
  ratio?: string
}

/** 面板送上来的一包原始值：每个字段都可能没设、可能是空串、可能是认不出的档位。 */
export interface RawMediaParams {
  readonly editMode?: unknown
  readonly maskPath?: unknown
  readonly outpaintSize?: unknown
  readonly firstFramePath?: unknown
  readonly lastFramePath?: unknown
  readonly camera?: unknown
  readonly resolution?: unknown
  readonly ratio?: unknown
}

/** 只收非空字符串；其余（空串、空白、非字符串）一律算「没给」。 */
function text(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed === '' ? undefined : trimmed
}

/** 只收清单里的档位；认不出的一律算「没给」，而不是替用户改写成最近似的那一档。 */
function oneOf<T extends string>(value: unknown, modes: readonly T[]): T | undefined {
  return typeof value === 'string' ? (modes.find((mode) => mode === value.trim()) as T | undefined) : undefined
}

/**
 * 把一包原始值收敛成「只存差异」的参数；**全都没设就是 `undefined`**——意思是
 * 「这张卡没有参数」，而不是「有一包空参数」。落进记录的形状因此只有两种：不出现，
 * 或者每一项都真的设过。
 */
export function normalizeMediaParams(raw: RawMediaParams | undefined | null): MediaParams | undefined {
  if (raw === undefined || raw === null) return undefined
  const params: MediaParams = {}
  const editMode = oneOf(raw.editMode, IMAGE_EDIT_MODES)
  if (editMode !== undefined) params.editMode = editMode
  const maskPath = text(raw.maskPath)
  if (maskPath !== undefined) params.maskPath = maskPath
  const outpaintSize = text(raw.outpaintSize)
  if (outpaintSize !== undefined) params.outpaintSize = outpaintSize
  const firstFramePath = text(raw.firstFramePath)
  if (firstFramePath !== undefined) params.firstFramePath = firstFramePath
  const lastFramePath = text(raw.lastFramePath)
  if (lastFramePath !== undefined) params.lastFramePath = lastFramePath
  const camera = oneOf(raw.camera, CAMERA_MODES)
  if (camera !== undefined) params.camera = camera
  const resolution = oneOf(raw.resolution, IMAGE_RESOLUTIONS)
  if (resolution !== undefined) params.resolution = resolution
  const ratio = oneOf(raw.ratio, IMAGE_RATIOS)
  if (ratio !== undefined) params.ratio = ratio
  return Object.keys(params).length === 0 ? undefined : params
}

/**
 * 图片编辑模式写给生图模型的**导演指令**（追加在用户 prompt 之后）。
 *
 * 返回 `''` 表示这句不需要说：没设模式，或者模式本身在协议里有自己的字段（inpaint 的
 * 蒙版走 `mask`，outpaint 的目标尺寸走 `size`，都不靠 prompt 传达）——但「这里只画蒙版
 * 区域」「扩展出去要连成一幅」这句话协议字段替不了，仍然要写。
 */
export function imageEditPromptOf(params: MediaParams | undefined): string {
  switch (params?.editMode) {
    case 'inpaint':
      return '，只重绘蒙版覆盖的区域，蒙版之外的画面保持原样'
    case 'outpaint':
      return params.outpaintSize === undefined
        ? '，将画面向四周自然扩展，扩展部分与原画面风格一致'
        : `，将画面向四周自然扩展至 ${params.outpaintSize}，扩展部分与原画面风格一致`
    case 'matting':
      return '，抠出画面主体，背景置为透明'
    default:
      return ''
  }
}

/**
 * 相机模式的**运镜导演指令**（追加在用户 prompt 之后）。
 *
 * `fixed` 回 `''`：固定机位走协议字段（`camera_fixed`），不是一句话能说清的东西。
 * 其余档位在这里逐字给出——运镜措辞与成片效果强相关，每次生成换一种说法就是换一种片子。
 */
export function cameraPromptOf(camera: CameraMode | undefined): string {
  switch (camera) {
    case 'push_in':
      return '，镜头缓慢平稳地向前推进'
    case 'pull_out':
      return '，镜头缓慢平稳地向后拉远'
    case 'pan_left':
      return '，镜头平稳地向左横摇'
    case 'pan_right':
      return '，镜头平稳地向右横摇'
    case 'tilt_up':
      return '，镜头缓慢平稳地向上摇'
    case 'tilt_down':
      return '，镜头缓慢平稳地向下摇'
    default:
      return ''
  }
}

/**
 * 清单内的档位才算数；清单外的（**老记录**里的 `4K`、`1:2` 等）一律按「没设」处理。
 *
 * 这一层不是防御性编程的装饰，而是一条真实的迁移路径：`resolution` / `ratio` 的清单
 * 收窄过（`4K` 与 1:2 / 2:1 / 5:4 / 4:5 / 9:21 已不在文档的映射表里），而卡片记录是
 * 持久化的——老卡里那个值仍在，直到用户重设一次参数（`normalizeMediaParams` 只在写入口
 * 收敛）。把它当成有效档位去查表，轻则发出一个服务端不认的 `size`，重则查表拿到 undefined。
 */
function knownResolution(value: ImageResolution | undefined): ImageResolution | undefined {
  return value !== undefined && (IMAGE_RESOLUTIONS as readonly string[]).includes(value) ? value : undefined
}

function knownRatio(value: ImageRatio | undefined): ImageRatio | undefined {
  return value !== undefined && (IMAGE_RATIOS as readonly string[]).includes(value) ? value : undefined
}

/**
 * 清晰度 + 比例 → 协议的 `size` 字段值。
 *
 * 三种情形，都照方舟的图片生成 API 文档：
 * - **只设了清晰度**：直接给档位 token（`'1K'` / `'1.5K'` / `'2K'`）。文档的「方式 1」就是
 *   这个：画幅由模型结合提示词决定，档位只约束分辨率量级。
 * - **设了比例**：查 {@link IMAGE_SIZE_TABLE} 换成**像素宽高**——协议里没有独立的 `ratio`
 *   字段，比例只能这么表达（文档的「方式 2」）。没设清晰度时按文档的默认档位 2K 换算。
 * - **两样都没设**（含老记录里已不在清单内的值）：`undefined`，请求体里不写 `size`，
 *   完全交给模型（默认 2K）。
 *
 * 比例在清单内、清晰度是老的 `4K` 时，按默认档位 2K 给像素值——用户要的比例仍然成立，
 * 只是量级回到文档给的那一档（新的模型根本不支持 4K）。
 */
export function imageSizeOf(resolution: ImageResolution | undefined, ratio: ImageRatio | undefined): string | undefined {
  const tier = knownResolution(resolution)
  const shape = knownRatio(ratio)
  if (shape === undefined) return tier
  return IMAGE_SIZE_TABLE[tier ?? DEFAULT_IMAGE_RESOLUTION][shape]
}
