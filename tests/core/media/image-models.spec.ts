/**
 * 图片卡写死的三档模型（用户要求：模型选择改成写死的）。
 *
 * 这份名单同时被三处读：图片卡的下拉框（client）、生成时的默认模型（`card-runtime`）、
 * 以及「选定的模型不在部署配置里该走哪条路线」（`media-provider`）。所以这里钉的不是
 * 「数组有元素」，而是**三件事**：
 *
 * 1. 就是方舟模型列表页上的那三个 Model ID——多一个少一个、拼错一个日期后缀，表现都
 *    是服务端一句 `ModelNotOpen` / `InvalidParameter`，而错误里不会说「你名单写错了」。
 * 2. 默认值是名单第一项（Pro）：没选过的卡与生成请求必须落在同一个 id 上，否则标签说
 *    的与真发出去的会是两件事。
 * 3. 显示名按 id 查得到；不认识的 id 返回 `undefined`（交给调用方回落），而不是编一个。
 */
import { describe, expect, it } from 'vitest'
import { DEFAULT_IMAGE_MODEL, IMAGE_MODELS, imageModelLabel } from '../../../src/core/media/image-models.ts'

/** `ark.volcengine.com/region:cn-beijing/docs/model-list` 上 Seedream 5.x 的三条 Model ID。 */
const ARK_MODEL_IDS = [
  'doubao-seedream-5-5-261028',
  'doubao-seedream-5-0-flash-260915',
  'doubao-seedream-5-0-pro-260628',
]

describe('图片卡的模型名单', () => {
  it('就是方舟模型列表上的那三个 Model ID，一个不多一个不少', () => {
    expect(IMAGE_MODELS.map((model) => model.id)).toEqual(ARK_MODEL_IDS)
  })

  it('菜单顺序是 5.5 → Flash → Pro，显示名不带日期后缀的噪音', () => {
    expect(IMAGE_MODELS.map((model) => model.label)).toEqual([
      'Seedream 5.5',
      'Seedream 5.0 Flash',
      'Seedream 5.0 Pro',
    ])
  })

  it('默认模型是名单第一项（5.5）——没选过的卡与服务端拿到同一个 id', () => {
    expect(DEFAULT_IMAGE_MODEL).toBe(IMAGE_MODELS[0].id)
    expect(DEFAULT_IMAGE_MODEL).toBe('doubao-seedream-5-5-261028')
  })

  it('按 id 查显示名；名单外的 id（老卡记着的旧模型）交给调用方回落', () => {
    expect(imageModelLabel('doubao-seedream-5-5-261028')).toBe('Seedream 5.5')
    expect(imageModelLabel('doubao-seedream-4-0-250828')).toBeUndefined()
    expect(imageModelLabel(undefined)).toBeUndefined()
  })
})
