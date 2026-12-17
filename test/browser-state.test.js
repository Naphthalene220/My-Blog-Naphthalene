import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'

function element() {
  return {
    value: '', checked: false, hidden: false, type: 'text', dataset: {},
    handlers: {}, classList: { toggle() {}, remove() {} },
    addEventListener(name, handler) { this.handlers[name] = handler },
    querySelector() { return element() }, querySelectorAll() { return [] },
    setAttribute() {}, focus() {}, scrollIntoView() {},
  }
}

function browserContext() {
  const elements = new Map()
  const document = {
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, element())
      return elements.get(id)
    },
    querySelector() { return null },
    handlers: {},
    addEventListener(name, handler) { this.handlers[name] = handler },
  }
  const window = { handlers: {}, addEventListener(name, handler) { this.handlers[name] = handler }, confirm: () => false }
  const context = vm.createContext({ document, window, AbortController, setTimeout: () => 1, clearTimeout() {}, csrfHeaders: () => ({}) })
  return { context, elements, window }
}

function loadScript(context, filename) {
  const source = fs.readFileSync(new URL(`../public/js/${filename}`, import.meta.url), 'utf8')
  vm.runInContext(source.replace(/^import .*\n/gm, '').replace(/export /g, ''), context)
}

test('后台阻止放弃未保存编辑，保存期间的新修改仍保留未保存状态', async () => {
  const { context, elements, window } = browserContext()
  loadScript(context, 'admin-feedback.js')
  loadScript(context, 'admin-preview.js')
  loadScript(context, 'admin.js')
  elements.get('f-title').value = '第一版标题'
  elements.get('btn-new').handlers.click()
  assert.equal(elements.get('f-title').value, '第一版标题')
  let warned = false
  window.handlers.beforeunload({ preventDefault() { warned = true } })
  assert.equal(warned, true)
  let finishRequest
  context.fetch = () => new Promise((resolve) => { finishRequest = resolve })
  const saving = vm.runInContext('save()', context)
  elements.get('f-title').value = '保存过程中继续修改'
  finishRequest({ ok: true, json: async () => ({ slug: 'first-post', revision: 'new-version' }) })
  await saving
  assert.equal(vm.runInContext('hasUnsavedChanges()', context), true)
  assert.equal(elements.get('f-title').value, '保存过程中继续修改')
  context.fetch = async () => ({ ok: true, json: async () => ({ slug: 'first-post', revision: 'next-version' }) })
  await vm.runInContext('save()', context)
  assert.equal(vm.runInContext('hasUnsavedChanges()', context), false)
})

test('即时搜索忽略过期响应，关闭下拉框后不会被未完成请求重新打开', async () => {
  const { context, elements } = browserContext()
  const timers = []
  const requests = []
  context.setTimeout = (callback) => { timers.push(callback); return timers.length }
  context.AbortController = AbortController
  context.escapeHtml = (value) => String(value)
  context.fetch = () => new Promise((resolve) => requests.push(resolve))
  loadScript(context, 'search.js')
  vm.runInContext('initSearch()', context)
  const input = elements.get('header-search-input')
  const drop = elements.get('header-search-drop')
  input.value = 'old'
  input.handlers.input()
  const oldRequest = timers.shift()()
  input.value = 'new'
  input.handlers.input()
  const newRequest = timers.shift()()
  requests[1]({ ok: true, json: async () => ({ results: [] }) })
  await newRequest
  const latestHtml = drop.innerHTML
  requests[0]({ ok: true, json: async () => ({ results: [{ post: { url: '/old', title: 'old', dateFormatted: '' }, snippet: 'stale' }] }) })
  await oldRequest
  assert.equal(drop.innerHTML, latestHtml)
  input.value = 'pending'
  input.handlers.input()
  const pending = timers.shift()()
  input.handlers.keydown({ key: 'Escape' })
  requests[2]({ ok: true, json: async () => ({ results: [] }) })
  await pending
  assert.equal(drop.hidden, true)
})


test('内容库搜索和类型筛选共同生效，显示空状态和匹配数量', () => {
  const { context, elements } = browserContext()
  loadScript(context, 'admin-feedback.js')
  loadScript(context, 'admin-preview.js')
  loadScript(context, 'admin.js')
  const items = [
    { dataset: { type: 'post' }, textContent: '森林徒步 游记', hidden: false },
    { dataset: { type: 'note' }, textContent: '矩阵 线性代数', hidden: false },
  ]
  elements.get('admin-list').querySelectorAll = () => items
  elements.get('admin-list-search').value = '线性代数'
  elements.get('admin-list-search').handlers.input()
  assert.deepEqual(items.map((item) => item.hidden), [true, false])
  assert.equal(elements.get('admin-list-count').textContent, '显示 1 / 2 篇内容')
  elements.get('admin-type-filter').handlers.click({ target: { closest: () => ({ dataset: { filter: 'post' } }) } })
  assert.deepEqual(items.map((item) => item.hidden), [true, true])
  assert.equal(elements.get('admin-list-empty').hidden, false)
})

test('切换内容后过期预览不会显示在新编辑器中', async () => {
  const { context, elements } = browserContext()
  loadScript(context, 'admin-feedback.js')
  loadScript(context, 'admin-preview.js')
  loadScript(context, 'admin.js')
  elements.get('f-content').value = '旧文章'
  let finish
  context.fetch = () => new Promise((resolve) => { finish = resolve })
  const pending = vm.runInContext('livePreview.reset()', context)
  vm.runInContext('clearForm()', context)
  finish({ ok: true, json: async () => ({ html: '<p>旧文章</p>' }) })
  await pending
  assert.doesNotMatch(elements.get('admin-preview-body').innerHTML, /旧文章/)
  assert.equal(elements.get('f-content').value, '')
  assert.equal(elements.get('preview-status').textContent, '')
})

test('关于页登录过期显示错误，保存期间继续编辑仍保留未保存提醒', async () => {
  const { context, elements, window } = browserContext()
  loadScript(context, 'admin-feedback.js')
  loadScript(context, 'admin-preview.js')
  loadScript(context, 'admin-about.js')
  const source = elements.get('about-source')
  const button = elements.get('about-save')
  source.value = '待保存内容'
  context.fetch = async () => ({ redirected: true })
  await button.handlers.click()
  assert.match(elements.get('about-status').textContent, /登录已过期/)
  assert.equal(source.value, '待保存内容')
  assert.equal(button.disabled, false)
  let finish
  context.fetch = () => new Promise((resolve) => { finish = resolve })
  const pending = button.handlers.click()
  source.value = '保存过程中的新修改'
  finish({ ok: true, json: async () => ({ ok: true }) })
  await pending
  assert.match(elements.get('about-status').textContent, /仍有新修改未保存/)
  let warned = false
  window.handlers.beforeunload({ preventDefault() { warned = true } })
  assert.equal(warned, true)
})

test('实时预览合并输入，忽略过期请求，收起后停止请求，重新展开显示最新正文', async () => {
  const { context, elements } = browserContext()
  const timers = new Set()
  context.setTimeout = (fn) => { timers.add(fn); return fn }
  context.clearTimeout = (fn) => timers.delete(fn)
  const requests = []
  context.fetch = (url, options) => new Promise((resolve) => {
    assert.equal(url, '/admin/preview')
    requests.push({ resolve, ...options })
  })
  loadScript(context, 'admin-feedback.js')
  loadScript(context, 'admin-preview.js')
  loadScript(context, 'admin.js')
  const input = elements.get('f-content')
  const body = elements.get('admin-preview-body')
  const toggle = elements.get('btn-preview')
  const type = (value) => {
    input.value = value
    input.handlers.input()
  }
  const flush = () => {
    assert.equal(timers.size, 1)
    const [fn] = timers
    timers.clear()
    return fn()
  }
  const finish = (index, html) => requests[index].resolve({ ok: true, json: async () => ({ html }) })
  input.handlers.compositionstart()
  type('zh')
  assert.equal(timers.size, 0)
  input.handlers.compositionend()
  type('中')
  type('中文')
  const first = flush()
  assert.equal(JSON.parse(requests[0].body).content, '中文')
  type('修改')
  assert.ok(requests[0].signal.aborted)
  const second = flush()
  finish(1, '<p>修改</p>')
  await second
  finish(0, '<p>过期</p>')
  await first
  assert.equal(body.innerHTML, '<p>修改</p>')
  type('即将关闭')
  toggle.handlers.click()
  type('重新展开')
  assert.equal(timers.size, 0)
  const reopened = toggle.handlers.click()
  assert.equal(JSON.parse(requests[2].body).content, '重新展开')
  finish(2, '<p>重新展开</p>')
  await reopened
  assert.equal(body.innerHTML, '<p>重新展开</p>')
  type('')
  assert.doesNotMatch(body.innerHTML, /重新展开/)
  assert.equal(requests.length, 3)
})

test('前后台共用默认浅色，记住用户切换的主题，浏览器禁用存储时仍能切换', () => {
  const { context, elements } = browserContext()
  const partial = (name) => fs.readFileSync(new URL(`../views/partials/${name}.ejs`, import.meta.url), 'utf8')
  for (const name of ['head', 'admin-head']) {
    assert.ok(partial(name).includes("include('theme-init')"))
  }
  const head = partial('theme-init')
  const init = head.match(/<script>([\s\S]*?)<\/script>/)[1]
  const storage = new Map()
  const attrs = new Map()
  context.document.documentElement = {
    getAttribute: (key) => attrs.get(key),
    setAttribute: (key, value) => attrs.set(key, value),
  }
  context.window.matchMedia = () => ({ matches: true })
  context.localStorage = {
    getItem: (key) => storage.get(key),
    setItem: (key, value) => storage.set(key, value),
  }
  vm.runInContext(init, context)
  assert.notEqual(attrs.get('data-theme'), 'dark')
  loadScript(context, 'theme.js')
  vm.runInContext('initTheme()', context)
  const toggle = elements.get('theme-toggle').handlers.click
  toggle()
  assert.equal(attrs.get('data-theme'), 'dark')
  attrs.clear()
  vm.runInContext(init, context)
  assert.equal(attrs.get('data-theme'), 'dark')
  toggle()
  assert.equal(storage.get('taiga-theme'), 'light')
  context.localStorage = null
  attrs.clear()
  vm.runInContext(init, context)
  toggle()
  assert.equal(attrs.get('data-theme'), 'dark')
})
