/**
 * 文本卡自由缩放的判据。
 *
 * 用户原话：「卡片可以自由拖动缩放大小」。尺寸真源在 `card-size.ts`，缩放是用户显式
 * 写进卡片的差异字段，经板面文件跨机器迁移。四件事各钉一处：
 *
 * 1. `sizeOfCard` 先看用户尺寸，再看产物比例，最后才默认；
 * 2. `clampCardSize` 把拖拽落点夹进合法矩形（纯函数，浏览器与宿主两处都用它）；
 * 3. 板面文件把尺寸带过去，坏数据读作「没拖过角」；
 * 4. 协议与宿主接线：`card/setSize` 描述符存在，`CardRecord` 的回话带 `size`。
 */
import { describe, expect, it } from 'vitest'
import {
  MAX_CARD_HEIGHT,
  MAX_CARD_WIDTH,
  MIN_CARD_HEIGHT,
  MIN_CARD_WIDTH,
  clampCardSize,
  sizeOfCard,
} from '../../../../src/core/canvas/card/card-size.ts'
import { sizeSlotOf } from '../../../../src/core/canvas/card/card-fields.ts'
import { composeBoardFile, parseBoardFile, type BoardFileContent } from '../../../../src/core/canvas/board/board-file.ts'
import { DSH_CANVAS_INVOCATIONS } from '../../../../src/contract.ts'

describe('用户缩放后的卡片尺寸', () => {
  it('sizeOfCard 先看用户尺寸，再看产物比例，最后默认', () => {
    expect(sizeOfCard({})).toEqual({ width: 400, height: 252 })
    expect(sizeOfCard({ aspect: 1 })).toEqual({ width: 400, height: 426 })
    expect(sizeOfCard({ size: { width: 720, height: 480 }, aspect: 1 })).toEqual({ width: 720, height: 480 })
    // 坏尺寸不生效，回落到比例。
    expect(sizeOfCard({ size: { width: Number.NaN, height: 100 }, aspect: 1 })).toEqual({ width: 400, height: 426 })
  })

  it('clampCardSize 把落点夹进合法矩形并取整', () => {
    expect(clampCardSize(640, 400)).toEqual({ width: 640, height: 400 })
    expect(clampCardSize(10, 10)).toEqual({ width: MIN_CARD_WIDTH, height: MIN_CARD_HEIGHT })
    expect(clampCardSize(9999, 9999)).toEqual({ width: MAX_CARD_WIDTH, height: MAX_CARD_HEIGHT })
    expect(clampCardSize(400.6, 252.4)).toEqual({ width: 401, height: 252 })
  })

  it('sizeSlotOf 只展开设过的尺寸', () => {
    expect(sizeSlotOf({})).toEqual({})
    expect(sizeSlotOf({ size: { width: 500, height: 300 } })).toEqual({ size: { width: 500, height: 300 } })
  })

  it('板面文件把尺寸带过去，坏数据读作没拖过', () => {
    const content: BoardFileContent = {
      id: 'p1',
      name: 'Demo',
      style: { palette: [], font: '', tone: '' },
      cards: [
        { id: 'abc123', position: { x: 10, y: 20 }, size: { width: 640, height: 400 } },
        { id: 'def456', position: { x: 30, y: 40 } },
      ],
      sources: [],
      notes: [],
    }
    const read = parseBoardFile(composeBoardFile(content))
    expect(read.kind).toBe('parsed')
    if (read.kind !== 'parsed') return
    expect(read.content.cards[0]?.size).toEqual({ width: 640, height: 400 })
    expect(read.content.cards[1]?.size).toBeUndefined()

    const raw = JSON.parse(composeBoardFile(content)) as { cards: { id: string; size?: unknown }[] }
    raw.cards[0]!.size = { width: 'bad', height: 100 }
    const broken = parseBoardFile(JSON.stringify(raw))
    expect(broken.kind).toBe('parsed')
    if (broken.kind !== 'parsed') return
    expect(broken.content.cards[0]?.size).toBeUndefined()
  })

  it('协议里有 card/setSize 描述符', () => {
    const descriptor = DSH_CANVAS_INVOCATIONS.find((entry) => entry.method === 'setSize')
    expect(descriptor).toBeDefined()
    expect(descriptor?.service).toBe('card')
    expect(descriptor?.namespace).toBe('card')
  })
})
