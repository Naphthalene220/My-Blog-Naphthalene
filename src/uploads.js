import path from 'node:path'
import fs from 'node:fs'

const TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
}

export function allowedPdfType(filename, mimetype) {
  return path.extname(String(filename)).toLowerCase() === '.pdf' && mimetype === 'application/pdf'
}

export function hasValidPdfSignature(buffer) {
  if (!Buffer.isBuffer(buffer)) return false
  return /^%PDF-(?:1\.[0-7]|2\.0)(?:\r|\n)/.test(buffer.subarray(0, 10).toString('latin1')) &&
    /%%EOF\s*$/.test(buffer.subarray(-1024).toString('latin1'))
}

export function isSafePdfUrl(value) {
  return typeof value === 'string' && /^\/content\/documents\/[a-zA-Z0-9_-]+\.pdf$/.test(value)
}

export function allowedImageType(filename, mimetype) {
  const ext = path.extname(String(filename)).toLowerCase()
  return TYPES[ext] === mimetype ? ext : null
}

export function hasValidImageSignature(buffer, ext) {
  if (!Buffer.isBuffer(buffer)) return false
  if (ext === '.jpg' || ext === '.jpeg') {
    return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff
  }
  if (ext === '.png') {
    return buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))
  }
  if (ext === '.gif') {
    const signature = buffer.subarray(0, 6).toString('ascii')
    return signature === 'GIF87a' || signature === 'GIF89a'
  }
  if (ext === '.webp') {
    return buffer.length >= 12 &&
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  }
  if (ext === '.avif') {
    if (buffer.length < 16 || buffer.subarray(4, 8).toString('ascii') !== 'ftyp') return false
    const brands = buffer.subarray(8, Math.min(buffer.length, 32)).toString('ascii')
    return brands.includes('avif') || brands.includes('avis')
  }
  return false
}

// 仅读取头尾标记，保存大附件笔记时不将整个 PDF 载入内存。
export function hasValidPdfFile(file) {
  const descriptor = fs.openSync(file, 'r')
  try {
    const size = fs.fstatSync(descriptor).size
    const head = Buffer.alloc(Math.min(10, size))
    const tail = Buffer.alloc(Math.min(1024, size))
    fs.readSync(descriptor, head, 0, head.length, 0)
    fs.readSync(descriptor, tail, 0, tail.length, Math.max(0, size - tail.length))
    return hasValidPdfSignature(Buffer.concat([head, tail]))
  } finally {
    fs.closeSync(descriptor)
  }
}
