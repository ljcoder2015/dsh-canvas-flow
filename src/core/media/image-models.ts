/**
 * dsh-canvas — 图片卡**写死**的三档生成模型。
 *
 * 用户原话：「图片卡片模型选择改成写死的，有 doubao-seedream-5.0-pro、doubao-seedream-5.0-flash、
 * doubao-seedream-5.5」。所以图片卡的下拉框不再读宿主的模型目录，只列这三项——目录回答的是
 * 「这个部署配了哪些模型」，而这个问题对图片卡没有意义：出图发到方舟，模型 id 是产品决定。
 *
 * ## 为什么 id 带日期后缀
 *
 * 方舟的模型列表（`/docs/model-list`）同时给出别名与带日期的 Model ID：别名
 * （`doubao-seedream-5-0-pro`）指向当前版本，带日期的那一个才是**不可变**的那一份。
 * 请求里写带日期的 id，同一张卡明天重跑还是同一个模型；写别名则会在厂商升级时悄悄换掉。
 * 这里三个 id 就是模型列表页上的三个确切 Model ID。
 *
 * ## 为什么它住在 core 而不是 client
 *
 * 三处都要知道这份名单：图片卡的下拉框（client）、生成时的默认模型（host 的
 * `card-runtime`）、以及「选定的模型不在配置里该走哪条路线」（host 的 `media-provider`）。
 * 名单抄成三份，加第四个模型时总有一处漏掉——而漏掉的那一处不会报错，只会少一项或发错 id。
 */

/** 图片卡可选的生成模型：id 是请求里要发的那一个，label 是下拉框上给人看的。 */
export interface ImageModelChoice {
  /** 方舟模型列表页上的 Model ID（带日期后缀，不可变）。 */
  readonly id: string
  /** 下拉框上的显示名。 */
  readonly label: string
}

/**
 * 三档模型的**菜单顺序**：5.5 → Flash → Pro。顺序由用户定下（2026-11-26），第一项就是
 * 没选过时的默认模型——也就是 **Seedream 5.5**：最新的一档排在前面，面板上什么都不点时
 * 拿到的就是它。
 *
 * 顺序不是「按价格」也不是「按型号新旧自动排」：菜单第一次点开时手指落下的位置、以及
 * 什么都不点时发出去的那个 id，都由这个数组的第一项决定。要换默认模型，换这里的顺序，
 * 别在别处另写一个默认 id（`DEFAULT_IMAGE_MODEL` 跟着走，生成与标签因此永远一致）。
 */
export const IMAGE_MODELS = [
  { id: 'doubao-seedream-5-5-261028', label: 'Seedream 5.5' },
  { id: 'doubao-seedream-5-0-flash-260915', label: 'Seedream 5.0 Flash' },
  { id: 'doubao-seedream-5-0-pro-260628', label: 'Seedream 5.0 Pro' },
] as const satisfies readonly ImageModelChoice[]

/** 这张卡从没选过模型时用的那一档（`IMAGE_MODELS` 的第一项，即 Seedream 5.5）。 */
export const DEFAULT_IMAGE_MODEL: string = IMAGE_MODELS[0].id

/** 按 id 找显示名；不在名单里（老卡记着的旧模型）就交给调用方回落到 id 本身。 */
export function imageModelLabel(id: string | undefined): string | undefined {
  if (id === undefined) return undefined
  return IMAGE_MODELS.find((model) => model.id === id)?.label
}
