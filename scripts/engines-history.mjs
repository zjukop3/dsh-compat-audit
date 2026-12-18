#!/usr/bin/env node
/**
 * When the ecosystem actually moved to dsh 0.3.0.
 *
 * The catalog index carries one release per plugin, so it can say what a
 * plugin supports *now* — never when it started, or how long it took. The
 * full packuments cached by scripts/npm-cache.mjs carry every release's
 * `engines.dsh` and its publish time, which is the only way to answer:
 *
 *   - how many plugins widened their range to cover 0.3.0, and on which day
 *   - how many still do not, three weeks after 0.3.0-alpha.1
 *   - who reacted first, and how long the median author took
 *
 * Usage: node scripts/engines-history.mjs [--json path] [--since 2026-12-11]
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import semver from 'semver'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const CACHE = join(root, 'data', 'npm')
const args = process.argv.slice(2)
const argOf = (flag, fallback) => {
  const at = args.indexOf(flag)
  return at === -1 ? fallback : args[at + 1]
}
const OUT = argOf('--json', join(root, 'docs', 'engines-history.json'))
/** First release that opened the 0.3.0 line. */
const SINCE = argOf('--since', '2026-12-11')
/**
 * The release a plugin's history is judged against — the `0.3.0` line stays
 * the subject, but which rc counts as "covers it" follows `dist-tags.latest`
 * so the numbers move with the ecosystem instead of being pinned here.
 */
const HOST = argOf('--host', (() => {
  const packument = JSON.parse(readFileSync(join(root, 'data', 'dsh-packument.json'), 'utf8'))
  return packument['dist-tags']?.latest ?? '0.3.0-rc.3'
})())

const PIVOT = SINCE
const covers03 = range => {
  if (typeof range !== 'string' || semver.validRange(range) === null) return undefined
  return semver.satisfies(HOST, range, { includePrerelease: true })
}

const rows = []
for (const file of readdirSync(CACHE)) {
  const doc = JSON.parse(readFileSync(`${CACHE}/${file}`, 'utf8'))
  if (doc.__missing || typeof doc.name !== 'string') continue
  const times = doc.time ?? {}
  const releases = []
  for (const [version, manifest] of Object.entries(doc.versions ?? {})) {
    if (semver.valid(version) === null || version.includes('+')) continue
    const at = Date.parse(times[version] ?? '')
    if (!Number.isFinite(at) || at <= 0) continue
    const range = typeof manifest?.engines?.dsh === 'string' ? manifest.engines.dsh : null
    releases.push({ version, at: Math.floor(at / 1000), range })
  }
  if (releases.length === 0) continue
  releases.sort((left, right) => left.at - right.at)

  // The first release whose range covers 0.3.0-rc.3, and the range before it.
  let firstCovering = null
  let priorRange = null
  for (const release of releases) {
    if (covers03(release.range) === true) { firstCovering = release; break }
    if (release.range !== null) priorRange = release.range
  }
  const latest = releases[releases.length - 1]
  rows.push({
    name: doc.name,
    releases: releases.length,
    latestVersion: latest.version,
    latestRange: latest.range,
    latestAt: latest.at,
    latestCovers: covers03(latest.range),
    widenedAt: firstCovering === null ? null : firstCovering.at,
    widenedVersion: firstCovering === null ? null : firstCovering.version,
    priorRange,
  })
}

const day = seconds => new Date(seconds * 1000).toISOString().slice(0, 10)
const pivotSeconds = Math.floor(Date.parse(`${PIVOT}T00:00:00Z`) / 1000)

const widenedAfterPivot = rows.filter(row => row.widenedAt !== null && row.widenedAt >= pivotSeconds)
const stillOpen = rows.filter(row => row.latestCovers === false)
const neverDeclared = rows.filter(row => row.latestCovers === undefined)
const coversNow = rows.filter(row => row.latestCovers === true)

// How fast: days from the pivot to the release that first covered 0.3.0.
const lags = widenedAfterPivot.map(row => Math.floor((row.widenedAt - pivotSeconds) / 86400)).sort((a, b) => a - b)
const median = lags.length === 0 ? null : lags[Math.floor(lags.length / 2)]

const byDay = {}
for (const row of widenedAfterPivot) {
  const key = day(row.widenedAt)
  byDay[key] = (byDay[key] ?? 0) + 1
}

const payload = {
  generatedAt: new Date().toISOString(),
  pivot: PIVOT,
  pivotNote: 'dsh 0.3.0-alpha.1 publishes on this day; 0.3.0-rc.1 follows on 2026-12-12.',
  host: HOST,
  totals: {
    plugins: rows.length,
    releases: rows.reduce((sum, row) => sum + row.releases, 0),
    covers03Now: coversNow.length,
    rejects03Now: stillOpen.length,
    declaresNothing: neverDeclared.length,
  },
  widenedAfterPivot: {
    plugins: widenedAfterPivot.length,
    byDay,
    medianDaysToWiden: median,
    within24h: lags.filter(days => days <= 0).length,
    within72h: lags.filter(days => days <= 2).length,
  },
  // Still rejecting 0.3.0, most recently published first: these are the ones
  // whose author shipped a release after the pivot and left the ceiling on.
  stillRejecting: stillOpen
    .slice()
    .sort((left, right) => right.latestAt - left.latestAt)
    .slice(0, 50)
    .map(row => ({
      name: row.name,
      latestVersion: row.latestVersion,
      publishedAt: row.latestAt,
      range: row.latestRange,
    })),
  timeline: rows
    .filter(row => row.widenedAt !== null)
    .sort((left, right) => left.widenedAt - right.widenedAt)
    .map(row => ({
      name: row.name,
      widenedAt: row.widenedAt,
      widenedVersion: row.widenedVersion,
      from: row.priorRange,
      afterPivot: row.widenedAt >= pivotSeconds,
    })),
}

writeFileSync(OUT, `${JSON.stringify(payload)}\n`)
console.log(JSON.stringify({
  out: OUT,
  plugins: payload.totals.plugins,
  releases: payload.totals.releases,
  covers03Now: payload.totals.covers03Now,
  rejects03Now: payload.totals.rejects03Now,
  declaresNothing: payload.totals.declaresNothing,
  widenedAfterPivot: payload.widenedAfterPivot.plugins,
  medianDaysToWiden: payload.widenedAfterPivot.medianDaysToWiden,
  within24h: payload.widenedAfterPivot.within24h,
  within72h: payload.widenedAfterPivot.within72h,
  byDay: payload.widenedAfterPivot.byDay,
}, null, 2))
