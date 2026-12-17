# 插件市场索引（format 1）

DSH 0.3.0 起，**插件市场的 UI 由宿主自己提供**：`@deepseek-ai/dsh-client-ui-plugin-market` 贡献「插件 → Discover」页签，读的是「用户配置的插件市场索引」（plugin market index，format 1）。社区市场不再是「自带 UI 的插件」，而是「产出一个索引文件」。

> **先看这个**：awesome-dsh-plugin 已经发布了官方索引 `https://awesome-dsh-plugin.com/index.json`（8,397 个插件，format 1，用同一个校验器）。**日常使用请优先填那一个**——它由上游目录的流水线每天生成，我这份只是同一份数据的另一种切法（更多历史版本、带排序键），用来对照和补缺。真正该修的地方在上游生成器，相关 PR：[awesome-dsh-plugin#23914](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/23914)。

这个仓库产出一份这样的索引：`out/market-index.json`，内容是 awesome-dsh-plugin 目录里所有发布到 npm 的 DSH 插件，附每个版本声明的 DSH 版本范围。

## 为什么值得用

- **安装前就能看到兼容性**。宿主对每个版本算 `compatibility`，依据就是索引里的 `engines.dsh`。写了范围、而你的 DSH 不在范围内的版本，在 Discover 里会直接标出来，不用等 `dsh plugin add` 失败。
- **可按下载量 / Star / 发布时间排序**。索引声明了 `downloads`、`stars`、`updated` 三个 sort key，Discover 的排序用它。
- **带中英描述**。目录里的 zh/en 文案原样进索引，界面跟随宿主语言。

## 用起来

1. 在 Web 侧栏打开 **插件 → Experimental plugins**，打开 **Custom plugin indexes**。页面出现 **Installed** 和 **Discover** 两个页签。
2. 在 **Discover** 里添加下面这个地址（直接 JSON 源）：

   ```
   https://zjukop3.github.io/dsh-compat-audit/market-index.json
   ```

   国内网络打不开 Pages 时用 jsDelivr 的镜像（同一份文件）：

   ```
   https://cdn.jsdelivr.net/gh/zjukop3/dsh-compat-audit@main/docs/market-index.json
   ```

3. 搜、排序、安装。安装走 `plugin_manager` 的 `install_bundle`，仍要审批。

只要最新版的精简版（9.3 MB，gzip 3.0 MB，装不了的情况少一些但加载快）：

```
https://zjukop3.github.io/dsh-compat-audit/market-index-latest.json
```

也可以用 `settings.json` 写死的等价做法：给 `plugin-market` 服务行的 `indexes` 加同一个 URL。

## 这份索引现在是什么样

用宿主自己的 `parseMarketIndex` 校验通过的实测数（2026-12-17）：

| | |
|---|---|
| 插件 | 8,355（目录 16,018 条里发布到 npm 的那些） |
| 版本 | 62,253 |
| 分类 | 23 |
| 声明了 `engines.dsh` | 5,695；其余 2,660 不声明，宿主按「任意 DSH 版本」处理 |
| 体积 | 15.3 MB，gzip 3.8 MB（宿主上限 128 MB） |

按宿主同一套 `semver.satisfies(host, range, { includePrerelease: true })` 算，**每个插件的默认（最新）版本**能不能装：

| 宿主版本 | 可装 | 被拒 |
|---|---|---|
| `0.3.0-rc.2` | 6,788 / 8,355 | 1,567 |
| `0.3.0-rc.3` | 6,757 / 8,355 | 1,598 |
| `0.3.0` | 6,039 / 8,355 | 2,316 |

想看自己那一版：`node scripts/probe-installable.mjs 0.3.0-rc.2`。被拒的样本都是同一形态——`^0.2.2-rc.1`、`>=0.2.1 <0.3.0-0` 这类明确写了 0.3.0 之前的上界。

## 数据口径

| 字段 | 来源 |
|---|---|
| `name` | 目录条目的 `npm` 字段（不在 npm 上发布的条目不进索引） |
| `title` / `description` | 目录条目的 `name` / `description`（zh + en） |
| `author` / `homepage` / `repository` | 目录条目的 `owner` / `page` / `url`；monorepo 的 `.../tree/<ref>/<dir>` 拆成 `repository.url` + `directory` |
| `metadata.category` | 目录条目的 `category` |
| `metadata.sortKeys.downloads` | 目录条目的周下载量 |
| `metadata.sortKeys.stars` | 目录条目的 GitHub Star |
| `metadata.sortKeys.updated` | 该插件最新版本的发布时间（Unix 秒） |
| `versions[].publishTimestamp` | npm packument 的 `time[version]` |
| `versions[].source` | 一律 `{"type":"npm"}`，不写 `registry`，用宿主自己配的 registry |
| `versions[].engines.dsh` | manifest 的 `engines.dsh`；没有时取 lockstep 的 `@deepseek-ai/dsh*` peer 范围——宿主安装门槛读的是同一个字段，所以索引与实际能否装上一致。**只有 peer 范围唯一时才用**：多个 lockstep peer 互相冲突时，「同时满足所有」是一个 `engines.dsh` 字符串表达不了的合取式，这时不发布任何范围，保持「什么都没声明」的原状 |

不臆造：manifest 里没有任何版本声明的，`engines` 留空（宿主按「任意 DSH 版本」处理）。被 `deprecated` 的版本、含 `+build` 的版本、时间戳缺失的版本丢弃。每个插件最多保留最新 15 个版本（安装只需要一个，保留一些便于回退）。

## 重建

```sh
npm run market:cache   # 拉 8.4k 个 packument 到 data/npm/，可断点续传
npm run market:build   # 生成 out/market-index.json
npm run market:verify  # 用宿主自己的 parseMarketIndex 校验
```

`market:verify` 用的校验器是从 DSH 安装包里原样抽出来的 `@deepseek-ai/dsh-plugin-market-index`（`vendor/parse-market-index.mjs`，未改一行），所以「校验通过」等价于「宿主能读」。

想换索引地址（比如换到自己的 Pages）：

```sh
INDEX_URL=https://example.com/market-index.json npm run market:build
```

`INDEX_URL` 参与相对图标地址的解析，也写进校验。
