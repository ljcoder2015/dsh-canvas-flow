/**
 * 文本卡导入的判据（md / txt / doc / docx）。
 *
 * 与媒体那条线共用 `importPlanOf` 的路径与撞名规矩，只是允许的文件名不同，并且 Word
 * 文档落盘时后缀换成 `.md`（产物是转出来的文字，不是那份打不开的二进制）。
 */
import { describe, expect, it } from 'vitest'
import {
  TEXT_ACCEPT,
  TEXT_IMPORT_EXTENSIONS,
  importPlanOf,
  textImportNameOf,
} from '../../../../src/core/canvas/project/import-plan.ts'

const plan = (name: string, size = 100, current = '', taken = async (): Promise<boolean> => false) =>
  importPlanOf({ name, size, current, taken, mode: 'text' })

describe('文本卡导入：允许的格式与落点', () => {
  it('清单与文件选择框同源：md/txt 原样，doc/docx 转成 md', () => {
    expect(TEXT_ACCEPT).toBe('.md,.txt,.doc,.docx')
    expect(TEXT_IMPORT_EXTENSIONS).toEqual({ md: 'text', txt: 'text', doc: 'document', docx: 'document' })
    expect(textImportNameOf('笔记.md')).toEqual({ file: '笔记.md', extension: 'md', convert: false })
    expect(textImportNameOf('notes.txt')).toEqual({ file: 'notes.txt', extension: 'txt', convert: false })
    expect(textImportNameOf('报告.docx')).toEqual({ file: '报告.md', extension: 'docx', convert: true })
    expect(textImportNameOf('旧文档.DOC')).toEqual({ file: '旧文档.md', extension: 'doc', convert: true })
  })

  it('文本模式认四种扩展名，别的格式拒绝', async () => {
    for (const name of ['a.md', 'b.txt', 'c.doc', 'd.docx']) {
      const result = await plan(name)
      expect(result.kind, name).toBe('write')
    }
    expect(await plan('a.png')).toEqual({ kind: 'refused', reason: 'unsupported' })
    expect(await plan('a.pdf')).toEqual({ kind: 'refused', reason: 'unsupported' })
  })

  it('文档落点是 .md，撞名沿用同一条加序号规矩', async () => {
    expect(await plan('报告.docx')).toMatchObject({ kind: 'write', file: '报告.md' })
    const collided = await importPlanOf({
      name: '报告.docx', size: 100, current: '', mode: 'text',
      taken: async (file) => file === '报告.md',
    })
    expect(collided).toMatchObject({ kind: 'write', file: '报告-2.md' })
  })

  it('同一张卡再导同一个文件名算替换', async () => {
    expect(await plan('笔记.md', 100, '笔记.md')).toMatchObject({ kind: 'write', file: '笔记.md', replaced: true })
  })

  it('超限与空文件两条判据对文本模式一样成立', async () => {
    expect(await plan('a.md', 0)).toEqual({ kind: 'refused', reason: 'empty' })
    expect(await plan('a.md', 17_000_000)).toEqual({ kind: 'refused', reason: 'too-large' })
  })
})
