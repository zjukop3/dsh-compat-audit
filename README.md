# dsh-compat-audit

Which DSH plugins can actually be installed on the current harness release.

## If you just got an install refused

**[→ Which version of this plugin can I install?](https://zjukop3.github.io/dsh-compat-audit/compat.html)**

Pick your dsh version, type the package name, get the release the gate accepts — or paste a whole profile's
`dependencies` at once. On `0.3.0-rc.4`, **271 of 8,354 plugins** install only if you step back to an older release than
the newest one. The example in the error above is one of them: `dsh-remote@1.6.11` is refused, **`dsh-remote@1.6.7` is not**.

Every dsh release moves that number a little: rc.3 was 264, and the seven extra are plugins whose `engines.dsh` pins the
rc they were written against rather than the 0.3 line.

Since `0.3.0`, DeepSeek Harness validates `engines.dsh` **at install time** and refuses the install outright:

```
dsh: installation rejected: Plugin dsh-remote@1.6.11 is incompatible with dsh 0.3.0-rc.3:
requirements {"engines.dsh":"... || 0.3.0-rc.1 || 0.3.0-rc.2"}
dsh: nothing was installed.
```

A package that declares no `engines.dsh` is let through. A package whose range does not cover the running
version cannot be installed at all — not warned about, refused.

This repo recomputes that verdict for every npm package that looks like a DSH plugin, on every harness release.

DSH 0.3.0 起在安装期校验 `engines.dsh`，不满足就**直接拒绝安装**；没声明的放行。这个仓库在每次 DSH 发版时重算一遍全量判定。

## A usable plugin market index — 8,355 plugins, format 1

DSH 0.3.0 ships the Plugins page **Discover** tab itself and reads the plugin market indexes a user configures, so a
catalog now ships as an index document instead of its own UI. This repo builds one from the awesome-dsh-plugin catalog:

> The upstream list publishes its own index at `https://awesome-dsh-plugin.com/index.json` — prefer that one day to
> day. This build is the same data cut differently (up to 15 releases per plugin, `downloads` / `stars` / `updated`
> sort keys, and the lockstep-peer fallback proposed in
> [awesome-dsh-plugin#23914](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23914)).

```
https://zjukop3.github.io/dsh-compat-audit/market-index.json          # up to 15 releases per plugin, 15.4 MB
https://zjukop3.github.io/dsh-compat-audit/market-index-latest.json   # newest release only, 9.3 MB
```

8,355 plugins, 62,253 releases, 23 categories. Each release carries the DSH range its manifest declares (falling back
to the lockstep `@deepseek-ai/dsh*` peer range — the same field the install gate reads), so Discover shows compatibility
before an install is attempted. Validated with the host's own `parseMarketIndex`, extracted unmodified from the DSH
app bundle. See [MARKET-INDEX.md](MARKET-INDEX.md) to enable it and to rebuild it.

Turn it on in DSH: **Plugins → Experimental plugins → Custom plugin indexes**, then add the URL above.

## Current result — `0.3.0-rc.3`, 2026-12-17

| | |
|---|---|
| packages scanned | 2,519 |
| **cannot be installed** | **191** |
| of which: enumerate individual `rc` pins | 31 |
| declare no `engines.dsh` (installable) | 1,125 |
| unreachable on npm | 4 |

Top of the rejected list by weekly downloads (`data/rejected-top.txt`):

```
 152346/wk  dsh-remote@1.6.11                [rc pins]
  84920/wk  dsh-agent-compare@4.0.0
  41687/wk  dsh-ops@0.5.8                    [rc pins]
  16733/wk  dsh-auto-archive-cleaner@1.11.3
   9366/wk  @qianhaoq/dsh-dota2ai@0.2.208
   8917/wk  @lincyaw/dsh@0.2.0-rc.198
```

## The failure mode that keeps repeating

Ranges that enumerate pre-releases —

```
"... || 0.3.0-rc.1 || 0.3.0-rc.2"
```

— fall out of the installable set the moment the next `rc` ships. `0.3.0-rc.1` (12-12) → `rc.2` (12-14) →
`rc.3` (12-16) moved that set three times in five days. A floor range does not:

```jsonc
"engines": { "dsh": ">=0.3.0-0 <0.4.0-0" }
```

If you still support the `0.2` line, keep it as a separate branch:

```jsonc
"engines": { "dsh": ">=0.2.2-rc.1 || >=0.3.0-0 <0.4.0-0" }
```

## Run it

```sh
git clone https://github.com/zjukop3/dsh-compat-audit && cd dsh-compat-audit
npm install          # one dependency: semver

node scripts/check-engines.mjs   # evaluate the published catalog index — no local files needed
node matrix.mjs                  # the same index against six harness versions
node forecast.mjs                # what stops installing when the next release line ships
node gather.mjs                  # npm search → data/packages.json
node audit.mjs                   # verdict per npm package (not per catalog entry)
node report.mjs                  # rejected packages ranked by weekly downloads
```

Everything that reads the catalog fetches the published `index.json` by default; passing a path as the first
argument reads a local copy instead (`node matrix.mjs ./index.json`). Nothing writes outside `data/`.

`check-engines.mjs` reads registry metadata and evaluates `engines.dsh` with semver; it never installs anything.
That is deliberate: a real install of `dsh-mnemon` took 362 s and then failed on a registry timeout, so
installation is not usable as a survey method. Registry + semver reproduces the runtime's decision exactly —
verified against three hand-measured cases (`dsh-remote` refused, this repo's own `dsh-plugin-healthcheck`
refused, `dsh-pet` with no `engines.dsh` accepted) and, for the full matrix, against the runtime's own
`evaluatePluginCompatibility`.

The registry is rate-limited: 16 concurrent requests get `429` and look like "unpublished". The scanner runs 4
workers with backoff and caches metadata for 6 h (`data/registry-cache.json`, git-ignored). `NO_CACHE=1` skips
the cache, which matters right after publishing a fix — otherwise the old manifest keeps being reported.

## Files

| path | what |
|---|---|
| `data/audit-0.3.0-rc.3-2026-12-17.json` | full verdict per package for that target |
| `data/rejected-ranked.json` | rejected packages, ordered by weekly downloads |
| `data/rejected-top.txt` | the same, plain text |
| `data/issues/*.md` | ready-to-send reports, one per package, with the real CLI output captured on a clean profile |

## Scope

Covers packages discoverable through npm search for DSH keywords — 2,519 at the time of writing, including
every package on the weekly-download leaderboard. Packages that exist only as a git repository are not
included, because there is no `engines.dsh` to read before installing.

## What this repo is not

It does not open issues on plugin repositories. That channel is already occupied and better served: the
`dsh-plugin-hub` marketplace files an issue automatically when a user's install fails, with the real
environment attached (harness version, hub version, node/pnpm, the exact command). Seen on `T-Auto/dsh-ops`
as four identical `plugin does not support the DSH version in use` reports. Duplicating them from a scan would
be noise, and a scan cannot beat a report that carries the user's own failure.

What a scan can do that a failure-triggered report cannot: see the packages **nobody has tried to install yet** —
the ones that are quietly dead. That is what this repo produces, and the consumer for it is the catalog
(entry-level compatibility data), not the plugin author.

## Against the catalog's own index (the number that matters)

`check-engines.mjs` reads the **published** `dsh-plugin-catalog` index — the same document a reader of the
site receives — and evaluates every declared range:

```
$ node scripts/check-engines.mjs
837 of 3956 entries that declare engines.dsh refuse DSH 0.3.0-rc.3 (21.2%);
4444 declare none and are let through; 0 declare a range semver cannot read.

66 pin individual pre-releases, so they drop out again on every rc release:
  @ash-qw/dsh-theme-prts@5.1.0  0.3.0-rc.1 || 0.3.0-rc.2
  @lostgost/dsh-timezone-set@0.5.3  0.3.0-rc.1 || 0.3.0-rc.2
```

Full list: `data/catalog-compat-0.3.0-rc.3.json` (837 rows with range, version and category).

Those two files are what the catalog needs but does not have: `probe-npm.mjs` already records
`engines.dsh` and `market-index.mjs` copies it into `index.json`, but no step evaluates it. Proposed there
as [awesome-dsh-plugin#23851](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23851).

## The fix, verified by control

Changing one line in `package.json` is enough, and it does not depend on the registry — the runtime reads the
package's own manifest at install time. Same package, two ranges, installed from a local tarball into a fresh
`0.3.0-rc.3` profile:

| `engines.dsh` | result |
|---|---|
| `>=0.2.2-rc.1 <0.3.0-0` | `exit 1` — `installation rejected: ... is incompatible with dsh 0.3.0-rc.3` |
| `>=0.2.2-rc.1 \|\| >=0.3.0-0 <0.4.0-0` | `exit 0` — installed |

`dsh-plugin-healthcheck@0.3.4` now carries the second range; it is refused on `0.3.0-rc.3` at `0.3.3` and
installs at `0.3.4`. That is the whole remedy offered to the 837 entries above.

## The same data, every harness version

`node matrix.mjs` — same published index, evaluated against each release line:

| target | refused | of entries that declare a range | share |
|---|---|---|---|
| `0.2.2-rc.5` | 481 | 3,956 | 12.2% |
| `0.2.3-alpha.4` | 512 | 3,956 | 12.9% |
| `0.3.0-alpha.1` | 1,298 | 3,956 | 32.8% |
| `0.3.0-rc.1` | 913 | 3,956 | 23.1% |
| `0.3.0-rc.2` | 794 | 3,956 | 20.1% |
| `0.3.0-rc.3` | 837 | 3,956 | 21.2% |

Two things this shows that a single number cannot:

1. **The problem is not new to 0.3.0.** Even on the line people have been running (`0.2.2-rc.5`), 481 entries
   declare a range that excludes it. Any harness release loses entries; 0.3.0 just made the loss visible by
   refusing instead of warning.
2. **The ecosystem is closing the gap slowly** — 32.8% at `alpha.1` down to 20.1% at `rc.2` — and then `rc.3`
   went back up.

## Who the next release breaks, and why

`node delta-versions.mjs` — attributing new losses to the range style:

```
0.3.0-rc.1 → 0.3.0-rc.2:  refused 913 → 794  | new losses 15 (6 are rc pins) | recovered 134
0.3.0-rc.2 → 0.3.0-rc.3:  refused 794 → 837  | new losses 43 (27 are rc pins) | recovered 0
```

27 of the 43 entries that stopped being installable between `rc.2` and `rc.3` did so **only because they
enumerate pre-releases**. Nobody touched those packages; a new `rc` shipped and the enumeration no longer
matched. That is `data/version-delta.json`.

## Own debt, cleared

`zjukop3` was the single largest contributor to the refused list — 37 of 837 entries, all from this kit's
packages carrying `>=0.2.2-rc.1 <0.3.0-0`. Fixed at the source: 31 packages re-published with

```jsonc
"engines": { "dsh": ">=0.2.2-rc.1 || >=0.3.0-0 <0.4.0-0" }
```

Re-audited against the registry with `NO_CACHE=1` (the 6 h cache would otherwise keep reporting the old
manifests — it did, for 12 packages, before the bypass existed):

```
{"target":"0.3.0-rc.3","total":32,"rejected":0,"rcEnumerated":0,"noEngines":0,"unreachable":0}
```

32 / 32 installable. Worth stating plainly because it is the one part of the audit that was self-inflicted:
a report that asks 837 entries to fix their range while its author's own 37 sit in the same list is not
credible.

## How fresh is the index? (3,956 declared ranges, compared to the registry)

`node freshness.mjs` — catalog snapshot vs live npm, same day:

| state | count | |
|---|---|---|
| identical range | 3,824 | 96.7% |
| range changed since the snapshot | 129 | 3.3% |
| package removed from npm | 3 | still listed |

Of the 129 changed ranges, evaluated against `0.3.0-rc.3`:

| | count |
|---|---|
| was refused, now installs (author fixed it) | **72** |
| was installable, now refused (regression) | **0** |
| still refused, range edited for other reasons | 4 |
| still installable, range edited for other reasons | 53 |

Two corrections to the picture above, in the interest of not overstating it:

1. **The catalog probe is timely** — 96.7% of recorded ranges match the registry. A "stale data" complaint about
   the index would be wrong.
2. **The ecosystem heals fast and does not regress** — 72 entries were fixed by their authors within the snapshot
   window, and none broke. So 837 is a snapshot, not a floor: it moves down on its own. What the catalog lacks is
   not freshness of the raw field but a **standing evaluation** of it — the number a reader needs is "installable
   on the version I run", not "what range the author wrote at publish time".

That is also why this belongs in a pipeline rather than in a one-off report: the answer changes whenever an author
publishes or a harness `rc` ships, and both happen several times a week.

## Why the engines verdict is not the whole answer

A package can be installable and still not work. Found on my own package, the hard way:

```
$ dsh plugin --profile probe add dsh-plugin-healthcheck@0.3.4     # installs, exit 0
$ dsh --profile probe --no-open --port 5993
dsh: warning: 1 entry did not activate
plugin-healthcheck (dsh-plugin-healthcheck): TypeError: tool "plugin_healthcheck" must declare
  output { schema, render, presentationMeta? }
```

`0.3.0` also changed the tool contract: `ctx.tools.register()` now requires
`output: { schema, render, presentationMeta? }`, and a definition without it throws — the plugin installs, the
page serves, and the tool silently never exists. The only trace is one line in the startup log.

Fixed in `0.3.5` (verified: same profile, no warning, `http=401`). Two things follow for this repo's scope:

1. **`engines.dsh` only answers "can it be installed".** A compatibility column built on it will say "fine" about
   a plugin whose tools fail to register. Any catalog-level compatibility claim has to say which question it
   answers.
2. **The refusal is the honest half.** For 837 entries the runtime refuses up front; for an entry that passes, the
   failure surfaces later and quietly. That asymmetry is worth knowing before treating "installable" as "works".

## Where else this data is the missing half

`dsh-plugin-hub` (609★) already files an issue on a plugin repository **after** a user's install fails — that
channel exists and works. What it cannot do is tell a user **before** they try. Two places the same evaluation
would be the difference between "failed silently" and "flagged":

1. **Install-time pre-check.** Given the running harness version and an entry's `engines.dsh`, the verdict is one
   semver call. `check-engines.mjs` is that call over the whole published index.
2. **Version-source bugs masquerading as compatibility bugs.** [dsh-plugin-hub#1164](https://github.com/dshplugin/dsh-plugin-hub/issues/1164)
   is a plugin that cannot be found at all: its release tag is `v20261215-020238` (not semver) while its
   `package.json` says `20261215.20238.0` (valid semver) and its `engines.dsh` is `>=0.2.2-rc.1` — installable on
   `0.3.0-rc.3`. Reading the manifest before the tag fixes it; no non-semver handling needed. Measured, not
   inferred: npm's own rules make this class impossible on the registry (2,535 packages scanned, every
   `dist-tags.latest` a valid semver), so it only ever comes from a release tag or a hand-maintained list.

## What happens when 0.3.0 ships without `-rc`

The range that looks safest today is the one that breaks tomorrow. Same published index, two targets:

| target | refused | of 3,956 declared ranges |
|---|---|---|
| `0.3.0-rc.3` (current) | 837 | 21.2% |
| `0.3.0` (first stable) | **1,459** | **36.9%** |

**622 entries that install today will stop installing the moment `0.3.0` loses its `-rc`.** The reason is a trap
that reads like caution:

```jsonc
"engines": { "dsh": ">=0.2.1-rc.2 <0.3.0" }     // 1,157 entries use an upper bound like this
```

`<0.3.0` accepts every `0.3.0-rc.*`, because a pre-release sorts below its release — so `0.3.0-rc.1`, `rc.2` and
`rc.3` all keep those packages installable, and nothing appears wrong. `0.3.0` itself is not `< 0.3.0`, so the whole
group falls out at once on the first stable release. Measured on the real runtime, not inferred:

| `engines.dsh` | on `0.3.0-rc.3` | on `0.3.0` |
|---|---|---|
| `0.3.0-rc.1 \|\| 0.3.0-rc.2` (`dsh-remote`) | refused | refused |
| `>=0.2.2-rc.5 <0.3.0 \|\| 0.3.0-rc.1 \|\| 0.3.0-rc.2` (`@beacon-ai-labs/dsh-explore`) | **installs** | refused |
| `>=0.2.2-rc.1 \|\| >=0.3.0-0 <0.4.0-0` (this repo's packages) | installs | installs |

The last row is the only shape that survives both, and it is what the 622 need before the stable tag lands.

## Where third-party pre-checks disagree with the runtime

`dsh-plugin-hub` ships a `[dsh-too-old]` marker that is meant to stop compatibility failures being filed as
"uncategorised". It compares only the **floor** of a declared range — `/(\d+)\.(\d+)\.(\d+)/`, first match, then
`current >= floor` — so it cannot see an upper bound or an exact pin. Reproducing that algorithm against real
runtime verdicts:

| `engines.dsh` | host | hub says | runtime |
|---|---|---|---|
| `>=0.2.2-rc.5 <0.3.0` | `0.3.0-rc.3` | allows | installs |
| `>=0.2.2-rc.5 <0.3.0` | `0.3.0` | allows | **refused** |
| `0.3.0-rc.1` | `0.3.0-rc.3` | allows | **refused** |
| `^0.2.1-rc.1` | `0.3.0-rc.3` | allows | **refused** |
| `>=0.2.1-rc.2 <0.3.0` | `0.3.0` | allows | **refused** |

Four of five land on the wrong side, and the third row is happening today (`@lincyaw/dsh` declares
`0.3.0-rc.1`, so it is refused on `0.3.0-rc.3` while the pre-check calls the version sufficient). Reported as
[dsh-plugin-hub#1166](https://github.com/dshplugin/dsh-plugin-hub/issues/1166) with a zero-dependency patch
sketch — that project's `dependencies` is `{}`, so "just use semver" is not an acceptable answer there.

The distinction that matters for the user: **too old → upgrade DSH; too new → upgrading does not help, wait for
the plugin.** One marker cannot carry both.

## The 622, named

`node forecast.mjs && node rank-forecast.mjs` — the entries that install today and stop installing when `0.3.0`
loses its `-rc`, ordered by weekly downloads (`data/forecast-ranked.json`):

| weekly | package | `engines.dsh` |
|---|---|---|
| 7,812 | `dsh-xdpool` | `>=0.1.5-rc.1 <0.3.0` |
| 7,457 | `dsh-sub2api` | `>=0.2.1-rc.2 <0.3.0` |
| 6,780 | `dsh-builtin-browser` | `>=0.2.2-rc.3 <0.3.0` |
| 5,535 | `dsh-apis` | `>=0.2.2-rc.1 <0.3.0` |
| 4,006 | `dsh-guizang-design` | `>=0.2.1-rc.2 <0.3.0` |
| 3,615 | `dsh-mole` | `>=0.2.0 <0.3.0` |

**621 of the 622 use an upper bound (`<0.3.0`); exactly one uses something else** (`dsh-qq-email`, which also
enumerates `0.2.0-rc.2 || 0.2.1-rc.2`). So this is not a diffuse problem with many causes — it is one line of YAML,
copied 621 times, that reads as caution and behaves as a delayed timer.

Their combined weekly downloads: **243,412**. That is the reach that switches from "installs" to "refused at
install time" on the day the stable tag lands, without a single author touching a package.

## Dosage table: which range survives which future release

Correction to the advice given earlier in this file. Running the runtime's **own** evaluator
(`evaluatePluginCompatibility` exported by `@deepseek-ai/dsh-app-boot`, verified to agree with three hand-measured
install attempts) across six host versions and six range shapes:

| `engines.dsh` | rc.1 | rc.3 | 0.3.0 | 0.3.1 | 0.4.0-rc.1 | 0.4.0 |
|---|---|---|---|---|---|---|
| `0.3.0-rc.1 \|\| 0.3.0-rc.2` (enumerate) | ok | **refused** | refused | refused | refused | refused |
| `>=0.2.2-rc.5 <0.3.0` | ok | ok | **refused** | refused | refused | refused |
| `>=0.2.2-rc.1 <0.3.0-0` | **refused** | refused | refused | refused | refused | refused |
| `>=0.3.0-0 <0.4.0-0` | ok | ok | ok | ok | **refused** | refused |
| `>=0.2.2-rc.1 \|\| >=0.3.0-0 <0.4.0-0` | ok | ok | ok | ok | ok | **refused** |
| `^0.2.2-rc.1` | refused | refused | refused | refused | refused | refused |

Three things this settles, two of which contradict advice given earlier in this file:

1. **An upper bound written `<0.3.0-0` is refused immediately, at `0.3.0-rc.1`.** Pre-releases sort in order
   (`rc.1 > -0`), so `0.3.0-rc.1` is not `< 0.3.0-0`. The `-0` suffix makes an upper bound *stricter*, never safer —
   the opposite of what it looks like.
2. **`>=0.3.0-0 <0.4.0-0` survives all of `0.3.x` but dies at the first `0.4.0-rc.1`**, for the same reason. It is
   a four-month fix, not a permanent one.
3. **The only shape in this set that survives a whole `rc` series of the *next* major is the one that keeps an
   unbounded older branch:** `>=0.2.2-rc.1 || >=0.3.0-0 <0.4.0-0`. The first branch has no upper bound, so
   `0.4.0-rc.1` still satisfies it, and the package keeps installing through the `0.4` pre-release series while
   still refusing `0.4.0` itself — which is the point at which an author should look again.

So the advice to the 837 is a ranking, not one line:

| | range | survives |
|---|---|---|
| best available | `>=0.2.2-rc.1 \|\| >=0.3.0-0 <0.4.0-0` | the `0.4` rc series, stops at `0.4.0` |
| acceptable | `>=0.3.0-0 <0.4.0-0` | all of `0.3.x`, stops at `0.4.0-rc.1` |
| avoid | `… <0.3.0` | nothing — drops at `0.3.0` |
| avoid | `… <0.3.0-0` | nothing — drops at `0.3.0-rc.1` |
| avoid | `0.3.0-rc.1 \|\| 0.3.0-rc.2` | nothing — drops at the next `rc` |

## Where this has been raised

| where | what | state |
|---|---|---|
| [deepseek-ai/deepseek-harness#15901](https://github.com/deepseek-ai/deepseek-harness/discussions/15901) (Ideas) | the 837 → 1,459 numbers, the `<0.3.0` cliff, and a request that `engines.dsh` pre-release semantics be documented for plugin authors | open |
| [awesome-dsh-plugin#23851](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23851) | `scripts/check-engines.mjs` + tests, so the catalog can evaluate the field it already records | CI green, awaiting review |
| [dshplugin/dsh-plugin-hub#1166](https://github.com/dshplugin/dsh-plugin-hub/issues/1166) | `dsh-compat.ts` compares only the floor: 4 of 5 real ranges judged "sufficient" while the runtime refuses them | open |
| [dshplugin/dsh-plugin-hub#1164](https://github.com/dshplugin/dsh-plugin-hub/issues/1164) | a plugin reported as unfindable: not a version-parsing bug, it was simply not in the catalog (entry PR #23879) | corrected |

The official repository does not accept external pull requests, but `CONTRIBUTING.md` names GitHub Discussions as the
channel the team reads when allocating attention — so that is where the request for documentation went, phrased as a
request for a paragraph, not for a code change.

## Delivery log

Every outward action, so the record is not a matter of recollection:

| where | what | CI | state |
|---|---|---|---|
| [cat#23851](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23851) | `check-engines.mjs` + tests | green, green | awaiting review |
| [cat#23879](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23879) | entry: `oneclickvirt/oneclickvirt` | green, green | awaiting merge |
| [cat#23895](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23895) | entry: `TongxinSteed/dsh-session-keeper` | queued | — |
| [cat#23896](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23896) | entry: `lllle1yh/dsh-aquarium` | queued | — |
| [cat#23880](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23880) | entry: `wunaihahage/dsh-fulltext-search` | `Submission gate` **red**, by design | clears itself in ~4h |
| [hub#1168](https://github.com/dshplugin/dsh-plugin-hub/pull/1168) | ceiling/exact-pin fix in `dsh-compat.ts` | not triggered | awaiting review |

The one red is informative rather than a mistake — the gate says exactly why:

```
repository is 0.8 days old (needs 1) — nothing to do: this check re-runs by itself
and should clear in about 4h. No need to resubmit, push, or close and reopen
```

So the age floor is enforced literally, and a submission that misses it does not need a new PR. Worth knowing before writing the same warning into the description next time: state it, but do not act on it.

## Which repository actually merges

Checked before deciding where to spend effort:

| repository | last merge of an outside PR |
|---|---|
| `awesome-dsh-plugin` | 2026-12-16, eight in the same minute — it processes entries in batches |
| `dsh-plugin-hub` | 2026-11-23 — no outside merge in 24 days |

That changes the expected value of the two paths: the catalog PRs are in a queue that moves daily; the hub PR is a fix waiting on a maintainer who has not merged anything external for three weeks. Both are worth leaving open, but only one is worth waiting on.

## Clean-room check (a clone, not this machine)

A repository that says "run this" and then fails on a fresh clone is worse than a report with no tool. Tested from
scratch — `git clone`, `npm install` (one package, 0.4 s), then:

```
node scripts/check-engines.mjs   837 of 3956 entries … refuse DSH 0.3.0-rc.3 (21.2%)
node matrix.mjs                  six targets, 481 → 1298 → 794 → 837
node audit.mjs                   2519 packages, 177 rejected, 1 unreachable
node report.mjs                  ranked by weekly: dsh-remote 152346, dsh-agent-compare 84920, …
```

Two defects that only showed up this way, both fixed in `7a7766e`:

1. `audit.mjs` resolved semver through `../dsh-vertical-kit/node_modules/semver` — a path that exists on one
   machine and nowhere else. Now a declared dependency.
2. `matrix.mjs` / `forecast.mjs` / `freshness.mjs` / `delta-versions.mjs` required `/tmp/cat-index.json`. They now
   fetch the published index by default and take a path only when one is passed.

And one number worth keeping: **the per-package scan dropped from 191 to 177 in six hours.** Fourteen packages were
fixed by their authors between two runs of the same command. That is the strongest evidence that this belongs in a
schedule rather than in a report — a static document about "which plugins are broken" is obsolete within a day.

## Two denominators, and why they were being mixed

This file quotes 837 and 177 in different places. They are not the same measurement, and putting them side by side
without saying so was misleading:

| | universe | how it is built |
|---|---|---|
| `scripts/check-engines.mjs`, `matrix.mjs`, `forecast.mjs`, `report-catalog.mjs` | **8,400 entries** in the published catalog | reads `dsh-plugin-catalog/index.json` |
| `gather.mjs` → `audit.mjs` → `report.mjs` | 2,519 npm packages | npm search, 250 per query, four keyword passes |

They overlap in **1,603** names. The catalog has 6,797 entries the npm search never returns; the npm scan has 916
packages the catalog does not list. So the npm path covers about 19% of the catalog — fine for tracking a trend,
wrong for answering "whose plugin has the most users and cannot install". `report-catalog.mjs` exists for the second
question, and its denominator is the catalog's.

Measured with the full denominator, `0.3.0-rc.3`:

```
837 refused of 3,956 declared      (21.2%)
717 of them resolve a weekly download count
combined weekly downloads: 573,846
  dsh-remote 152,346 · dsh-agent-compare 84,920 · dsh-ops 41,687
  dsh-auto-archive-cleaner 16,733 · dsh-world 7,697
```

That is the number to quote rather than the entry count: not "837 entries are incompatible" but "packages with
573,846 weekly downloads are refused at install time today". (A large share of those downloads is automated —
`dsh-remote` at 152k/week is not 152k people — so treat it as the size of the install surface, not an audience.)

## If anyone were to warn authors, the list is shorter than it looks

`node forecast-authors.mjs` — the 622 entries that stop installing when `0.3.0` ships, grouped by repository owner:

| | |
|---|---|
| entries that will break | 622 |
| distinct owners | **425** |
| owners holding more than one of them | 62 |
| entries covered by those 62 | **259 (42%)** |

The single largest owner holds **74 of the 622** — 12% of the whole problem — and every one of those 74 uses the
same range:

```jsonc
">=0.2.1-0 <0.3.0 || >=0.2.3-0 <0.3.0-0"     // one shape, 74 packages, one fix
```

That owner has 161 catalog entries across 161 separate repositories, which is a generated set rather than 161
judgement calls. So the operational arithmetic is: warning 622 packages one at a time is 622 messages to people who
will mostly ignore them; warning the 62 multi-package owners covers 42% of the breakage, and the top one alone
covers 12%.

Not something this repository does — `dsh-plugin-hub` already files a report when an install fails, and unsolicited
mail to 425 people is worse than silence. But if the catalog ever wants to add a "will stop working on the stable
tag" note, this is the shape of the work, and `data/forecast-authors.json` is the list.

## A correction that moved every number on this page

Earlier versions of this file evaluated `engines.dsh` only. That is half of the rule. The runtime's
`unmetRequirements` is two-staged:

```js
if (Object.hasOwn(engines, 'dsh')) return satisfies(runtimeVersion, engines.dsh) ? {} : { 'engines.dsh': … }
// only when engines.dsh is absent:
for (const [name, range] of Object.entries(peerDependencies))
  if (name === '@deepseek-ai/dsh' || name.startsWith('@deepseek-ai/dsh-'))
    if (!satisfies(runtimeVersion, range)) unmet[name] = range
```

So a plugin with **no `engines.dsh`** but an `@deepseek-ai/dsh-*` peer whose range excludes the running version is
refused just as hard. Every "declares no range, installs fine" in this file was measuring the wrong thing. The
`dshmarket@1.69.0` case in `dsh-market#1400` is exactly this: no `engines.dsh`, blocked by
`peerDependencies["@deepseek-ai/dsh-settings"]: 0.2.x`.

Re-running the same 2,539 packages with the real two-stage rule (`node evaluate-real.mjs`):

| stage | refused |
|---|---|
| `engines.dsh` unmet | 180 |
| **`peerDependencies` unmet** — previously uncounted | **142** |
| total | **322** |

79% higher than what the script reported. Consequences, all of them mine to fix:

1. `check-engines.mjs` must add the peer branch, and must report *which* peer failed — the author's fix is in
   `peerDependencies`, not `engines`.
2. `noRange` in the output was misleading: "declares nothing" and "declares no engines but a peer blocks it" are
   different states, and the old label merged them.
3. **The catalog's published `index.json` carries only `engines`** — no peerDependencies — so no reader of the index
   can compute the real verdict. Either `probe-npm.mjs` records the `@deepseek-ai/dsh-*` peers too, or the
   generator writes a pre-evaluated verdict instead of passing the range through.

Numbers on this page that are now known to be floors rather than totals: 837, 1,459, 622, 573,846. They remain
correct **for the engines-only denominator**, and are labelled as such below. The correction is raised on the PR:
[awesome-dsh-plugin#23851](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23851).

### The peer branch, confirmed on the runtime

The two-stage rule stopped being an inference. An install attempt on a package with **no `engines.dsh`** and one
`@deepseek-ai/dsh-llm` peer:

```
$ dsh plugin --profile peer-probe add @5115qwq/dsh-lantern
dsh: installation rejected: Plugin @5115qwq/dsh-lantern@1.1.3 is incompatible with dsh 0.3.0-rc.3:
requirements {"@deepseek-ai/dsh-llm":">=0.1.5-rc.2 <0.2.0-0 || >=0.2.0-rc.1 <0.3.0-0"}
dsh: nothing was installed.
```

The key is what `requirements` names: the **peer**, not `engines.dsh`. Same shape as `dshmarket@1.69.0` in
`dsh-market#1400`.

So the 322 is not a paper number: 180 refused through `engines.dsh`, 142 through a peer, and the count is a floor
wherever the input lacks peer data. Schema-level consequence, raised on `dsh-market#1408`: an index that records
only `minDshVersion` or only `enginesDsh` cannot express 142 of the refusals, and an index that records neither
peerDependencies nor a pre-evaluated verdict leaves its readers estimating (12.6% of the no-engines group on the
npm side → roughly 560 of the catalog's 4,444).
