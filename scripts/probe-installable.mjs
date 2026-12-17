#!/usr/bin/env node
/**
 * How many plugins in the built index can install their default (newest)
 * version on a given DSH release, judged the way the host judges it.
 *
 * Usage: node scripts/probe-installable.mjs [dshVersion ...]
 */
import semver from 'semver'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseMarketIndex, marketInstallTarget } from '../vendor/parse-market-index.mjs'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const indexUrl = process.env.INDEX_URL ?? 'https://zjukop3.github.io/dsh-compat-audit/market-index.json'
const file = process.env.INDEX_FILE ?? join(root, 'docs', 'market-index.json')
const idx = parseMarketIndex(JSON.parse(readFileSync(file, 'utf8')), indexUrl)
const hosts = process.argv.slice(2)
const targets = hosts.length > 0 ? hosts : ['0.3.0-rc.2', '0.3.0-rc.3', '0.3.0']
for (const host of targets) {
  let ok = 0, bad = 0, any = 0
  const blocked = []
  for (const p of idx.plugins) {
    const v = p.versions[0]
    const r = v.engines.dsh
    if (r === undefined) { any++; ok++; continue }
    if (semver.satisfies(host, r, { includePrerelease: true })) ok++
    else { bad++; blocked.push([p.name, r, v.version]) }
  }
  console.log(`${host}: installable ${ok}/${idx.plugins.length}  rejected ${bad}  undeclared(any) ${any}`)
  if (host === targets[targets.length - 1]) {
    console.log('  sample rejections:')
    for (const b of blocked.slice(0, 8)) console.log('   ', b.join('   '))
  }
}
const sample = idx.plugins.find(p => p.name === 'dsh-plugin-healthcheck')
if (sample !== undefined) {
  console.log('install target sample:', JSON.stringify(marketInstallTarget(sample.name, sample.versions[0])))
}
