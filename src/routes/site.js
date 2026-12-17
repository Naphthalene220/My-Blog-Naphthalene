import { Router } from 'express'
import { store, NOTE_KINDS, isNoteKind, dateFormatted } from '../store/posts.js'
import { searchIndex } from '../store/search.js'
import { readPage } from '../store/pages.js'
import { site, env } from '../config.js'

const router = Router()

function paginate(list, page, perPage) {
  const total = list.length
  const pages = Math.max(1, Math.ceil(total / perPage))
  const p = Math.min(Math.max(1, page), pages)
  return {
    items: list.slice((p - 1) * perPage, p * perPage),
    page: p,
    pages,
    total,
    hasPrev: p > 1,
    hasNext: p < pages,
  }
}

function renderHome(req, res) {
  const perPage = site.paginate || 8
  const page = Math.max(1, parseInt(req.query.page, 10) || 1)
  const pg = paginate(store.publishedPosts, page, perPage)
  const posts = pg.items.map((p) => store.toListModel(p))
  res.render('pages/home', {
    pageTitle: site.title,
    description: site.description,
    posts,
    pagination: pg,
    canonicalUrl: `${env.baseUrl}/${pg.page > 1 ? `?page=${pg.page}` : ''}`,
  })
}

router.get('/', renderHome)
router.get('/page/:num', (req, res) => {
  req.query.page = req.params.num
  renderHome(req, res)
})

router.get('/posts/:slug', (req, res, next) => {
  const post = store.getPost(req.params.slug)
  if (!post) return next()
  const { prev: prevPost, next: nextPost } = store.neighbors(post.slug)
  res.render('pages/post', {
    pageTitle: post.title,
    description: store.toListModel(post).summary,
    socialType: 'article',
    socialImage: post.cover,
    post: store.toDetailModel(post),
    prev: prevPost ? store.toListModel(prevPost) : null,
    next: nextPost ? store.toListModel(nextPost) : null,
  })
})

router.get('/notes/:slug', (req, res, next) => {
  const note = store.getNote(req.params.slug)
  if (!note) return next()
  const { prev, next: nextNote } = store.noteNeighbors(note.slug)
  res.render('pages/note', {
    pageTitle: note.title,
    description: store.toListModel(note).summary,
    socialType: 'article',
    socialImage: note.cover,
    note: store.toDetailModel(note),
    prev: prev ? store.toListModel(prev) : null,
    next: nextNote ? store.toListModel(nextNote) : null,
  })
})

router.get('/study', (req, res) => {
  const filters = {
    year: String(req.query.year || ''),
    term: [1, 2].includes(Number(req.query.term)) ? Number(req.query.term) : '',
    course: String(req.query.course || ''),
    kind: isNoteKind(req.query.kind) ? req.query.kind : '',
    tag: String(req.query.tag || ''),
  }
  function filterUrl(changes = {}) {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries({ ...filters, ...changes })) {
      if (value !== '' && value != null) params.set(key, String(value))
    }
    return `/study${params.toString() ? `?${params}` : ''}`
  }
  const activeFilters = Object.entries(filters)
    .filter(([, value]) => value !== '')
    .map(([key, value]) => ({
      key,
      label: key === 'term' ? `第${value === 1 ? '一' : '二'}学期`
        : key === 'kind' ? NOTE_KINDS[value] : key === 'tag' ? `#${value}` : String(value),
      removeUrl: filterUrl({ [key]: '' }),
    }))
  const allNotes = store.publishedNotes
  const years = [...new Set(allNotes.map((note) => note.academicYear))].sort().reverse()
  const courses = store.courses()
  const archive = store.studyArchive(filters)
  res.render('pages/study', {
    pageTitle: '大学学习笔记',
    description: '按学年、学期、课程与章节整理的大学学习笔记。',
    archive,
    filters,
    filterUrl,
    activeFilters,
    years,
    courses,
    kinds: NOTE_KINDS,
    tags: store.tags('note'),
  })
})

router.get('/archive', (req, res) => {
  const tag = String(req.query.tag || '')
  res.render('pages/archive', {
    pageTitle: tag ? `# ${tag} · 归档` : '归档',
    archive: store.archive(tag),
    tags: store.tags(),
    activeTag: tag,
  })
})

router.get('/tags', (req, res) => res.redirect('/archive'))

router.get('/tags/:tag', (req, res) => {
  res.redirect(`/archive?tag=${encodeURIComponent(req.params.tag)}`)
})

router.get('/about', (req, res) => {
  const page = readPage('about')
  const published = store.published
  const notes = published.filter((item) => item.type === 'note')
  const recent = published
    .sort((a, b) => (b.updated || b.date) - (a.updated || a.date))
    .slice(0, 3)
    .map((item) => {
      const { title, url, category } = store.toListModel(item)
      return {
        title,
        url,
        label: item.type === 'note' ? item.course : category.label,
        date: dateFormatted(item.updated || item.date),
      }
    })
  res.render('pages/about', {
    pageTitle: '关于我',
    content: page.html,
    stats: [
      { count: published.length - notes.length, label: '篇文章', url: '/archive' },
      { count: notes.length, label: '篇笔记', url: '/study' },
      { count: new Set(notes.map((note) => note.course)).size, label: '门课程', url: '/study' },
    ],
    recent,
  })
})

router.get('/search', (req, res) => {
  const q = String(req.query.q || '').trim()
  const results = q ? searchIndex.search(q, 30) : []
  res.render('pages/search', { pageTitle: '搜索', q, results })
})

export default router
