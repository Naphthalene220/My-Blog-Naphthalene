import express from 'express'
import path from 'node:path'
import { PUBLIC_DIR, VIEWS_DIR, IMAGES_DIR, DOCUMENTS_DIR, ROOT } from './paths.js'
import { site, env, assetVersion } from './config.js'
import { sessionMiddleware, attachCsrfToken } from './auth.js'
import { dateLong } from './store/posts.js'
import siteRouter from './routes/site.js'
import apiRouter from './routes/api.js'
import adminRouter from './routes/admin.js'
import { rssXml, studyRssXml, sitemapXml } from './render/feed.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  if (env.isProduction) app.set('trust proxy', 1)
  app.set('view engine', 'ejs')
  app.set('views', VIEWS_DIR)

  app.use((req, res, next) => {
    res.locals.site = site
    res.locals.env = env
    res.locals.assetVersion = assetVersion
    res.locals.path = req.path
    const canonicalPath = req.path.replace(/\/+$/, '') || '/'
    const query = new URLSearchParams()
    const allowed = canonicalPath === '/study' ? ['year', 'term', 'course', 'kind', 'tag']
      : canonicalPath === '/archive' ? ['tag'] : canonicalPath === '/search' ? ['q'] : []
    for (const key of allowed) {
      if (typeof req.query[key] === 'string' && req.query[key]) query.set(key, req.query[key])
    }
    res.locals.canonicalUrl = `${env.baseUrl}${canonicalPath}${query.toString() ? `?${query}` : ''}`
    res.locals.socialType = 'website'
    res.locals.socialImage = ''
    res.locals.helpers = {
      dateLong,
      activeClass: (href) =>
        href === '/'
          ? req.path === '/' || req.path.startsWith('/page/')
            ? 'is-active'
            : ''
          : req.path === href || req.path.startsWith(href + '/')
            ? 'is-active'
            : '',
    }
    res.locals.pageTitle = site.title
    res.locals.description = site.description
    next()
  })

  app.use(sessionMiddleware)

  // 开发期资源不设长缓存：用 ETag 每次协商（304），改动立即生效。
  app.use('/public', express.static(PUBLIC_DIR, { maxAge: 0, etag: true }))
  app.use('/content/images', express.static(IMAGES_DIR, { maxAge: 0, etag: true }))
  app.use('/content/documents', express.static(DOCUMENTS_DIR, {
    maxAge: 0,
    etag: true,
    setHeaders: (res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'self'")
    },
  }))
  app.use(
    '/vendor/katex',
    express.static(path.join(ROOT, 'node_modules/katex/dist'), {
      maxAge: '30d',
      immutable: true,
    }),
  )

  app.use(express.json({ limit: '2mb' }))
  app.use(express.urlencoded({ extended: true }))

  app.get('/feed.xml', (req, res) => res.type('application/rss+xml').send(rssXml()))
  app.get('/rss.xml', (req, res) => res.type('application/rss+xml').send(rssXml()))
  app.get('/study/feed.xml', (req, res) => res.type('application/rss+xml').send(studyRssXml()))
  app.get('/sitemap.xml', (req, res) => res.type('application/xml').send(sitemapXml()))

  app.use('/api', apiRouter)
  // 仅后台需要创建 CSRF 会话，避免给普通访客创建无用 Session。
  app.use('/admin', attachCsrfToken, adminRouter)
  app.use('/', siteRouter)

  // 404
  app.use((req, res) => {
    res.status(404).render('pages/404', { pageTitle: '404 · 页面不存在' })
  })

  // 请求错误与服务端错误
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err)
    const status = err.status === 413 ? 413 : err.status === 400 ? 400 : 500
    if (status === 500) console.error(err)
    const message = status === 413 ? '请求内容过大，请缩小后重试。'
      : status === 400 ? '请求格式有误，请检查后重试。' : '服务暂时出错，请稍后重试。'
    if (req.path.startsWith('/api/') || req.is('application/json') || req.get('x-csrf-token')) {
      return res.status(status).json({ error: message })
    }
    res.status(status).render('pages/404', {
      pageTitle: `${status} · 请求出错`,
      errorCode: status,
      error: message,
    })
  })

  return app
}
