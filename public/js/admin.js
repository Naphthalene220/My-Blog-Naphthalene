import { csrfHeaders } from './util.js'

const $ = (id) => document.getElementById(id)

const form = {
  slug: $('f-slug'),
  type: $('f-type'),
  title: $('f-title'),
  date: $('f-date'),
  tags: $('f-tags'),
  summary: $('f-summary'),
  cover: $('f-cover'),
  draft: $('f-draft'),
  content: $('f-content'),
  academicYear: $('f-academic-year'),
  term: $('f-term'),
  course: $('f-course'),
  courseCode: $('f-course-code'),
  chapter: $('f-chapter'),
  chapterOrder: $('f-chapter-order'),
  noteKind: $('f-note-kind'),
  pdf: $('f-pdf'),
}

const listEl = $('admin-list')
const statusEl = $('admin-status')
const deleteBtn = $('btn-delete')
const previewPanel = $('admin-preview')
const previewBody = $('admin-preview-body')
const fileInput = $('file-input')
const noteFields = $('note-fields')
const typeFilter = $('admin-type-filter')
const courseOptions = $('course-options')
const courseCombobox = $('course-combobox')
const courseEmpty = courseOptions.querySelector('[data-course-empty]')

let currentSlug = ''
let currentRevision = null
let savedSnapshot = ''
let saving = false

function editorSnapshot() {
  return JSON.stringify(Object.entries(form)
    .filter(([key]) => key !== 'slug')
    .map(([key, field]) => [key, field.type === 'checkbox' ? field.checked : field.value]))
}

function hasUnsavedChanges() {
  return savedSnapshot !== editorSnapshot()
}

function canLeaveEditor() {
  if (saving || pdfUploading) {
    setStatus('请等待保存或上传完成', 'err')
    return false
  }
  return !hasUnsavedChanges() || window.confirm('当前内容尚未保存，确定放弃修改？')
}

window.addEventListener('beforeunload', (event) => {
  if (!hasUnsavedChanges() && !saving && !pdfUploading) return
  event.preventDefault()
  event.returnValue = ''
})
let uploadMode = 'inline' // 'inline' | 'cover'
let activeCourseIndex = -1
let editorRevision = 0
let pdfUploading = false

function setStatus(msg, kind = 'ok') {
  statusEl.textContent = msg
  statusEl.className = 'admin-status' + (kind ? ` is-${kind}` : '')
  clearTimeout(setStatus._t)
  setStatus._t = setTimeout(() => (statusEl.textContent = ''), 2600)
}

function today() {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function defaultAcademicYear() {
  const d = new Date()
  const start = d.getMonth() >= 7 ? d.getFullYear() : d.getFullYear() - 1
  return `${start}-${start + 1}`
}

function toggleNoteFields() {
  const isNote = form.type.value === 'note'
  noteFields.hidden = !isNote
  form.academicYear.required = isNote
  form.course.required = isNote
  if (!isNote) closeCourseOptions()
}

function clearForm() {
  editorRevision += 1
  currentSlug = ''
  currentRevision = null
  form.slug.value = ''
  form.type.value = 'post'
  form.title.value = ''
  form.date.value = today()
  form.tags.value = ''
  form.summary.value = ''
  form.cover.value = ''
  form.draft.checked = false
  form.content.value = ''
  form.academicYear.value = defaultAcademicYear()
  form.term.value = '1'
  form.course.value = ''
  form.courseCode.value = ''
  form.chapter.value = ''
  form.chapterOrder.value = ''
  form.noteKind.value = 'lecture'
  form.pdf.value = ''
  toggleNoteFields()
  deleteBtn.hidden = true
  setActiveItem(null)
  form.title.focus()
  savedSnapshot = editorSnapshot()
}

function setActiveItem(slug) {
  listEl.querySelectorAll('.admin-list-item').forEach((li) => {
    li.classList.toggle('is-active', li.dataset.slug === slug)
  })
}

async function loadPost(slug) {
  if (!canLeaveEditor()) return
  const revision = ++editorRevision
  const snapshot = editorSnapshot()
  let post
  try {
    const r = await fetch(`/admin/posts/${encodeURIComponent(slug)}`)
    if (!r.ok) throw new Error('加载失败')
    post = (await r.json()).post
  } catch (error) {
    if (revision === editorRevision) setStatus('加载失败，请重试', 'err')
    return
  }
  if (revision !== editorRevision) return
  if (snapshot !== editorSnapshot()) return setStatus('加载期间内容有修改，已保留当前编辑', 'err')
  currentRevision = post.revision
  currentSlug = post.slug
  form.slug.value = post.slug
  form.type.value = post.type || 'post'
  form.title.value = post.title
  form.date.value = post.date
  form.tags.value = (post.tags || []).join(', ')
  form.summary.value = post.summary || ''
  form.cover.value = post.cover || ''
  form.draft.checked = !!post.draft
  form.content.value = post.content || ''
  form.academicYear.value = post.academicYear || defaultAcademicYear()
  form.term.value = String(post.term || 1)
  form.course.value = post.course || ''
  form.courseCode.value = post.courseCode || ''
  form.chapter.value = post.chapter || ''
  form.chapterOrder.value = post.chapterOrder ?? ''
  form.noteKind.value = post.noteKind || 'lecture'
  form.pdf.value = post.pdf || ''
  toggleNoteFields()
  deleteBtn.hidden = false
  setActiveItem(post.slug)
  savedSnapshot = editorSnapshot()
}

function collect() {
  return {
    slug: currentSlug || '',
    revision: currentRevision,
    type: form.type.value,
    pdf: form.type.value === 'note' ? form.pdf.value : '',
    title: form.title.value.trim(),
    date: form.date.value,
    tags: form.tags.value
      .split(/[,，]/)
      .map((t) => t.trim())
      .filter(Boolean),
    summary: form.summary.value.trim(),
    cover: form.cover.value.trim(),
    draft: form.draft.checked,
    content: form.content.value,
    academicYear: form.academicYear.value.trim(),
    term: Number(form.term.value),
    course: form.course.value.trim(),
    courseCode: form.courseCode.value.trim(),
    chapter: form.chapter.value.trim(),
    chapterOrder: form.chapterOrder.value,
    noteKind: form.noteKind.value,
  }
}

function upsertListItem(post) {
  const slug = post.slug || currentSlug
  let li = listEl.querySelector(`[data-slug="${slug}"]`)
  if (!li) {
    li = document.createElement('li')
    li.className = 'admin-list-item'
    li.dataset.slug = slug
    listEl.prepend(li)
  }
  li.className = `admin-list-item ${post.draft ? 'is-draft' : ''} is-active`
  li.dataset.type = post.type
  li.innerHTML = `<span class="admin-list-title"></span><span class="admin-list-meta"></span>`
  li.querySelector('.admin-list-title').textContent = post.title
  li.querySelector('.admin-list-meta').textContent =
    `${post.type === 'note' ? `学习笔记 · ${post.course} · ` : ''}${post.date}${post.draft ? ' · 草稿' : ''}`
  applyTypeFilter()
}

function rememberCourse(course) {
  const value = String(course || '').trim()
  if (!value) return
  const exists = courseButtons().some((option) => option.dataset.courseOption === value)
  if (exists) return
  const option = document.createElement('button')
  option.type = 'button'
  option.role = 'option'
  option.dataset.courseOption = value
  const name = document.createElement('span')
  name.textContent = value
  const hint = document.createElement('small')
  hint.textContent = '历史课程'
  option.append(name, hint)
  courseOptions.insertBefore(option, courseEmpty)
}

function courseButtons() {
  return [...courseOptions.querySelectorAll('button[data-course-option]')]
}

function visibleCourseButtons() {
  return courseButtons().filter((button) => !button.hidden)
}

function filterCourseOptions() {
  const query = form.course.value.trim().toLocaleLowerCase('zh-CN')
  let matches = 0
  for (const button of courseButtons()) {
    const visible = !query || button.dataset.courseOption.toLocaleLowerCase('zh-CN').includes(query)
    button.hidden = !visible
    button.classList.remove('is-active')
    button.setAttribute('aria-selected', 'false')
    if (visible) matches += 1
  }
  courseEmpty.hidden = matches > 0
  activeCourseIndex = -1
  openCourseOptions()
}

function openCourseOptions() {
  courseOptions.hidden = false
  form.course.setAttribute('aria-expanded', 'true')
}

function closeCourseOptions() {
  courseOptions.hidden = true
  form.course.setAttribute('aria-expanded', 'false')
  activeCourseIndex = -1
}

function selectCourse(button) {
  form.course.value = button.dataset.courseOption
  closeCourseOptions()
  form.course.focus()
}

function moveCourseSelection(direction) {
  const choices = visibleCourseButtons()
  if (!choices.length) return
  activeCourseIndex = (activeCourseIndex + direction + choices.length) % choices.length
  choices.forEach((button, index) => {
    const active = index === activeCourseIndex
    button.classList.toggle('is-active', active)
    button.setAttribute('aria-selected', String(active))
  })
  choices[activeCourseIndex].scrollIntoView({ block: 'nearest' })
}

async function save() {
  if (saving) return
  if (pdfUploading) return setStatus('请等待 PDF 上传完成再保存', 'err')
  const data = collect()
  if (!data.title) return setStatus('请填写标题', 'err')
  if (data.type === 'note') {
    if (!/^\d{4}-\d{4}$/.test(data.academicYear)) return setStatus('请填写正确的学年', 'err')
    if (!data.course) return setStatus('请填写课程名称', 'err')
  }
  const snapshot = editorSnapshot()
  editorRevision += 1
  saving = true
  try {
    const r = await fetch('/admin/posts', {
      method: 'POST',
      headers: csrfHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(data),
    })
    const res = await r.json()
    if (!r.ok) return setStatus(res.error || '保存失败', 'err')
    currentSlug = res.slug
    currentRevision = res.revision
    savedSnapshot = snapshot
    form.slug.value = res.slug
    deleteBtn.hidden = false
    upsertListItem({
      slug: res.slug,
      title: data.title,
      date: data.date,
      draft: data.draft,
      type: data.type,
      course: data.course,
    })
    if (data.type === 'note') rememberCourse(data.course)
    setStatus('已保存')
  } catch (e) {
    setStatus('保存失败：' + e.message, 'err')
  } finally {
    saving = false
  }
}

async function remove() {
  if (saving || pdfUploading) return setStatus('请等待保存或上传完成', 'err')
  if (!currentSlug) return
  if (!window.confirm(`确认删除「${form.title.value || currentSlug}」？此操作不可恢复。`)) return
  const r = await fetch(`/admin/posts/${encodeURIComponent(currentSlug)}`, {
    method: 'DELETE',
    headers: csrfHeaders(),
  })
  if (!r.ok) return setStatus('删除失败', 'err')
  listEl.querySelector(`[data-slug="${currentSlug}"]`)?.remove()
  clearForm()
  setStatus('已删除')
}

async function preview() {
  const r = await fetch('/admin/preview', {
    method: 'POST',
    headers: csrfHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ content: form.content.value }),
  })
  const data = await r.json()
  previewBody.innerHTML = data.html || ''
  previewPanel.hidden = false
  previewPanel.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function insertAtCursor(text) {
  const ta = form.content
  const start = ta.selectionStart
  const end = ta.selectionEnd
  ta.value = ta.value.slice(0, start) + text + ta.value.slice(end)
  ta.selectionStart = ta.selectionEnd = start + text.length
  ta.focus()
}

async function handleFile(file) {
  if (!file) return
  const revision = editorRevision
  const fd = new FormData()
  fd.append('file', file)
  setStatus('上传中…')
  const r = await fetch('/admin/upload', { method: 'POST', headers: csrfHeaders(), body: fd })
  const data = await r.json()
  if (!r.ok) return setStatus(data.error || '上传失败', 'err')
  if (revision !== editorRevision) return
  if (uploadMode === 'cover') {
    form.cover.value = data.url
  } else {
    insertAtCursor(`\n![](${data.url})\n`)
    preview()
  }
  setStatus('上传成功')
}

async function handlePdf(file) {
  if (!file || pdfUploading) return
  if (form.type.value !== 'note') return
  if (!/\.pdf$/i.test(file.name)) return setStatus('请选择 PDF 文件', 'err')
  if (file.size > 100 * 1024 * 1024) return setStatus('PDF 文件不能超过 100 MB', 'err')
  const revision = editorRevision
  pdfUploading = true
  $('btn-upload-pdf').disabled = true
  setStatus('PDF 上传中…')
  try {
    const fd = new FormData()
    fd.append('file', file)
    const r = await fetch('/admin/upload-pdf', { method: 'POST', headers: csrfHeaders(), body: fd })
    const data = await r.json()
    if (!r.ok) throw new Error(data.error || '上传失败')
    if (revision !== editorRevision || form.type.value !== 'note') return
    form.pdf.value = data.url
    setStatus('PDF 已上传，请保存笔记')
  } catch (e) {
    setStatus('PDF 上传失败：' + e.message, 'err')
  } finally {
    pdfUploading = false
    $('btn-upload-pdf').disabled = false
  }
}

// 事件绑定
$('btn-upload-pdf').addEventListener('click', () => $('pdf-input').click())
$('pdf-input').addEventListener('change', () => {
  handlePdf($('pdf-input').files[0])
  $('pdf-input').value = ''
})
$('btn-remove-pdf').addEventListener('click', () => {
  editorRevision += 1
  form.pdf.value = ''
  setStatus('附件已移除，请保存笔记')
})
$('btn-new').addEventListener('click', () => {
  if (canLeaveEditor()) clearForm()
})
$('btn-save').addEventListener('click', (e) => {
  e.preventDefault()
  save()
})
deleteBtn.addEventListener('click', remove)
$('btn-preview').addEventListener('click', preview)
$('btn-preview-close').addEventListener('click', () => (previewPanel.hidden = true))
$('btn-upload-inline').addEventListener('click', () => {
  uploadMode = 'inline'
  fileInput.click()
})
$('btn-upload-cover').addEventListener('click', () => {
  uploadMode = 'cover'
  fileInput.click()
})
fileInput.addEventListener('change', () => {
  handleFile(fileInput.files[0])
  fileInput.value = ''
})

form.type.addEventListener('change', () => {
  editorRevision += 1
  toggleNoteFields()
})
form.course.addEventListener('focus', filterCourseOptions)
form.course.addEventListener('input', filterCourseOptions)
form.course.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    if (courseOptions.hidden) filterCourseOptions()
    moveCourseSelection(e.key === 'ArrowDown' ? 1 : -1)
  } else if (e.key === 'Enter' && !courseOptions.hidden && activeCourseIndex >= 0) {
    e.preventDefault()
    selectCourse(visibleCourseButtons()[activeCourseIndex])
  } else if (e.key === 'Escape') {
    closeCourseOptions()
  }
})

courseOptions.addEventListener('mousedown', (e) => e.preventDefault())
courseOptions.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-course-option]')
  if (button) selectCourse(button)
})

document.addEventListener('click', (e) => {
  if (!e.target.closest('#course-combobox')) closeCourseOptions()
})

let activeTypeFilter = 'all'
function applyTypeFilter() {
  listEl.querySelectorAll('.admin-list-item').forEach((li) => {
    li.hidden = activeTypeFilter !== 'all' && li.dataset.type !== activeTypeFilter
  })
}

typeFilter.addEventListener('click', (e) => {
  const button = e.target.closest('button[data-filter]')
  if (!button) return
  activeTypeFilter = button.dataset.filter
  typeFilter.querySelectorAll('button').forEach((item) => item.classList.toggle('is-active', item === button))
  applyTypeFilter()
})

listEl.addEventListener('click', (e) => {
  const li = e.target.closest('.admin-list-item')
  if (li) loadPost(li.dataset.slug)
})

// 拖拽上传图片到正文
form.content.addEventListener('dragover', (e) => e.preventDefault())
form.content.addEventListener('drop', (e) => {
  e.preventDefault()
  const file = e.dataTransfer.files && e.dataTransfer.files[0]
  if (file && file.type.startsWith('image/')) {
    uploadMode = 'inline'
    handleFile(file)
  }
})

clearForm()
