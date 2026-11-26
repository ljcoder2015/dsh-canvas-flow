/**
 * 媒体编辑台参数的归一与换算（媒体编辑台）。
 *
 * 这里验的是**写错了不会本地报错、只会静默变味的东西**：
 *
 * 1. **归一**：面板送上来的一包原始值里有空串、没设的字段、认不出的档位——收敛成
 *    「只存差异」的形状。这条判据失守的表现是记录里出现 `{}` 与垃圾档位，而
 *    「没设过」从此与「设过但全空」分不清（同一个东西两个来源的又一次温床）。
 * 2. **编辑指令**：三种模式各写一句什么。这句话直接进 prompt，写错一个字就是一张不一样的图。
 * 3. **相机指令**：`fixed` 必须回空串——它走协议字段 `camera_fixed`，两种去向混在
 *    一处就会一条请求里既改 prompt 又改字段。
 * 4. **清晰度 × 比例 → `size`**：这张映射表是照抄方舟图片生成 API 文档的，所以除了
 *    逐格比对外，还要钉住文档给的两条硬约束（总像素区间、宽高比区间）——抄错一格
 *    在本地不会报错，只会在服务端换回一句 `InvalidParameter`。
 */
import { describe, expect, it } from 'vitest'
import {
  IMAGE_RATIOS,
  IMAGE_RESOLUTIONS,
  IMAGE_SIZE_TABLE,
  cameraPromptOf,
  imageEditPromptOf,
  imageSizeOf,
  normalizeMediaParams,
} from '../../../src/core/media/editing.ts'

describe('normalizeMediaParams', () => {
  it('什么都没设就是 undefined，而不是一包空参数', () => {
    expect(normalizeMediaParams(undefined)).toBeUndefined()
    expect(normalizeMediaParams(null)).toBeUndefined()
    expect(normalizeMediaParams({})).toBeUndefined()
    expect(normalizeMediaParams({ editMode: '', maskPath: '  ' })).toBeUndefined()
  })

  it('空串、空白与非字符串都算「没给」，设过的字段原样保留（trim）', () => {
    expect(
      normalizeMediaParams({
        editMode: 'inpaint',
        maskPath: ' images/mask.png ',
        outpaintSize: '',
        firstFramePath: undefined,
        lastFramePath: 'data:image/png;base64,AAAA',
      }),
    ).toEqual({
      editMode: 'inpaint',
      maskPath: 'images/mask.png',
      lastFramePath: 'data:image/png;base64,AAAA',
    })
  })

  it('认不出的档位丢掉，而不是替用户改写成最近似的那一档', () => {
    expect(normalizeMediaParams({ editMode: 'in-paint' })).toBeUndefined()
    expect(normalizeMediaParams({ camera: 'zoom_crazy' })).toBeUndefined()
    // 首尾帧路径是自由字符串：不做档位判断，只去空白。
    expect(normalizeMediaParams({ camera: 'fixed', firstFramePath: 'images/a.png' })).toEqual({
      camera: 'fixed',
      firstFramePath: 'images/a.png',
    })
  })

  it('清晰度与比例各认各的；清单外的档位一律算「没给」', () => {
    expect(normalizeMediaParams({ resolution: ' 1.5K ', ratio: '21:9' })).toEqual({
      resolution: '1.5K',
      ratio: '21:9',
    })
    // 清晰度只有方舟文档给的三档：4K 是旧版残留，不再是合法档位。
    expect(normalizeMediaParams({ resolution: '4K' })).toBeUndefined()
    // 比例只有文档像素映射表里的那 8 档：1:2 / 5:4 不在其中。
    expect(normalizeMediaParams({ ratio: '1:2' })).toBeUndefined()
    expect(normalizeMediaParams({ ratio: '7:3' })).toBeUndefined()
  })

  /**
   * 已删掉的三组参数（画质 / 背景 / 生成数量）不再被认。
   *
   * 老卡与手改过的板面文件里可能还留着这些值。归一必须把它们丢掉，否则它们会以一个
   * 「没有任何代码再读、却仍随卡片保存」的字段活着，下一次谁读到都会以为它有效。
   */
  it('老记录里残留的画质 / 背景 / 数量在读入时被丢掉', () => {
    const stale: Record<string, unknown> = { quality: 'ultra', background: 'transparent', count: 4 }
    expect(normalizeMediaParams(stale as Parameters<typeof normalizeMediaParams>[0])).toBeUndefined()
  })
})

describe('imageEditPromptOf', () => {
  it('没设模式就一句话都不说', () => {
    expect(imageEditPromptOf(undefined)).toBe('')
    expect(imageEditPromptOf({})).toBe('')
  })

  it('三种模式各写各的指令；扩图带目标尺寸', () => {
    expect(imageEditPromptOf({ editMode: 'inpaint' })).toContain('蒙版')
    expect(imageEditPromptOf({ editMode: 'outpaint', outpaintSize: '2048x2048' })).toContain('2048x2048')
    // 没给目标尺寸的扩图也要成句：那句话本来就是给模型的，空着说等于没说。
    expect(imageEditPromptOf({ editMode: 'outpaint' })).toContain('扩展')
    expect(imageEditPromptOf({ editMode: 'matting' })).toContain('透明')
  })
})

describe('cameraPromptOf', () => {
  it('fixed 回空串——它走协议字段 camera_fixed，不是一句话', () => {
    expect(cameraPromptOf('fixed')).toBe('')
    expect(cameraPromptOf(undefined)).toBe('')
  })

  it('每个运镜档位都成句：这句话直接进 prompt，写错一个字就是另一种片子', () => {
    for (const mode of ['push_in', 'pull_out', 'pan_left', 'pan_right', 'tilt_up', 'tilt_down'] as const) {
      const directive = cameraPromptOf(mode)
      expect(directive, mode).not.toBe('')
      expect(directive.startsWith('，'), mode).toBe(true)
    }
  })
})

describe('imageSizeOf', () => {
  it('两样都没设就是 undefined——请求体里不写 size，完全交给模型', () => {
    expect(imageSizeOf(undefined, undefined)).toBeUndefined()
  })

  it('只设清晰度：给档位 token（文档的方式 1，画幅由模型结合提示词决定）', () => {
    expect(imageSizeOf('1K', undefined)).toBe('1K')
    expect(imageSizeOf('1.5K', undefined)).toBe('1.5K')
    expect(imageSizeOf('2K', undefined)).toBe('2K')
  })

  it('设了比例：给文档映射表里的像素值（协议没有 ratio 字段，比例只能这么表达）', () => {
    expect(imageSizeOf('2K', '16:9')).toBe('2816x1584')
    expect(imageSizeOf('2K', '1:1')).toBe('2048x2048')
    expect(imageSizeOf('2K', '21:9')).toBe('3136x1344')
    expect(imageSizeOf('1.5K', '16:9')).toBe('2048x1152')
    expect(imageSizeOf('1K', '3:4')).toBe('864x1152')
    // 没设清晰度按文档的默认档位 2K 换算。
    expect(imageSizeOf(undefined, '9:16')).toBe('1584x2816')
  })

  it('清单外的比例退回清晰度 token，而不是发一个服务端消化不了的值', () => {
    expect(imageSizeOf('2K', '0:3' as never)).toBe('2K')
    expect(imageSizeOf(undefined, '0:3' as never)).toBeUndefined()
  })

  /**
   * 老记录里的旧档位（`4K`、`1:2`）是**真实会出现的输入**：卡片记录是持久化的，清单收窄
   * 之后那些值仍在，直到用户重设一次参数。它们不能被当成有效档位去查表。
   */
  it('老记录里的 4K / 1:2 按「没设」处理，不崩也不发非法 size', () => {
    // 清晰度是老的 4K、比例还在清单里：比例照给，量级回到文档默认的 2K。
    expect(imageSizeOf('4K' as never, '16:9' as never)).toBe('2816x1584')
    // 比例是老的 1:2：退回清晰度 token（协议表达不了，但也不发一个瞎编的像素值）。
    expect(imageSizeOf('2K', '1:2' as never)).toBe('2K')
    // 两样都是老的：等于没设。
    expect(imageSizeOf('4K' as never, '1:2' as never)).toBeUndefined()
    expect(imageSizeOf('4K' as never, undefined)).toBeUndefined()
  })
})

describe('IMAGE_SIZE_TABLE 与方舟文档的硬约束', () => {
  it('清晰度只有文档给的三档（1K / 1.5K / 2K）', () => {
    expect([...IMAGE_RESOLUTIONS]).toEqual(['1K', '1.5K', '2K'])
  })

  it('比例只有文档像素映射表里的 8 档', () => {
    expect([...IMAGE_RATIOS]).toEqual(['1:1', '4:3', '3:4', '16:9', '9:16', '3:2', '2:3', '21:9'])
  })

  it('每一格都落在文档的总像素区间 [921600, 4624220]，且宽高比与档位一致', () => {
    for (const resolution of IMAGE_RESOLUTIONS) {
      for (const ratio of IMAGE_RATIOS) {
        const [width, height] = IMAGE_SIZE_TABLE[resolution][ratio].split('x').map((part) => Number.parseInt(part, 10))
        const pixels = width * height
        expect(pixels, `${resolution} ${ratio} 的总像素 ${IMAGE_SIZE_TABLE[resolution][ratio]}`).toBeGreaterThanOrEqual(921600)
        expect(pixels, `${resolution} ${ratio} 的总像素 ${IMAGE_SIZE_TABLE[resolution][ratio]}`).toBeLessThanOrEqual(4624220)
        const [a, b] = ratio.split(':').map((part) => Number.parseInt(part, 10))
        // 文档给的像素值不是精确比值（1K 16:9 是 1424x800），所以只要求两位小数内一致。
        expect(width / height, `${resolution} ${ratio}`).toBeCloseTo(a / b, 2)
      }
    }
  })
})
