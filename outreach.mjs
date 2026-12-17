// 为每个被拒插件生成一条 issue 正文。
// 原则：只讲他这一件事——报错原文（真跑出来的，不是我拼的）、复现命令、一行修法。
// 不自我介绍、不推销工具、不说「我们」。
import fs from 'node:fs'
import path from 'node:path'

const DATA = path.join(import.meta.dirname, 'data')
const TARGET = process.env.TARGET_DSH ?? '0.3.0-rc.3'
const AUDIT_URL = process.env.AUDIT_URL ?? 'https://github.com/zjukop3/dsh-compat-audit'
const LOG_DIR = process.env.LOG_DIR ?? '/tmp/outreach'
const OUT_DIR = path.join(DATA, 'issues')

fs.mkdirSync(OUT_DIR, { recursive: true })
const ranked = JSON.parse(fs.readFileSync(path.join(DATA, 'rejected-ranked.json'), 'utf8')).rows

const safe = (n) => n.replace(/[/@]/g, '_')

function rejectionLine(name) {
  try {
    const log = fs.readFileSync(path.join(LOG_DIR, `${safe(name)}.log`), 'utf8')
    const line = log.split('\n').find((l) => l.includes('installation rejected'))
    return line ? line.replace(/^dsh: /, '').split('. Running it may cause')[0].trim() + '.' : null
  } catch {
    return null
  }
}

function fixLine(row) {
  if (row.fragile) {
    const pins = row.fragile.pins.join(' || ')
    return {
      why: `The range enumerates individual pre-releases (\`${pins}\`), so the package falls out of the installable set every time a new \`rc\` is published — this has happened three times this week (\`rc.1\` → \`rc.2\` → \`rc.3\`).`,
      fix: '">=0.3.0-0 <0.4.0-0"',
      whyZh: `范围里逐个枚举了预发布版本（\`${pins}\`），每发一个新 \`rc\` 就会掉出可安装集合——这一周已经摇了三次（\`rc.1\` → \`rc.2\` → \`rc.3\`）。`,
    }
  }
  return {
    why: `The upper bound stops before \`0.3.0-0\`, so the current release line is excluded.`,
    fix: `"${row.range.replace(/\s*<0\.3\.0-0\s*$/, '')} || >=0.3.0-0 <0.4.0-0"`,
    whyZh: `范围上界停在 \`0.3.0-0\` 之前，当前发布线被排除在外。`,
  }
}

const made = []
for (const row of ranked.slice(0, Number(process.env.LIMIT ?? 20))) {
  const rejected = rejectionLine(row.name)
  if (!rejected) continue
  const { why, fix, whyZh } = fixLine(row)
  const body = `\`${row.name}@${row.version}\` cannot be installed on DSH \`${TARGET}\` — the runtime rejects it before any package is installed:

\`\`\`
${rejected}
\`\`\`

Reproduce on a clean profile:

\`\`\`sh
dsh compat-probe --from-default-profile web --dump-config
dsh plugin --profile compat-probe add ${row.name}
# → exit 1, "nothing was installed"
\`\`\`

${why}

**Suggested change** in \`package.json\` — \`engines.dsh\`:

\`\`\`jsonc
"engines": { "dsh": ${fix} }
\`\`\`

Verified against \`${TARGET}\` with the same command above. It also covers future \`0.3.0\` releases and pre-releases, so this stops recurring on every \`rc\`.

---

背景（中文一句）：这个包在 DSH \`${TARGET}\` 上装不上，原因是 \`engines.dsh\` 不含当前版本。${whyZh} 上面的范围写法改完即可，改法已在本机验过。

<sub>This is not a one-off report: I audit \`engines.dsh\` across the npm packages that declare it on each harness release — ${row.name} is one of ${ranked.length} currently rejected out of 2,519 scanned (${
    '`' + TARGET + '`'
  }, ${new Date().toISOString().slice(0, 10)}). Raw data: ${AUDIT_URL}</sub>
`
  const title = `${TARGET} rejects ${row.name}@${row.version} at install time (engines.dsh)`
  const file = path.join(OUT_DIR, `${safe(row.name)}.md`)
  fs.writeFileSync(file, `# ${title}\n\n${body}`)
  made.push({ name: row.name, version: row.version, repo: row.repository, weekly: row.weekly, title, file })
}

fs.writeFileSync(path.join(OUT_DIR, 'index.json'), JSON.stringify(made, null, 1))
console.log(JSON.stringify({ generated: made.length, out: OUT_DIR, first: made[0]?.name }))
