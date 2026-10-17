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
    addEventListener() {},
  }
  const window = { handlers: {}, addEventListener(name, handler) { this.handlers[name] = handler }, confirm: () => false }
  const context = vm.createContext({ document, window, setTimeout: () => 1, clearTimeout() {}, csrfHeaders: () => ({}) })
  return { context, elements, window }
}

function loadScript(context, filename) {
  const source = fs.readFileSync(new URL(`../public/js/${filename}`, import.meta.url), 'utf8')
  vm.runInContext(source.replace(/^import .*\n/, '').replace(/export /g, ''), context)
}

test('后台阻止放弃未保存编辑，保存期间的新修改仍保留未保存状态', async () => {
  const { context, elements, window } = browserContext()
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
