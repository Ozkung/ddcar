import fs from 'fs'
import path from 'path'

const appDir = path.join(process.cwd(), 'src', 'app')

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full))
    else if (entry.isFile() && entry.name === 'page.tsx') out.push(full)
  }
  return out.sort()
}

const pages = walk(appDir).map((f) => path.relative(appDir, f).replace(/\\/g, '/'))

describe('all app pages', () => {
  it('has at least one page', () => {
    expect(pages.length).toBeGreaterThan(0)
  })

  it.each(pages)('%s exists and exports a default page component', (rel) => {
    const full = path.join(appDir, rel)
    const src = fs.readFileSync(full, 'utf8')
    expect(fs.existsSync(full)).toBe(true)
    // default export (function, const, or re-export)
    expect(src).toMatch(/export\s+default\s+|export\s*\{\s*default\s*\}/)
    // basic sanity: file is not empty
    expect(src.trim().length).toBeGreaterThan(20)
  })
})
