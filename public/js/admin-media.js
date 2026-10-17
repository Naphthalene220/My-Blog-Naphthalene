import { csrfHeaders } from './util.js'
import { showFeedback, readAdminResponse } from './admin-feedback.js'

const statusEl = document.getElementById('status')
const grid = document.getElementById('media-grid')
const search = document.getElementById('media-search')

function filterImages() {
  const query = search.value.trim().toLocaleLowerCase('zh-CN')
  const cards = [...(grid?.querySelectorAll('.media-card') || [])]
  let visible = 0
  for (const card of cards) {
    card.hidden = !card.querySelector('.media-name').textContent.toLocaleLowerCase('zh-CN').includes(query)
    if (!card.hidden) visible += 1
  }
  document.getElementById('media-total').textContent = cards.length
  const empty = document.getElementById('media-empty')
  empty.hidden = visible > 0
  empty.textContent = cards.length ? '没有找到匹配的图片。' : '图片库为空，可在文章编辑器中上传。'
}
search.addEventListener('input', filterImages)

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return
    }
  } catch {
    // 不支持 Clipboard API 时保留传统复制方式。
  }
  const textarea = document.createElement('textarea')
  const previous = document.activeElement
  textarea.value = text
  textarea.style.position = 'fixed'
  textarea.style.opacity = '0'
  document.body.appendChild(textarea)
  try {
    textarea.select()
    if (!document.execCommand('copy')) throw new Error('复制失败，请打开原图后复制地址')
  } finally {
    textarea.remove()
    previous?.focus()
  }
}

grid?.addEventListener('click', async (event) => {
  const button = event.target.closest('button[data-act]')
  if (!button || button.disabled) return
  const card = button.closest('.media-card')
  if (!card) return
  const name = card.querySelector('.media-name').textContent
  if (button.dataset.act === 'delete' && !window.confirm(`确认删除「${name}」？文件会永久移除，引用它的文章将无法显示这张图片。`)) return
  button.disabled = true
  try {
    if (button.dataset.act === 'copy') {
      await copyText(`![](${card.dataset.url})`)
      showFeedback(statusEl, `已复制 ${name} 的 Markdown 图片语法`)
    } else {
      await readAdminResponse(await fetch(`/admin/media?rel=${encodeURIComponent(card.dataset.rel)}`, {
        method: 'DELETE', headers: csrfHeaders(),
      }))
      card.remove()
      filterImages()
      showFeedback(statusEl, `已删除 ${name}`)
    }
  } catch (error) {
    showFeedback(statusEl, error.message, 'err')
  } finally {
    button.disabled = false
  }
})

filterImages()
