import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomUUID } from 'node:crypto'
import { store } from '../src/store/posts.js'
import { searchIndex } from '../src/store/search.js'
import { createApp } from '../src/app.js'

test('关于页统计公开内容、课程去重并按更新日期展示最新三条，草稿不公开', async () => {
  const slug = 'about-' + randomUUID()
  const server = createApp().listen(0, '127.0.0.1')
  await once(server, 'listening')
  const base = `http://127.0.0.1:${server.address().port}`
  const slugs = ['post', 'first', 'second', 'draft'].map((key) => slug + '-' + key)
  const counts = [store.publishedPosts.length + 1, store.publishedNotes.length + 2, store.courses().length + 1]
  try {
    const note = { type: 'note', course: slug, academicYear: '2026-2027', term: 1, noteKind: 'lecture' }
    store.savePost({ slug: slugs[0], date: '2020-01-01', updated: '9999-03-01', title: '<b>更新</b>' }, '')
    store.savePost({ ...note, slug: slugs[1], date: '9999-01-01' }, '')
    store.savePost({ ...note, slug: slugs[2], date: '9999-02-01' }, '')
    store.savePost({ ...note, slug: slugs[3], date: '9999-04-01', course: 'hidden-' + slug, draft: true }, '')
    const response = await fetch(base + '/about')
    assert.equal(response.status, 200)
    const html = await response.text()
    const stats = html.split('class="about-stats"')[1].split('</nav>')[0]
    assert.deepEqual([...stats.matchAll(/<b>(\d+)<\/b>/g)].map((m) => Number(m[1])), counts)
    const recent = html.split('class="about-recent"')[1].split('</section>')[0]
    assert.deepEqual([...recent.matchAll(/href="([^"]+)"/g)].map((m) => m[1]), [
      '/posts/' + slugs[0], '/notes/' + slugs[2], '/notes/' + slugs[1],
    ])
    assert.match(recent, /&lt;b&gt;更新&lt;\/b&gt;/)
    assert.ok(!html.includes(slugs[3]))
  } finally {
    for (const key of slugs) store.deletePost(key)
    searchIndex.rebuild()
    server.close()
    server.closeAllConnections()
  }
})
