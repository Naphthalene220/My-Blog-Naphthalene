# 萘 · Naphthalene

一个用于记录随笔、游记、技术、摄影和大学学习笔记的个人博客。页面以森林绿和冷色调为主，采用构成主义风格。

项目使用 Node.js、Express 和 EJS，在服务端渲染页面，以原生 JavaScript 增强浏览器交互。文章与笔记保存为 Markdown 文件，图片和 PDF 保存到本地目录，无需数据库，也没有编译步骤。

## 功能

- **博客**：文章分页、按年份归档、标签筛选、封面和草稿。首页根据已有标签显示技术、摄影、游记或随笔标记，无需新增内容字段。首页按时间展示标题和摘要，封面在详情页显示。
- **学习栏目**：按学年、学期、课程和章节归档，支持笔记类型筛选及同课程前后篇导航。手机筛选默认收起，已选条件可逐项移除。
- **PDF 附件**：每篇学习笔记可添加一个 PDF，支持上传、替换、移除、在线预览和下载，单个文件最大 100 MB。
- **Markdown**：代码高亮、KaTeX 数学公式、图片画廊及文内目录。
- **阅读与发现**：前后台共用主题，默认浅色，切换后记住选择。支持阅读进度、即时搜索、博客 RSS、学习笔记 RSS 和站点地图。手机端保留顶部搜索入口，文章目录可展开并随阅读吸顶。
- **关于页**：在后台编辑一句简介和一个 Markdown 列表，列表项以加粗的字段名开头。文章、笔记、课程统计及最近三条更新仅使用已发布内容，按更新日期（未填时使用发布日期）倒序排列。
- **管理后台**：密码登录、内容编辑与预览、图片上传与管理、关于页编辑、站点设置。工作台提供内容库搜索、吸顶保存栏、未保存状态提示和保存快捷键（Ctrl / ⌘ + S）；文章、学习笔记和关于页支持 Markdown 实时预览，停止输入约 300 毫秒刷新，可收起，预览不会保存正文，图片库可按文件名筛选。

## 本地运行

需要 Node.js 18 或以上版本，以及 npm。

```bash
npm install
cp .env.example .env
```

编辑 `.env`，设置后台密码 `ADMIN_PASSWORD` 和会话密钥 `SESSION_SECRET`，再启动：

```bash
npm run dev
```

默认访问地址：

- 站点：<http://localhost:3000>
- 后台：<http://localhost:3000/admin>

后台只有一个管理员账号，使用 `.env` 中的密码登录。未设置 `ADMIN_PASSWORD` 时无法登录。

| 命令 | 用途 |
| --- | --- |
| `npm install` | 安装项目依赖 |
| `npm run dev` | 使用 Node.js watch 模式运行 |
| `npm start` | 正常启动服务 |
| `npm test` | 串行执行 Node.js 内置测试 |
| `npm ci --omit=dev` | 按锁文件安装生产依赖 |

## 配置

运行配置写在 `.env` 中，不应提交到 Git。

| 变量 | 说明 |
| --- | --- |
| `NODE_ENV` | 本地使用 `development`，生产使用 `production` |
| `PORT` | 监听端口，默认 `3000` |
| `ADMIN_PASSWORD` | 后台登录密码 |
| `SESSION_SECRET` | 会话签名密钥；生产环境应设置固定的随机密钥 |
| `BASE_URL` | 站点公开地址，用于 RSS 和站点地图的绝对链接 |

未设置 `BASE_URL` 时，使用 `config/site.json` 中的 `baseUrl`，再回退到本地地址。

站点名称、简介、作者信息、链接、分页数量和页脚保存在 `config/site.json` 中。常用字段可通过后台「设置」修改；后台保存后立即生效。直接编辑此配置文件后需要重启服务。

## 写文章

在后台新建内容，选择「普通文章」，填写标题和正文后保存。勾选「草稿」可暂缓发布。

也可以在 `content/posts/` 中创建 Markdown 文件，例如 `first-post.md`：

```markdown
---
type: post
title: "第一篇文章"
date: "2026-09-29"
tags: [技术, 随笔]
summary: "用于列表页展示的摘要"
draft: false
---

## 开始记录

这里是正文。
```

文件开头的 YAML 区域称为 frontmatter，用来保存内容信息：

| 字段 | 说明 |
| --- | --- |
| `type` | `post` 为普通文章，`note` 为学习笔记；省略时视为普通文章 |
| `slug` | 可选，决定详情页地址；直接创建文件时默认使用文件名（不含 `.md`） |
| `title` | 标题 |
| `date` | 日期，建议使用 `YYYY-MM-DD` 格式 |
| `updated` | 可选，更新日期 |
| `tags` | 标签数组，例如 `[技术, 随笔]` |
| `summary` | 可选，留空时从 Markdown 正文自动生成摘要 |
| `cover` | 可选，封面图地址，例如 `/content/images/taiga.svg` |
| `draft` | `true` 为草稿，`false` 为公开内容 |

后台生成的 slug 使用标题。通过后台保存时，slug 只能包含文字、数字、连字符和下划线，最长 120 个字符。新建时如果标题生成的 slug 与现有内容重复，会提示冲突，不会覆盖原文；请修改标题后重试。编辑已有内容时保持原 slug。后台会在离开未保存内容时提醒，并检测其他窗口或外部文件修改造成的版本冲突。

服务运行时会监听 `content/posts/` 的 Markdown 文件变化，并重新加载内容与搜索索引。

## 整理学习笔记

在后台选择「学习笔记」，填写学年、学期、课程名称和笔记类型。课程名称支持选择已有课程，也可以输入新课程。

学习笔记同样保存到 `content/posts/`，通过 `type: note` 区分：

```markdown
---
type: note
title: "函数与极限"
date: "2026-09-29"
academicYear: "2026-2027"
term: 1
course: "高等数学"
courseCode: "MATH101"
chapter: "第一章 函数与极限"
chapterOrder: 1
noteKind: lecture
tags: [数学, 极限]
draft: false
---

## 极限的定义

这里是课程笔记。
```

| 字段 | 要求 |
| --- | --- |
| `academicYear` | 必填，两个连续年份，例如 `2026-2027` |
| `term` | 必填，`1` 为第一学期，`2` 为第二学期 |
| `course` | 必填，课程名称 |
| `noteKind` | 必填，取值见下表 |
| `courseCode` | 可选，课程代码 |
| `chapter` | 可选，章节名称；留空时归入「综合」 |
| `chapterOrder` | 可选，非负数字，用于章节排序 |
| `pdf` | 可选，本站 PDF 附件地址 |

| 笔记类型 | 显示名称 |
| --- | --- |
| `lecture` | 课堂 |
| `textbook` | 教材 |
| `lab` | 实验 |
| `assignment` | 作业 |
| `review` | 复习 |
| `other` | 其他 |

公开学习笔记出现在 `/study`、全站搜索、学习笔记 RSS 和站点地图中，不进入普通博客首页、文章归档或主 RSS。草稿不会出现在这些公开内容列表或详情页中。

### 添加 PDF

1. 在后台新建或打开一篇学习笔记。
2. 点击「上传 / 替换 PDF」，选择文件。
3. 上传成功后点击「保存」。正文可以留空。
4. 进入学习栏目，打开笔记即可预览、打开或下载 PDF。

单个 PDF 最大 **100 MB（104,857,600 字节）**。上传需要管理员登录和有效的 CSRF 令牌，服务端会检查扩展名、MIME 类型及 PDF 头尾标记。

每篇笔记支持一个 PDF 附件。替换或移除后需要再次保存；浏览器不支持内嵌预览时，可以打开新页面或下载阅读。搜索只索引笔记元数据和 Markdown 正文，不提取 PDF 内文。

PDF 文件保存到 `content/documents/`，地址写入 frontmatter，例如：

```yaml
pdf: /content/documents/course-notes.pdf
```

手动填写地址时，文件必须已经存在，文件名只能使用英文字母、数字、连字符和下划线，扩展名为 `.pdf`。后台上传会自动生成唯一文件名。

附件通过公开静态地址访问，草稿的附件也可通过地址访问。移除附件、替换附件或删除笔记不会删除原 PDF 文件，需要自行清理不再使用的文件。

## Markdown 与图片

代码块注明语言后会自动高亮：

````markdown
```js
const message = 'Hello, Naphthalene'
console.log(message)
```
````

数学公式支持行内 `$E = mc^2$` 和独立公式块：

```markdown
$$
\int_0^1 x^2 \, dx = \frac{1}{3}
$$
```

同一段落中连续写多张图片会组成画廊，单击图片可放大：

```markdown
![照片一](/content/images/photo-01.svg)
![照片二](/content/images/photo-02.svg)
```

后台支持插入正文图片、上传封面，以及拖拽图片到正文。上传格式包括 JPG、PNG、WebP、GIF 和 AVIF，单张最大 20 MB；不支持上传 SVG。仓库中的已有 SVG 图片仍可用于展示。

Markdown 中的原始 HTML 会被转义，不支持通过正文嵌入 HTML 标签。关于页使用相同的 Markdown 渲染方式。

## 页面与接口

| 地址 | 用途 |
| --- | --- |
| `/` | 普通文章首页，支持 `?page=2` 分页 |
| `/posts/:slug` | 文章详情 |
| `/archive` | 按年份归档，支持 `?tag=标签` |
| `/study` | 学习归档，支持 `year`、`term`、`course`、`kind`、`tag` 筛选 |
| `/notes/:slug` | 学习笔记详情 |
| `/about` | 关于页 |
| `/search?q=关键词` | 全站搜索 |
| `/feed.xml`、`/rss.xml` | 普通文章 RSS |
| `/study/feed.xml` | 学习笔记 RSS |
| `/sitemap.xml` | 站点地图 |
| `/admin/posts` | 文章和学习笔记管理 |
| `/admin/media` | 图片管理 |
| `/admin/about` | 关于页编辑 |
| `/admin/settings` | 站点设置 |

公开 JSON 接口位于 `/api`：

| 接口 | 用途 |
| --- | --- |
| `GET /api/posts` | 文章列表，支持 `page`、`tag`、`q` |
| `GET /api/posts/:slug` | 文章详情 |
| `GET /api/notes` | 学习笔记列表，支持分页、关键词和学习归档筛选 |
| `GET /api/notes/:slug` | 学习笔记详情 |
| `GET /api/study` | 学习归档分组 |
| `GET /api/search?q=关键词` | 搜索结果 |
| `GET /api/tags` | 普通文章标签 |
| `GET /api/archive` | 按年份分组的普通文章列表，字段与 `/api/posts` 一致 |

## 目录结构

```text
config/site.json          站点配置
content/
  posts/                  文章和学习笔记（Markdown + frontmatter）
  pages/about.md          关于页正文
  images/                 图片资源
    uploads/              后台上传的图片
  documents/              PDF 附件
src/
  routes/                 公开页面、JSON 接口和后台路由
  store/                  内容读写与搜索索引
  render/                 Markdown、RSS 和站点地图渲染
  auth.js                 登录、会话与 CSRF 校验
  uploads.js              文件类型和签名校验
views/                    EJS 页面与公共模板
public/                   浏览器 JavaScript、CSS 和静态资源
test/                     自动化测试
server.js                 服务入口与内容文件监听
```

## 部署与备份

部署到可运行 Node.js 的服务器，安装依赖后启动：

```bash
npm ci --omit=dev
npm start
```

生产环境在 `.env` 中设置 `NODE_ENV=production`、后台密码、固定的会话密钥，以及真实的 HTTPS `BASE_URL`。生产环境的会话 Cookie 要求 HTTPS；应用已配置为信任一层代理，反向代理需要正确传递请求协议。

如使用反向代理，请将请求体大小限制设为大于 100 MB，为 multipart 表单开销留出空间，否则 PDF 可能在到达应用前被拒绝。PDF 以流式方式写入磁盘临时文件，校验通过后再发布；保存笔记时只读取 PDF 头尾标记。图片仍在内存中接收，单张上限为 20 MB。

文章、关于页和站点配置使用同目录临时文件完成原子替换，减少中断导致文件不完整的风险；这不能替代历史版本或备份。

内容和配置需要持久化保存。备份至少包括 `config/site.json` 和整个 `content/` 目录；`.env` 应另行安全保存。后台上传的图片和 PDF 已被 Git 忽略，仅拉取仓库无法恢复这些文件。

当前会话使用进程内存存储，重启后需要重新登录。多实例运行还需要共享会话存储、共享内容文件，并协调各实例的内容与搜索索引更新。

## 开发与验证

```bash
npm test
```

测试覆盖同名及版本冲突、原子文件保存、中文搜索与多字段权重、搜索输出转义、组合筛选、草稿访问、CSRF、错误响应、编辑状态与搜索请求顺序，以及 PDF 上传、保存、下载、范围请求和 100 MB 边界。PDF 集成测试会在本机启动临时 HTTP 服务，因此运行环境需要允许监听本地端口。

项目使用原生 ES Modules，遵循现有的两空格缩进、单引号和不加分号风格。修改 `public/` 下的资源后，需要递增 `src/config.js` 中的 `assetVersion`，以更新浏览器缓存。
