// 收集候选包名：翻 npm 搜索页，把关键词含 dsh 的包尽量抓全。
// npm 搜索单页上限 250，用 from 翻页；keywords 之外再加一次全文 dsh。
import fs from 'node:fs'
import path from 'node:path'

const DATA = path.join(import.meta.dirname, 'data')
const QUERIES = ['keywords:dsh-plugin', 'keywords:dsh', 'keywords:deepseek-harness', 'dsh plugin']
const PAGE = 250
const MAX_PAGES = 8

const names = new Set()

async function search(text, from) {
  const url = `https://registry.npmjs.org/-/v1/search?text=${encodeURIComponent(text)}&size=${PAGE}&from=${from}`
  const r = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(30_000) })
  if (!r.ok) return null
  return r.json()
}

for (const q of QUERIES) {
  let from = 0
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const j = await search(q, from)
    if (!j || !j.objects?.length) break
    for (const o of j.objects) {
      const n = o.package?.name
      // 只留看起来是 DSH 插件的：名字含 dsh/deepseek，或关键词里有 dsh
      const kw = o.package?.keywords ?? []
      if (n && (/dsh|deepseek/i.test(n) || kw.some((k) => /^dsh/i.test(k)))) names.add(n)
    }
    if (j.objects.length < PAGE) break
    from += PAGE
    await new Promise((r) => setTimeout(r, 300))
  }
}

const list = [...names].sort()
fs.mkdirSync(DATA, { recursive: true })
fs.writeFileSync(path.join(DATA, 'packages.json'), JSON.stringify(list, null, 1))
console.log(JSON.stringify({ queries: QUERIES.length, packages: list.length }))
