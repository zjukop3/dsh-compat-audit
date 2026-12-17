# 0.3.0-rc.3 rejects dsh-agent-compare@4.0.0 at install time (engines.dsh)

`dsh-agent-compare@4.0.0` cannot be installed on DSH `0.3.0-rc.3` — the runtime rejects it before any package is installed:

```
installation rejected: Plugin dsh-agent-compare@4.0.0 is incompatible with dsh 0.3.0-rc.3: requirements {"engines.dsh":">=0.2.1-rc.3 <0.3.0-0 || =0.3.0-rc.1 || =0.3.0-rc.2"}.
```

Reproduce on a clean profile:

```sh
dsh compat-probe --from-default-profile web --dump-config
dsh plugin --profile compat-probe add dsh-agent-compare
# → exit 1, "nothing was installed"
```

The upper bound stops before `0.3.0-0`, so the current release line is excluded.

**Suggested change** in `package.json` — `engines.dsh`:

```jsonc
"engines": { "dsh": ">=0.2.1-rc.3 <0.3.0-0 || =0.3.0-rc.1 || =0.3.0-rc.2 || >=0.3.0-0 <0.4.0-0" }
```

Verified against `0.3.0-rc.3` with the same command above. It also covers future `0.3.0` releases and pre-releases, so this stops recurring on every `rc`.

---

背景（中文一句）：这个包在 DSH `0.3.0-rc.3` 上装不上，原因是 `engines.dsh` 不含当前版本。范围上界停在 `0.3.0-0` 之前，当前发布线被排除在外。 上面的范围写法改完即可，改法已在本机验过。

<sub>This is not a one-off report: I audit `engines.dsh` across the npm packages that declare it on each harness release — dsh-agent-compare is one of 191 currently rejected out of 2,519 scanned (`0.3.0-rc.3`, 2026-12-17). Raw data: https://github.com/zjukop3/dsh-compat-audit</sub>
