#!/usr/bin/env node
/**
 * Validate a built market index with the DSH host's own format-1 parser and
 * report what a Discover tab will see.
 *
 * Usage: node scripts/verify-market-index.mjs [path] [--url INDEX_URL]
 */
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMarketIndex, MarketIndexError } from '../vendor/parse-market-index.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const args = process.argv.slice(2)
const at = args.indexOf('--url')
const indexUrl = at === -1 ? 'https://zjukop3.github.io/dsh-compat-audit/market-index.json' : args[at + 1]
const file = args.find((arg, position) => !arg.startsWith('--') && (at === -1 || position !== at + 1)) ?? join(root, 'out', 'market-index.json')

const text = await readFile(file, 'utf8')
let index
try {
  index = parseMarketIndex(JSON.parse(text), indexUrl)
} catch (error) {
  if (error instanceof MarketIndexError) {
    console.error(`INVALID at ${error.path}: ${error.reason}`)
    process.exit(1)
  }
  throw error
}

const withDsh = index.plugins.filter(plugin => plugin.versions.some(version => version.engines.dsh !== undefined))
const withoutDsh = index.plugins.length - withDsh.length
const categoryCount = {}
for (const plugin of index.plugins) {
  const id = plugin.metadata.category ?? '(none)'
  categoryCount[id] = (categoryCount[id] ?? 0) + 1
}
const versions = index.plugins.reduce((sum, plugin) => sum + plugin.versions.length, 0)

console.log(`VALID: ${file}`)
console.log(`  index URL     ${indexUrl}`)
console.log(`  bytes         ${Buffer.byteLength(text).toLocaleString('en-US')}`)
console.log(`  plugins       ${index.plugins.length.toLocaleString('en-US')}`)
console.log(`  versions      ${versions.toLocaleString('en-US')}`)
console.log(`  categories    ${String(Object.keys(index.metadata.categories).length)}`)
console.log(`  sort keys     ${Object.keys(index.metadata.sortKeys).join(', ') || '(none)'}`)
console.log(`  dsh range set ${withDsh.length.toLocaleString('en-US')} declared / ${withoutDsh.toLocaleString('en-US')} any-version`)
console.log('  per category  ' + Object.entries(categoryCount).sort((left, right) => right[1] - left[1]).slice(0, 12)
  .map(([id, count]) => `${id}=${String(count)}`).join(' '))
