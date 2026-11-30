/**
 * 板面投影写失败的兜底（v2.14）。
 *
 * 板面文件是板面**随目录走**的唯一跨机器载体：本机存储域只是这台机器的真源，写失败
 * 此前只留一行日志——投影悄悄落后了，同步把目录带到别的机器时丢的就是板面（用户原话：
 * 「新增了 godot 节点，画布没有保存，下次打开不见了」——跨机器同步场景）。
 *
 * 这里钉的是 `BoardFile` 这一层（host/runtime/board-file.ts）的行为：写失败要**尽力**
 * 落一份滚动备份（`.dsh-canvas/board.backup.json`），备份自己写不进去也只再记一行，
 * 绝不把这条次要路径抛成一次操作失败。判据读源码文本——这一层要跑起来得有一套完整
 * 宿主装配，而漏接的表现恰恰是「装配好了也照跑不误」（与 fold-migration.spec 同一个
 * 理由）。
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const BOARD_FILE_RUNTIME = readFileSync(
  new URL('../../../src/host/runtime/board-file.ts', import.meta.url),
  'utf8',
)

/** 抓一个方法的函数体（从签名到同级的收尾大括号）。 */
function bodyOf(source: string, signature: RegExp, what: string): string {
  const match = signature.exec(source)
  if (match === null) throw new Error(`${what} 的形状变了，这条判据要跟着改`)
  const start = match.index
  const end = source.indexOf('\n  }', start)
  if (end === -1) throw new Error(`${what} 的收尾大括号找不到，这条判据要跟着改`)
  return source.slice(start, end)
}

const writeBody = (): string => bodyOf(BOARD_FILE_RUNTIME, /async write\(project: Project/, '`BoardFile.write`')
const backupBody = (): string => bodyOf(BOARD_FILE_RUNTIME, /private async backup\(/, '`BoardFile.backup`')

describe('板面投影写失败的滚动备份', () => {
  it('主文件写失败时调用备份，成功路径不备份', () => {
    const body = writeBody()
    expect(body).toMatch(/catch \(error\) \{[\s\S]*?await this\.backup\(/)
    // 成功路径（try 块）里不许出现备份——只在失败时落，不能每次写都做一遍。
    const tryBody = /try \{([\s\S]*?)\n {4}\} catch/.exec(body)?.[1] ?? ''
    expect(tryBody, '成功路径不备份').not.toContain('backup(')
  })

  it('备份写的是滚动备份文件本身，不是时间戳一串', () => {
    expect(backupBody()).toMatch(/this\.deps\.io\.write\(project\.root, BOARD_BACKUP_FILE, text/)
  })

  it('备份自己也写不进去时只记日志，绝不抛错', () => {
    const body = backupBody()
    expect(body).toMatch(/catch \(backupError\) \{/)
    expect(body, 'backup 不许有 throw').not.toMatch(/throw /)
  })

  it('备份落点是画布自己的目录，不进产物层', () => {
    expect(BOARD_FILE_RUNTIME).toMatch(/BOARD_BACKUP_FILE = `\$\{BOARD_DIR\}\/board\.backup\.json`/)
  })
})
