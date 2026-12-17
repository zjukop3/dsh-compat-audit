#!/usr/bin/env node
/**
 * Warm a local cache of npm registry documents for every package that the
 * awesome-dsh-plugin catalog lists under an npm name.
 *
 * The full packument is needed because the market index format requires a
 * per-version publish timestamp, and only the full document carries `time`.
 * Responses land in `data/npm/<sha1>.json` so a rerun resumes instead of
 * re-downloading 8k documents.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const CACHE = join(root, 'data', 'npm')
const CATALOG = process.env.CATALOG ?? join(root, 'data', 'awesome-plugins.json')
const CONCURRENCY = Number(process.env.CONCURRENCY ?? 16)
const REGISTRY = process.env.REGISTRY ?? 'https://registry.npmjs.org'

const key = name => createHash('sha1').update(name).digest('hex')

async function readCatalog() {
  const raw = JSON.parse(await readFile(CATALOG, 'utf8'))
  const list = Array.isArray(raw) ? raw : raw.plugins
  return list.filter(item => typeof item?.npm === 'string' && item.npm.trim() !== '')
}

async function fetchOne(name, attempt = 1) {
  const file = join(CACHE, `${key(name)}.json`)
  if (existsSync(file)) return { name, status: 'cached' }
  const url = `${REGISTRY}/${name.startsWith('@') ? name.replace('/', '%2f') : name}`
  try {
    const response = await fetch(url, {
      headers: { accept: 'application/json', 'user-agent': 'dsh-market-index-builder' },
      signal: AbortSignal.timeout(30_000),
    })
    if (response.status === 404) {
      await writeFile(file, JSON.stringify({ __missing: true, name }))
      return { name, status: 'missing' }
    }
    if (!response.ok) throw new Error(`HTTP ${String(response.status)}`)
    const text = await response.text()
    JSON.parse(text)
    await writeFile(file, text)
    return { name, status: 'fetched' }
  } catch (error) {
    if (attempt < 4) {
      await new Promise(resolve => setTimeout(resolve, 400 * attempt))
      return fetchOne(name, attempt + 1)
    }
    return { name, status: 'failed', error: String(error) }
  }
}

async function main() {
  await mkdir(CACHE, { recursive: true })
  const packages = await readCatalog()
  const names = [...new Set(packages.map(item => item.npm))]
  const already = new Set((await readdir(CACHE)).map(file => file.replace(/\.json$/, '')))
  const todo = names.filter(name => !already.has(key(name)))
  console.log(`catalog npm names: ${String(names.length)}, cached: ${String(names.length - todo.length)}, to fetch: ${String(todo.length)}`)

  let done = 0
  const tally = {}
  const queue = [...todo]
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    for (;;) {
      const name = queue.shift()
      if (name === undefined) return
      const result = await fetchOne(name)
      tally[result.status] = (tally[result.status] ?? 0) + 1
      done += 1
      if (done % 250 === 0) console.log(`  ${String(done)}/${String(todo.length)}`, JSON.stringify(tally))
      if (result.status === 'failed') console.log('  FAIL', name, result.error)
    }
  }))
  console.log('done', JSON.stringify(tally))
}

await main()
