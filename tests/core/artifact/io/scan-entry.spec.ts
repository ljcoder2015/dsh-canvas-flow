/**
 * 扫描落座把**入口页那一个文件**交给板面，而不是一个写死的名字（v2.14）。
 *
 * 事故原型：跨机器同步把 `godot/godot/` 工程带了过来，而板面投影里没有那张卡——按
 * 设计，绑定时的扫描应当把这份孤儿产物收回来重新落座；但扫描器在目录带入口页时把
 * 路径**写死成 `index.html`**。入口页只有一种名字（`index.html`）的那几年里这是无害的
 * 冗余；Godot 节点加入后（`isEntryPage` 也认 `project.godot`），推出的路径不存在，
 * `facts.present` 为假，候选在上游被丢掉——孤儿从此收不回来，且**静默**。
 */
import { describe, expect, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import { ArtifactIo } from '../../../../src/core/artifact/io/artifact-io.ts'

/** 内存里的一棵项目树：目录树 → 名单。target 直接用路径字符串当身份。 */
function treeHarness(tree: Record<string, { name: string; type: 'file' | 'directory' }[]>): { io: ArtifactIo } {
  const ctx = {
    fs: {
      resolve: (path: string) => Promise.resolve({ targetKey: path, displayPath: path }),
      listDir: (target: unknown) => {
        // 顶层传进来的是 `resolve` 的结果对象，子层是条目里的 target（这里都是字符串身份）。
        const key = typeof target === 'string' ? target : String((target as { targetKey: string }).targetKey)
        const entries = tree[key]
        if (entries === undefined) return Promise.reject(new Error('no such dir'))
        return Promise.resolve(entries.map((entry) => ({ ...entry, target: `${key}/${entry.name}` })))
      },
    },
  } as unknown as Context
  return { io: new ArtifactIo(ctx) }
}

describe('scanProject binds the actual entry file of a directory artifact', () => {
  it('an app folder binds its index.html', async () => {
    const { io } = treeHarness({
      '/root': [{ name: 'apps', type: 'directory' }],
      '/root/apps': [{ name: '应用1', type: 'directory' }],
      '/root/apps/应用1': [
        { name: 'index.html', type: 'file' },
        { name: 'app.js', type: 'file' },
      ],
    })
    expect(await io.scanProject('/root')).toContain('apps/应用1/index.html')
  })

  it('a godot project folder binds project.godot — not a hardcoded index.html', async () => {
    const { io } = treeHarness({
      '/root': [{ name: 'godot', type: 'directory' }],
      '/root/godot': [{ name: 'Godot1', type: 'directory' }],
      '/root/godot/Godot1': [
        { name: 'project.godot', type: 'file' },
        { name: 'icon.svg', type: 'file' },
        { name: 'README.md', type: 'file' },
      ],
    })
    const found = await io.scanProject('/root')
    expect(found).toContain('godot/Godot1/project.godot')
    // 断路的那一版推出的是不存在的 `godot/Godot1/index.html`；入口页命中后目录里的
    // 其余文件（icon.svg、README…）也不该被逐个落座。
    expect(found).not.toContain('godot/Godot1/index.html')
    expect(found).not.toContain('godot/Godot1/icon.svg')
  })

  it('a folder with no entry page still hands its direct files over', async () => {
    const { io } = treeHarness({
      '/root': [{ name: 'folders', type: 'directory' }],
      '/root/folders': [{ name: '素材', type: 'directory' }],
      '/root/folders/素材': [
        { name: 'a.png', type: 'file' },
        { name: 'b.mp3', type: 'file' },
      ],
    })
    expect(await io.scanProject('/root')).toEqual(expect.arrayContaining(['folders/素材/a.png', 'folders/素材/b.mp3']))
  })
})
