import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { store } from '../src/store/posts.js'
import { searchIndex } from '../src/store/search.js'
import { writeFileAtomic } from '../src/store/files.js'
import { createApp } from '../src/app.js'
import { env } from '../src/config.js'

const prefix = `test-reliability-${randomUUID()}`

test('新建同名文章不会覆盖原文，过期版本无法覆盖其他窗口的修改', () => {
  const title = `${prefix}-collision`
  try {
    const original = store.savePost({ title }, '原始正文')
    assert.throws(() => store.savePost({ title }, '覆盖正文'), { code: 'POST_CONFLICT' })
    assert.equal(store.getRaw(title).source.trim(), '原始正文')
    const updated = store.savePost({ slug: title, title, revision: original.revision }, '第二版')
    assert.notEqual(updated.revision, original.revision)
    assert.throws(() => store.savePost({ slug: title, title, revision: original.revision }, '过期内容'), { code: 'POST_CONFLICT' })
    // 手动编辑文件时，即使内存索引尚未重建，也不能覆盖磁盘上的新版本。
    fs.appendFileSync(updated.file, '\n外部编辑\n')
    assert.throws(() => store.savePost({ slug: title, title, revision: updated.revision }, '覆盖外部编辑'), { code: 'POST_CONFLICT' })
    assert.match(fs.readFileSync(updated.file, 'utf8'), /外部编辑/)
    fs.unlinkSync(updated.file)
    assert.throws(() => store.savePost({ slug: title, title, revision: updated.revision }, ''), { code: 'POST_CONFLICT' })
  } finally {
    store.deletePost(title)
    searchIndex.rebuild()
  }
})

test('无效日期不会产生新文件', () => {
  assert.throws(() => store.savePost({ title: `${prefix}-date`, date: 'invalid' }, ''), { code: 'INVALID_POST' })
  assert.equal(store.getRaw(`${prefix}-date`), null)
})

test('原子写入拒绝意外覆盖，并清理临时文件', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'blog-atomic-'))
  const file = path.join(directory, 'post.md')
  try {
    writeFileAtomic(file, '原文', { exclusive: true })
    assert.throws(() => writeFileAtomic(file, '覆盖', { exclusive: true }), { code: 'EEXIST' })
    assert.equal(fs.readFileSync(file, 'utf8'), '原文')
    writeFileAtomic(file, '新版')
    assert.equal(fs.readFileSync(file, 'utf8'), '新版')
    assert.deepEqual(fs.readdirSync(directory), ['post.md'])
  } finally {
    fs.rmSync(directory, { recursive: true, force: true })
  }
})

test('中文单字可检索，多字段命中累计权重，标题摘要始终转义', () => {
  const slugs = ['title', 'both', 'html', 'draft'].map((name) => `${prefix}-${name}`)
  try {
    store.savePost({ slug: slugs[0], title: 'quartzsearch' }, '森与无关内容')
    store.savePost({ slug: slugs[1], title: 'quartzsearch' }, 'quartzsearch 森林摄影')
    store.savePost({ slug: slugs[2], title: '<img src=x onerror=alert(1)> needlesearch' }, '无关内容')
    store.savePost({ slug: slugs[3], title: 'quartzsearch', draft: true }, 'quartzsearch')
    searchIndex.rebuild()
    const hits = searchIndex.search('quartzsearch')
    assert.equal(hits[0].post.slug, slugs[1])
    assert.ok(hits[0].score > hits[1].score)
    assert.equal(hits.some((hit) => hit.post.slug === slugs[3]), false)
    assert.ok(searchIndex.search('森').some((hit) => hit.post.slug === slugs[1]))
    assert.equal(searchIndex.search('森林').some((hit) => hit.post.slug === slugs[0]), false)
    const snippet = searchIndex.search('needlesearch')[0].snippet
    assert.match(snippet, /&lt;img/)
    assert.doesNotMatch(snippet, /<img/)
  } finally {
    for (const slug of slugs) store.deletePost(slug)
    searchIndex.rebuild()
  }
})

test('接口组合筛选、搜索转义、元信息及错误响应保持一致', async () => {
  const slugs = ['included', 'excluded', 'hidden'].map((name) => `${prefix}-${name}`)
  const app = createApp()
  // 在现有错误处理前触发异常，验证公开响应不泄露原始异常。
  const originalSearch = searchIndex.search
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  try {
    store.savePost({ slug: slugs[0], title: '<img src=x onerror=alert(1)> apiword', tags: ['selected'] }, '只有正文')
    store.savePost({ slug: slugs[1], title: 'apiword', tags: ['other'] }, '只有正文')
    store.savePost({ slug: slugs[2], title: 'apiword', tags: ['selected'], draft: true }, '')
    searchIndex.rebuild()
    const list = await (await fetch(`${base}/api/posts?q=apiword&tag=selected`)).json()
    assert.deepEqual(list.posts.map((post) => post.slug), [slugs[0]])
    const home = await fetch(`${base}/`)
    assert.equal(home.status, 200)
    assert.equal(home.headers.get('set-cookie'), null)
    assert.match(await home.text(), /id="latest-posts"/)
    const tagged = await (await fetch(`${base}/archive?tag=selected`)).text()
    assert.ok(tagged.includes(`/posts/${slugs[0]}`))
    assert.ok(!tagged.includes(slugs[1]) && !tagged.includes(slugs[2]))
    const searchHtml = await (await fetch(`${base}/search?q=apiword`)).text()
    assert.doesNotMatch(searchHtml, /<img src=x onerror/)
    assert.match(searchHtml, /&lt;img/)
    const detail = await (await fetch(`${base}/posts/${slugs[0]}`)).text()
    assert.ok(detail.includes(`<link rel="canonical" href="${env.baseUrl}/posts/${slugs[0]}"`))
    assert.match(detail, /property="og:type" content="article"/)
    assert.match(detail, /name="description" content="只有正文"/)
    const { archive } = await (await fetch(`${base}/api/archive`)).json()
    const archived = archive.flatMap((group) => group.posts)
    assert.deepEqual(archived.find((post) => post.slug === slugs[0]), list.posts[0])
    assert.ok(archived.every((post) => post.type === 'post' && !post.draft))
    assert.ok(!archived.some((post) => post.slug === slugs[2]))
    const studyHtml = await (await fetch(`${base}/study?year=2026-2027&course=Linear&kind=lecture`)).text()
    assert.match(studyHtml, /id="study-filter-panel" data-collapse-at="640"/)
    assert.match(studyHtml, /aria-label="移除筛选：Linear"/)
    assert.match(studyHtml, /href="\/study\?year=2026-2027&amp;kind=lecture" aria-label="移除筛选：Linear"/)
    assert.match(detail, /class="site-brand"[\s\S]*?<details class="reading-nav">[\s\S]*?<nav class="site-nav"[\s\S]*?<\/nav>\s*<form class="header-search[\s\S]*?<\/form>\s*<\/details>\s*<aside class="post-toc"/)
    assert.match(detail, /class="mobile-search" href="\/search"/)
    assert.match(detail, /id="toc-panel" data-collapse-at="900"/)
    assert.equal((await fetch(`${base}/posts/${slugs[2]}`)).status, 404)
    assert.equal((await fetch(`${base}/api/posts/${slugs[2]}`)).status, 404)
    const malformed = await fetch(`${base}/admin/posts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{broken',
    })
    assert.equal(malformed.status, 400)
    assert.deepEqual(await malformed.json(), { error: '请求格式有误，请检查后重试。' })
    const tooLarge = await fetch(`${base}/admin/posts`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: 'x'.repeat(2 * 1024 * 1024) }),
    })
    assert.equal(tooLarge.status, 413)
    const loginPage = await fetch(`${base}/admin/login`)
    const cookie = loginPage.headers.get('set-cookie').split(';')[0]
    const csrfFailure = await fetch(`${base}/admin/login`, {
      method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'test' }),
    })
    assert.equal(csrfFailure.status, 403)
    const privateMessage = 'private-server-path-secret'
    searchIndex.search = () => { throw new Error(privateMessage) }
    const failed = await fetch(`${base}/search?q=test`)
    assert.equal(failed.status, 500)
    const errorHtml = await failed.text()
    assert.match(errorHtml, /class="error-code">500/)
    assert.doesNotMatch(errorHtml, new RegExp(privateMessage))
  } finally {
    searchIndex.search = originalSearch
    for (const slug of slugs) store.deletePost(slug)
    searchIndex.rebuild()
    await new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
  }
})
