# 0.3.0-rc.3 rejects dsh-remote@1.6.11 at install time (engines.dsh)

`dsh-remote@1.6.11` cannot be installed on DSH `0.3.0-rc.3` — the runtime rejects it before any package is installed:

```
installation rejected: Plugin dsh-remote@1.6.11 is incompatible with dsh 0.3.0-rc.3: requirements {"engines.dsh":">=0.1.0-rc.6 <0.2.3-0 || >=0.1.5-0 <0.1.6 || >=0.1.7-0 <0.1.8 || >=0.2.0-0 <0.2.1 || >=0.2.1-0 <0.2.2 || >=0.2.2-0 <0.2.3-0 || 0.2.3-alpha.4 || 0.3.0-rc.1 || 0.3.0-rc.2"}.
```

Reproduce on a clean profile:

```sh
dsh compat-probe --from-default-profile web --dump-config
dsh plugin --profile compat-probe add dsh-remote
# → exit 1, "nothing was installed"
```

The range enumerates individual pre-releases (`0.3.0-rc.1 || 0.3.0-rc.2`), so the package falls out of the installable set every time a new `rc` is published — this has happened three times this week (`rc.1` → `rc.2` → `rc.3`).

**Suggested change** in `package.json` — `engines.dsh`:

```jsonc
"engines": { "dsh": ">=0.3.0-0 <0.4.0-0" }
```

Verified against `0.3.0-rc.3` with the same command above. It also covers future `0.3.0` releases and pre-releases, so this stops recurring on every `rc`.

---

背景（中文一句）：这个包在 DSH `0.3.0-rc.3` 上装不上，原因是 `engines.dsh` 不含当前版本。范围里逐个枚举了预发布版本（`0.3.0-rc.1 || 0.3.0-rc.2`），每发一个新 `rc` 就会掉出可安装集合——这一周已经摇了三次（`rc.1` → `rc.2` → `rc.3`）。 上面的范围写法改完即可，改法已在本机验过。

<sub>This is not a one-off report: I audit `engines.dsh` across the npm packages that declare it on each harness release — dsh-remote is one of 191 currently rejected out of 2,519 scanned (`0.3.0-rc.3`, 2026-12-17). Raw data: https://github.com/zjukop3/dsh-compat-audit</sub>
