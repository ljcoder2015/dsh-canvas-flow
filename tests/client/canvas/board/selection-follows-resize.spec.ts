/**
 * 选中簇（胶囊 + 底部提示词框）在卡片缩放过程中跟着走。
 *
 * 缩放时卡片自己用的是本地尺寸（松手才落盘），所以画布这边必须有一条「在途尺寸」的
 * 信号：卡片每帧报出来，选中簇按它重新算锚点。判据读源码文本钉住这条接线。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), 'utf8')
const VIEW = read('../../../../src/client/canvas/board/canvas-view.tsx')
const TILE = read('../../../../src/client/canvas/card/card-tile.tsx')

describe('选中簇跟随卡片的在途几何', () => {
  it('在途状态既带位置也带尺寸', () => {
    expect(VIEW).toMatch(/useState<\{ cardId: string; position: Point; size\?: CardSize \} \| undefined>\(\)/)
  })

  it('卡片在缩放过程中每帧把夹过的尺寸报给画布', () => {
    expect(TILE).toMatch(/onResizeMove\(card\.id, next\)/)
    expect(TILE).toMatch(/onResizeMove\(card\.id, undefined\)/)
  })

  it('选中卡片用「在途尺寸」覆盖板面快照的尺寸', () => {
    const at = VIEW.indexOf('const selectionCard =')
    const cluster = VIEW.slice(at, at + 600)
    expect(cluster).toContain('position: dragging.position')
    expect(cluster).toContain('...(dragging.size === undefined ? {} : { size: dragging.size })')
  })

  it('提示词框按选中卡片的尺寸定位（卡高变，输入框跟着移动）', () => {
    // card-overlay 用 sizeOfCard(card) 算锚点，而 card 就是 selectionCard。
    const OVERLAY = read('../../../../src/client/canvas/card/card-overlay.tsx')
    expect(OVERLAY).toMatch(/const cardBox = sizeOfCard\(card\)/)
    expect(OVERLAY).toMatch(/card\.position\.y \+ cardBox\.height \+ COMPOSER_GAP/)
    expect(VIEW).toContain('card={selectionCard}')
  })
})
