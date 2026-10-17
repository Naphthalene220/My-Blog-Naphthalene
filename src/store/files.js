import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

// 临时文件与目标位于同一目录，替换时读者只会看到完整的新旧版本。
export function writeFileAtomic(file, content, { exclusive = false } = {}) {
  const temporary = path.join(path.dirname(file), `.${path.basename(file)}-${randomUUID()}.tmp`)
  try {
    fs.writeFileSync(temporary, content, { encoding: 'utf8', flag: 'wx' })
    if (exclusive) fs.linkSync(temporary, file)
    else fs.renameSync(temporary, file)
  } finally {
    fs.rmSync(temporary, { force: true })
  }
}
