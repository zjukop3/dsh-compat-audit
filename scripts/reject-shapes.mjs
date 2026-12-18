#!/usr/bin/env node
/**
 * Why the plugins that still refuse the running dsh release refuse it.
 *
 * The shapes matter more than the count: an author who pins the exact rc they
 * tested against, or writes a ceiling at the current release, has already done
 * the work and will fall out again on the next one. A range written against the
 * minor line (`>=0.3.0-0 <0.4.0-0`) is the shape that survives a release train.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const CACHE = join(root, 'data', 'npm')
/**
 * The host to judge against. Defaults to whatever `dist-tags.latest` names in
 * the cached packument, so a new rc does not need this file edited; override
 * with HOST_VERSION when asking about an older release.
 */
const HOST = process.env.HOST_VERSION ?? latestHost()

function latestHost() {
  const packument = JSON.parse(readFileSync(join(root, 'data', 'dsh-packument.json'), 'utf8'))
  const latest = packument['dist-tags']?.latest
  if (typeof latest !== 'string') throw new Error('data/dsh-packument.json names no dist-tags.latest')
  return latest
}

const EXACT = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/
const shapeOf = (range) => {
  const parts = range.split('||').map(part => part.trim()).filter(Boolean)
  if (parts.every(part => EXACT.test(part))) return parts.length === 1 ? 'exact pin' : 'enumerated rcs'
  if (parts.every(part => /(?:^|\s)(?:<=?)\s*\S/.test(part) || /^\^|^~/.test(part))) return 'ceiling'
  if (parts.some(part => /(?:^|\s)<\s*\S/.test(part) || /^\^|^~/.test(part))) return 'mixed with ceiling'
  return 'no ceiling'
}

const buckets = new Map()
let refusing = 0
for (const file of readdirSync(CACHE)) {
  const doc = JSON.parse(readFileSync(`${CACHE}/${file}`, 'utf8'))
  if (doc.__missing || typeof doc.name !== 'string') continue
  const latest = doc['dist-tags']?.latest
  const manifest = latest ? doc.versions?.[latest] : undefined
  const range = manifest?.engines?.dsh
  if (typeof range !== 'string' || semver.validRange(range) === null) continue
  if (semver.satisfies(HOST, range, { includePrerelease: true })) continue
  refusing++
  const shape = shapeOf(range)
  const entry = buckets.get(shape) ?? { count: 0, samples: [] }
  entry.count++
  if (entry.samples.length < 3) entry.samples.push(`${doc.name} → ${range.length > 60 ? `${range.slice(0, 57)}…` : range}`)
  buckets.set(shape, entry)
}
console.log(`refusing ${HOST}: ${refusing}`)
for (const [shape, entry] of [...buckets].sort((left, right) => right[1].count - left[1].count)) {
  console.log(`\n${shape}: ${entry.count}`)
  for (const sample of entry.samples) console.log('   ', sample)
}
