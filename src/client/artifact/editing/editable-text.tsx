/**
 * dsh-canvas — 文本产物的那一面：头部控件 + 条带 + 编辑 / 预览同屏（F3.12）。
 *
 * markdown 与纯文本两个预览器做的是**同一件事**：读进来的文字既可以直接看，也可以整篇
 * 改。编辑这一面写在这里一次，两个预览器各自只回答「预览长什么样」——一个是渲染过
 * 的 HTML，一个是原样的 pre。
 *
 * 「编辑预览一体」：不再有「预览 / 编辑」两档切换——左边是等宽源码编辑框，右边是
 * 同一份缓冲区的实时渲染，同屏同高。改完字右边立刻跟着变，不必切过去看一眼。
 *
 * 三块东西挂在三个不同的地方 —— 头部插槽、条带插槽、正文 —— 而不是由外壳替它摆：
 * 外壳不知道有状态文案、不知道有保存钮、不知道未保存时该先问一句。
 */
import type { ComponentType } from 'react'
import type { ArtifactView } from '../../../types.ts'
import { Slot, useChrome, useEscapeSink } from '../chrome.tsx'
import { markdownImageSrc } from '../viewers/markdown-image.ts'
import { MarkdownEditor } from './markdown-editor.tsx'
import { useTextEditing } from './use-text-editing.ts'

/** 预览面：吃到的是**草稿**（比盘上新的时候），不是 payload。 */
export type TextPreview = ComponentType<{ text: string }>

/** 文本产物：编辑与预览同屏，一个弹窗同时给两样东西。 */
export function EditableText({ view, preview: Preview }: { view: ArtifactView; preview: TextPreview }) {
  const chrome = useChrome()
  // 文本这一面不用 Esc 关窗：Esc 只退「放弃确认」那一条（下面的 useTextEditing 登记），
  // 退无可退时停住。它先登记，所以那一条比它优先。
  useEscapeSink()
  const t = chrome.t
  const editor = useTextEditing({ view, chrome })

  return (
    <>
      <Slot at="header">
        {editor.status !== '' ? <span className="dsh-canvas-viewer-status">{editor.status}</span> : null}
        {editor.dirty ? (
          <button
            className="dsh-canvas-chipbtn"
            data-primary="true"
            disabled={editor.saving}
            onClick={() => void editor.save()}
          >
            {t('canvas.viewer.save')}
          </button>
        ) : null}
      </Slot>
      <Slot at="banner">
        {editor.confirming ? (
          <div className="dsh-canvas-viewer-confirm">
            {t('canvas.viewer.discard.title')}
            <span className="dsh-canvas-spacer" />
            <button className="dsh-canvas-chipbtn" onClick={() => editor.setConfirming(false)}>
              {t('canvas.viewer.discard.cancel')}
            </button>
            <button className="dsh-canvas-chipbtn" onClick={() => chrome.discard()}>
              {t('canvas.viewer.discard.confirm')}
            </button>
          </div>
        ) : null}
        {editor.saveError !== '' ? (
          // A refused write says *why* in words the user can act on, and keeps
          // the wire's own words underneath: the raw text names the syscall and
          // the temp path, which is the whole diagnosis for whoever fixes it —
          // but it is not what a writer wants to read at the top of their page.
          <div className="dsh-canvas-viewer-error">
            <span className="dsh-canvas-viewer-errmain">
              {editor.blocked ? t('canvas.viewer.writeBlocked') : t('canvas.error', { message: editor.saveError })}
            </span>
            <span className="dsh-canvas-spacer" />
            {editor.blocked ? (
              <button className="dsh-canvas-chipbtn" onClick={editor.retry}>
                {t('canvas.viewer.retry')}
              </button>
            ) : null}
            {editor.blocked ? <span className="dsh-canvas-viewer-errdetail">{editor.saveError}</span> : null}
          </div>
        ) : null}
      </Slot>
      {editor.canEdit ? (
        <div className="dsh-canvas-editor-split">
          <MarkdownEditor
            value={editor.draft}
            onChange={(value) => editor.edit(value)}
            imageSrc={(src) => markdownImageSrc(chrome.projectId, view.file, src)}
            t={t}
          />
        </div>
      ) : (
        <Preview text={editor.draft} />
      )}
    </>
  )
}
