import { csrfHeaders } from './util.js'
import { readAdminResponse } from './admin-feedback.js'

export function initLivePreview({ source, panel, body, status, toggle }) {
  let timer
  let request
  let composing = false

  function cancel() {
    clearTimeout(timer)
    request?.abort()
    request = null
  }

  function syncScroll() {
    if (panel.hidden) return
    const range = source.scrollHeight - source.clientHeight
    if (range > 0) body.scrollTop = source.scrollTop / range * (body.scrollHeight - body.clientHeight)
  }

  async function render() {
    cancel()
    if (panel.hidden || composing) return
    const content = source.value
    if (!content.trim()) {
      body.innerHTML = '<p class="muted">暂无正文</p>'
      status.textContent = ''
      return
    }
    const controller = new AbortController()
    request = controller
    status.textContent = '更新中…'
    try {
      const response = await fetch('/admin/preview', {
        method: 'POST',
        headers: csrfHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ content }),
        signal: controller.signal,
      })
      const data = await readAdminResponse(response)
      if (request !== controller || source.value !== content) return
      body.innerHTML = data.html
      status.textContent = ''
      syncScroll()
    } catch (error) {
      if (request === controller) status.textContent = '预览失败，' + error.message
    } finally {
      if (request === controller) request = null
    }
  }

  function schedule() {
    cancel()
    if (panel.hidden || composing) return
    if (!source.value.trim()) return render()
    timer = setTimeout(render, 300)
  }

  function reset() {
    composing = false
    body.innerHTML = ''
    body.scrollTop = 0
    status.textContent = ''
    return render()
  }

  function setVisible(visible) {
    panel.hidden = !visible
    toggle.setAttribute('aria-expanded', String(visible))
    toggle.textContent = visible ? '收起预览' : '实时预览'
    return reset()
  }

  source.addEventListener('compositionstart', () => {
    composing = true
    cancel()
  })
  source.addEventListener('compositionend', () => {
    composing = false
    schedule()
  })
  source.addEventListener('input', schedule)
  source.addEventListener('scroll', syncScroll)
  toggle.addEventListener('click', () => setVisible(panel.hidden))
  setVisible(true)
  return { reset, schedule }
}
