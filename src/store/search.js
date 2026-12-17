import { store, NOTE_KINDS } from './posts.js'
import { escapeHtml } from '../utils.js'

// 分词：拉丁/数字按词，中文按单字 + 二元组，兼顾短查询与长词。
function tokenize(text, query = false) {
  const tokens = new Map()
  const add = (t) => {
    if (t) tokens.set(t, (tokens.get(t) || 0) + 1)
  }
  for (const m of String(text).toLowerCase().matchAll(/[a-z0-9]+/g)) add(m[0])
  for (const m of String(text).matchAll(/[\u4e00-\u9fff]+/g)) {
    const run = m[0]
    if (!query || run.length === 1) {
      for (const character of run) add(character)
    }
    for (let i = 0; i < run.length - 1; i++) add(run.slice(i, i + 2))
  }
  return tokens
}

const FIELD_WEIGHT = { title: 6, course: 5, chapter: 4, tags: 4, noteKind: 3, summary: 2, body: 1 }

class SearchIndex {
  constructor() {
    this.index = new Map()
    this.docs = new Map()
  }

  rebuild() {
    this.index = new Map()
    this.docs = new Map()
    for (const post of store.published) {
      const plain = store.plain(post)
      this.docs.set(post.slug, { title: post.title, plain })
      const fields = {
        title: post.title,
        course: post.course,
        chapter: post.chapter,
        tags: post.tags.join(' '),
        noteKind: post.type === 'note' ? NOTE_KINDS[post.noteKind] : '',
        summary: post.summary,
        body: plain,
      }
      // 合并同一文档各字段的词频权重，查询时直接按文档计分。
      for (const [field, value] of Object.entries(fields)) {
        for (const [token, frequency] of tokenize(value)) {
          if (!this.index.has(token)) this.index.set(token, new Map())
          const postings = this.index.get(token)
          const weight = FIELD_WEIGHT[field] * (1 + Math.log(frequency))
          postings.set(post.slug, (postings.get(post.slug) || 0) + weight)
        }
      }
    }
  }

  rank(tokens, filters = {}) {
    const scores = new Map()
    for (const token of tokens) {
      const postings = this.index.get(token)
      if (!postings) continue
      const idf = Math.log(1 + this.docs.size / postings.size)
      for (const [slug, weight] of postings) {
        const post = store.get(slug)
        if (!post || (filters.type && post.type !== filters.type)) continue
        if (filters.allowed && !filters.allowed.has(slug)) continue
        scores.set(slug, (scores.get(slug) || 0) + idf * weight)
      }
    }
    return [...scores.entries()].sort((a, b) => b[1] - a[1])
  }

  filterPosts(query, posts) {
    const allowed = new Set(posts.map((post) => post.slug))
    return this.rank(tokenize(query, true).keys(), { allowed })
      .map(([slug]) => store.get(slug))
  }

  search(query, limit = 20, filters = {}) {
    if (!query) return []
    const qTokens = [...tokenize(query, true).keys()]
    return this.rank(qTokens, filters)
      .slice(0, limit)
      .map(([slug, score]) => ({
        post: store.toListModel(store.get(slug)),
        score,
        snippet: this.snippet(slug, qTokens),
      }))
  }

  snippet(slug, qTokens) {
    const doc = this.docs.get(slug)
    if (!doc) return ''
    const text = doc.plain
    const lower = text.toLowerCase()
    let idx = -1
    let term = ''
    for (const t of qTokens) {
      const i = lower.indexOf(t)
      if (i !== -1) {
        idx = i
        term = t
        break
      }
    }
    if (idx === -1) return escapeHtml(doc.title)
    const start = Math.max(0, idx - 40)
    const end = Math.min(text.length, idx + term.length + 60)
    const head = start > 0 ? '…' : ''
    const tail = end < text.length ? '…' : ''
    return escapeHtml(head + text.slice(start, end) + tail)
  }
}

export const searchIndex = new SearchIndex()
searchIndex.rebuild()
