/**
 * 提示词里 @ 一张卡，画布上自动多一条引用边。
 *
 * 这条接线穿过 CardSelection → ComposerBody → choose → canvas-view 的 addMaterial；
 * Node 里没有 DOM，按本仓老规矩读源码文本钉住「选中候选时确实调了那条建边通道」。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), 'utf8')
const OVERLAY = read('../../../../src/client/canvas/card/card-overlay.tsx')
const VIEW = read('../../../../src/client/canvas/board/canvas-view.tsx')

describe('@ 引用自动建关联线', () => {
  it('ComposerBody 在选中候选时调 onReferencePick，而不是只插记号', () => {
    const choose = OVERLAY.slice(OVERLAY.indexOf('const choose ='), OVERLAY.indexOf('const canSend ='))
    expect(choose).toContain('onReferencePick(option.cardId)')
    expect(choose).toContain('insertMention(option.mention)')
  })

  it('onReferencePick 从 CardSelection 传到 ComposerBody', () => {
    expect(OVERLAY).toContain('onReferencePick: (sourceCardId: string) => void')
    const body = OVERLAY.slice(OVERLAY.indexOf('<ComposerBody'), OVERLAY.indexOf('<ComposerBody') + 900)
    expect(body).toContain('onReferencePick={onReferencePick}')
  })

  it('画布把 @ 选中的卡接到与 ⊕ 菜单同一条建边函数', () => {
    expect(VIEW).toMatch(/onReferencePick=\{\(sourceId\) => addMaterial\(selectionCard, sourceId\)\}/)
    expect(VIEW).toMatch(/onReferencePick=\{\(sourceId\) => addMaterial\(selectedCard, sourceId\)\}/)
  })

  it('addMaterial 里真有 linkSource（新建边）那一步', () => {
    const add = VIEW.slice(VIEW.indexOf('const addMaterial ='), VIEW.indexOf('const referenceMaterials ='))
    expect(add).toContain('bridge.linkSource(projectId, sourceCardId, card.id)')
    // 已有的边不重复建。
    expect(add).toContain('declared')
  })
})
