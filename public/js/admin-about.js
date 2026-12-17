import { initLivePreview } from './admin-preview.js'
import { csrfHeaders } from './util.js'
import { showFeedback, readAdminResponse, protectEdits } from './admin-feedback.js'

const source = document.getElementById('about-source')
const statusEl = document.getElementById('about-status')
const previewBody = document.getElementById('about-preview-body')
const saveBtn = document.getElementById('about-save')
const previewBtn = document.getElementById('about-preview')
const edits = protectEdits(() => source.value)

source.addEventListener('input', () => showFeedback(statusEl, edits.isDirty() ? '有未保存的修改' : '', ''))

saveBtn.addEventListener('click', async () => {
  if (saveBtn.disabled) return
  const content = source.value
  saveBtn.disabled = true
  saveBtn.textContent = '保存中…'
  edits.setBusy(true)
  showFeedback(statusEl, '正在保存…', 'busy')
  try {
    await readAdminResponse(await fetch('/admin/about', {
      method: 'POST', headers: csrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ content }),
    }))
    edits.markSaved(content)
    showFeedback(statusEl, edits.isDirty() ? '已保存；仍有新修改未保存' : '关于页已保存')
  } catch (error) {
    showFeedback(statusEl, error.message, 'err')
  } finally {
    saveBtn.disabled = false
    saveBtn.textContent = '保存关于页'
    edits.setBusy(false)
  }
})

initLivePreview({
  source,
  panel: document.getElementById('about-preview-panel'),
  body: previewBody,
  status: document.getElementById('preview-status'),
  toggle: previewBtn,
})
