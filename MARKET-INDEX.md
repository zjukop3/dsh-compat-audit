# 插件市场索引（format 1）

DSH 0.3.0 起，**插件市场的 UI 由宿主自己提供**：`@deepseek-ai/dsh-client-ui-plugin-market` 贡献「插件 → Discover」页签，读的是「用户配置的插件市场索引」（plugin market index，format 1）。社区市场不再是「自带 UI 的插件」，而是「产出一个索引文件」。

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

3. 搜、排序、安装。安装走 `plugin_manager` 的 `install_bundle`，仍要审批。

也可以用 `settings.json` 写死的等价做法：给 `plugin-market` 服务行的 `indexes` 加同一个 URL。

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
| `versions[].engines.dsh` | manifest 的 `engines.dsh`；没有时取 lockstep 的 `@deepseek-ai/dsh` / `-settings` / `-web` peer 范围——宿主安装门槛读的是同一个字段，所以索引与实际能否装上一致 |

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
