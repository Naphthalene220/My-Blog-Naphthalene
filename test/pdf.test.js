import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createApp } from '../src/app.js'
import { env } from '../src/config.js'
import { DOCUMENTS_DIR } from '../src/paths.js'
import { store } from '../src/store/posts.js'
import { searchIndex } from '../src/store/search.js'
import { allowedPdfType, hasValidPdfSignature, isSafePdfUrl } from '../src/uploads.js'

// Minimal PDF containing one blank page and a valid cross-reference table.
function makePdf() {
  let source = '%PDF-1.4\n'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] >>',
  ]
  const offsets = [0]
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(source))
    source += `${index + 1} 0 obj\n${object}\nendobj\n`
  })
  const xref = Buffer.byteLength(source)
  source += 'xref\n0 4\n0000000000 65535 f \n'
  for (const offset of offsets.slice(1)) source += `${String(offset).padStart(10, '0')} 00000 n \n`
  source += `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(source)
}

test('PDF 上传校验扩展名、MIME、头尾标记和安全的本地地址', () => {
  assert.equal(allowedPdfType('课件.PDF', 'application/pdf'), true)
  assert.equal(allowedPdfType('fake.pdf', 'text/html'), false)
  assert.equal(allowedPdfType('fake.html', 'application/pdf'), false)
  assert.equal(hasValidPdfSignature(makePdf()), true)
  assert.equal(hasValidPdfSignature(Buffer.from('<script>alert(1)</script>')), false)
  assert.equal(hasValidPdfSignature(Buffer.from('%PDF-1.4\ntruncated')), false)
  assert.equal(isSafePdfUrl('/content/documents/course-1.pdf'), true)
  for (const value of ['https://example.com/a.pdf', 'javascript:alert(1)', '/content/documents/../a.pdf', '/content/documents/a.pdf?x=1']) {
    assert.equal(isSafePdfUrl(value), false)
  }
})

test('后台上传 PDF、保存和重新编辑笔记，前台可预览、下载并支持范围请求', async () => {
  const previousPassword = env.adminPassword
  env.adminPassword = 'pdf-test-password'
  const server = createApp().listen(0, '127.0.0.1')
  await new Promise((resolve, reject) => {
    server.once('listening', resolve)
    server.once('error', reject)
  })
  const baseUrl = `http://127.0.0.1:${server.address().port}`
  const slug = 'test-pdf-note'
  const files = []
  let cookie = ''
  let csrf = ''
  async function request(url, options = {}) {
    return fetch(baseUrl + url, { redirect: 'manual', ...options })
  }
  async function upload(body, filename = 'lecture.pdf', type = 'application/pdf', token = csrf) {
    const form = new FormData()
    if (body) form.append('file', new Blob([body], { type }), filename)
    return request('/admin/upload-pdf', {
      method: 'POST', headers: { Cookie: cookie, 'x-csrf-token': token }, body: form,
    })
  }
  async function largeUpload(size) {
    const boundary = 'pdf-test-boundary'
    const header = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="large.pdf"\r\nContent-Type: application/pdf\r\n\r\n`)
    const pdf = makePdf()
    // Whitespace before %%EOF leaves cross-reference offsets unchanged.
    const paddingSize = size - pdf.length
    const chunk = Buffer.alloc(1024 * 1024, 32)
    async function* parts() {
      yield header
      yield pdf.subarray(0, pdf.length - 6)
      let remaining = paddingSize
      while (remaining > 0) {
        const length = Math.min(remaining, chunk.length)
        yield chunk.subarray(0, length)
        remaining -= length
      }
      yield pdf.subarray(-6)
      yield Buffer.from(`\r\n--${boundary}--\r\n`)
    }
    return request('/admin/upload-pdf', {
      method: 'POST',
      headers: { Cookie: cookie, 'x-csrf-token': csrf, 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body: Readable.from(parts()),
      duplex: 'half',
    })
  }
  try {
    const anonymous = await upload(makePdf())
    assert.equal(anonymous.status, 302)
    assert.equal(anonymous.headers.get('location'), '/admin/login')

    const loginPage = await request('/admin/login')
    cookie = loginPage.headers.get('set-cookie').split(';')[0]
    csrf = (await loginPage.text()).match(/name="_csrf" value="([^"]+)"/)[1]
    const login = await request('/admin/login', {
      method: 'POST',
      headers: { Cookie: cookie, 'Content-Type': 'application/json', 'x-csrf-token': csrf },
      body: JSON.stringify({ password: env.adminPassword }),
    })
    assert.equal(login.status, 302)
    cookie = login.headers.get('set-cookie').split(';')[0]
    const dashboard = await request('/admin/posts', { headers: { Cookie: cookie } })
    const html = await dashboard.text()
    csrf = html.match(/name="csrf-token" content="([^"]+)"/)[1]
    assert.match(html, /最大 100 MB/)
    assert.match(html, /id="btn-upload-pdf"/)

    assert.equal((await upload(makePdf(), 'lecture.pdf', 'application/pdf', 'invalid')).status, 403)
    assert.equal((await upload(null)).status, 400)
    assert.equal((await upload(makePdf(), 'lecture.txt')).status, 400)
    assert.equal((await upload(makePdf(), 'lecture.pdf', 'text/html')).status, 400)
    assert.equal((await upload(Buffer.from('<html>fake</html>'))).status, 400)

    const uploaded = await upload(makePdf())
    assert.equal(uploaded.status, 200)
    const { url } = await uploaded.json()
    files.push(path.join(DOCUMENTS_DIR, path.basename(url)))
    assert.equal(isSafePdfUrl(url), true)

    const metadata = {
      slug, type: 'note', title: 'PDF 课件', academicYear: '2026-2027',
      term: 1, course: 'PDF 测试课程', noteKind: 'lecture', pdf: url, content: '',
    }
    async function save(data) {
      return request('/admin/posts', {
        method: 'POST',
        headers: { Cookie: cookie, 'x-csrf-token': csrf, 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
    }
    assert.equal((await save(metadata)).status, 200)
    assert.equal(store.getNote(slug).pdf, url)
    const edit = await request(`/admin/posts/${slug}`, { headers: { Cookie: cookie } })
    const editedPost = (await edit.json()).post
    assert.equal(editedPost.pdf, url)
    assert.equal(typeof editedPost.revision, 'string')
    const updated = await save({ ...metadata, revision: editedPost.revision, content: '新版正文' })
    assert.equal(updated.status, 200)
    const updatedBody = await updated.json()
    assert.notEqual(updatedBody.revision, editedPost.revision)
    assert.equal((await save({ ...metadata, revision: editedPost.revision })).status, 409)
    assert.equal(store.getNote(slug).source.trim(), '新版正文')
    assert.equal((await save({ ...metadata, slug: '', title: `${slug}-new` })).status, 200)
    files.push(store.getRaw(`${slug}-new`).file)
    assert.equal((await save({ ...metadata, slug: '', title: `${slug}-new` })).status, 409)
    const detail = await (await request(`/notes/${slug}`)).text()
    assert.match(detail, /class="note-pdf-viewer"/)
    assert.match(detail, /download>下载 PDF/)
    const archive = await (await request('/study?course=PDF%20测试课程')).text()
    assert.match(archive, /课堂 · PDF/)
    const download = await request(url)
    assert.equal(download.headers.get('content-type'), 'application/pdf')
    assert.equal(download.headers.get('x-content-type-options'), 'nosniff')
    assert.deepEqual(Buffer.from(await download.arrayBuffer()), makePdf())
    const range = await request(url, { headers: { Range: 'bytes=0-7' } })
    assert.equal(range.status, 206)
    assert.equal(await range.text(), '%PDF-1.4')

    for (const pdf of ['javascript:alert(1)', '/content/documents/../a.pdf', '/content/documents/missing.pdf']) {
      assert.equal((await save({ ...metadata, pdf })).status, 400)
    }
    assert.equal((await save({ ...metadata, pdf: '' })).status, 200)
    assert.equal(store.getNote(slug).pdf, '')
    assert.doesNotMatch(await (await request(`/notes/${slug}`)).text(), /note-pdf-viewer/)

    const maxSize = 100 * 1024 * 1024
    const atLimit = await largeUpload(maxSize)
    assert.equal(atLimit.status, 200)
    const large = await atLimit.json()
    const largeFile = path.join(DOCUMENTS_DIR, path.basename(large.url))
    files.push(largeFile)
    assert.equal(fs.statSync(largeFile).size, maxSize)
    const overLimit = await largeUpload(maxSize + 1)
    assert.equal(overLimit.status, 400)
    assert.match((await overLimit.json()).error, /100 MB/)
  } finally {
    store.deletePost(slug)
    searchIndex.rebuild()
    for (const file of files) fs.rmSync(file, { force: true })
    store.reload()
    searchIndex.rebuild()
    env.adminPassword = previousPassword
    await new Promise((resolve) => {
      server.close(resolve)
      server.closeAllConnections()
    })
  }
})
