# 搜索引擎主动推送（IndexNow / 百度）

上线新页面或调整价格后，主动通知搜索引擎重新抓取，不必等它们自己来。

- **IndexNow**：Bing、Yandex、Seznam 等共用的协议。提交给 `api.indexnow.org` 后，参与的搜索引擎会互相共享。ChatGPT 搜索使用 Bing 的索引。
- **百度普通收录推送**：需要在百度站长平台验证网站后获取 token。

主站 Worker 负责主站与博客的 IndexNow 自动推送。见 [搜索维护](search-growth.md)。以下独立脚本仅用于核验或没有自动推送的站点。

## 一次性配置

1. 生成密钥（8–128 位，只能包含字母、数字和 `-`）：

   ```sh
   openssl rand -hex 16
   ```

2. 把密钥写入生产 Worker。用 secret 保存，不写进仓库或配置文件：

   ```sh
   node_modules/.bin/wrangler secret put INDEXNOW_KEY --config <私有生产配置>
   ```

   配置后，主站会在 `/<密钥>.txt` 返回密钥本身，作为站点所有权证明。这个地址带 `noindex`，只在 `STOREFRONT_SEO_ORIGIN` 指定的主站提供，代理分站和自定义域名不会提供。没有配置或格式不合法时，这个地址不存在。

   说明：`wrangler secret put` 会立即生成一个新的 Worker 版本。请在正常发布窗口内执行，并先确认当前线上版本，避免覆盖别的发布。

3. 百度（可选）：在百度站长平台 → 普通收录 → API 提交，复制 token。token 只保存在运维机器上。

## 独立脚本核验

```sh
INDEXNOW_KEY=<密钥> node scripts/seo/push-indexing.mjs --origin <主站 HTTPS 地址> --dry-run
```

`--origin` 必须与生产的 `STOREFRONT_SEO_ORIGIN` 相同。脚本依次执行：

1. 读取线上 `sitemap.xml`，只保留同一主站的 HTTPS 网址。
2. 读取 `/<密钥>.txt`，确认线上返回的就是这个密钥；不一致就停止，不会提交。
3. 未运行自动推送的独立站点才可将 --dry-run 替换为 --standalone-indexnow 向 IndexNow 提交全部网址。返回 200 表示已接收，202 表示已接收、密钥待验证。
4. 如果提供了百度 token，把同一批网址按行提交给百度，并显示当日剩余额度。

`--dry-run` 只做前两步检查，不会提交。日志里不会打印密钥和 token。

## 注意

- 返回 200/202 只表示搜索引擎收到了网址，不代表一定收录，也不影响排名。
- 不要频繁重复提交没有变化的网址：IndexNow 会返回 429，百度会消耗每日额度。已启用自动推送时不手动提交，独立脚本不共享线上回执和冷却时间。
- 更换密钥时，先用 `wrangler secret put` 写入新值，确认新的 `/<密钥>.txt` 可以访问后，再用新密钥推送。

## 双站提交与搜索来源统计

主站与博客分别配置独立的 INDEXNOW_KEY。使用 Wrangler versions upload 的 --secrets-file 增量注入，保留其他绑定。生产配置都需要 analytics_engine_datasets 绑定 SEARCH_METRICS，数据集为 wenwen_search。主站入口使用 worker/storefront-entry.ts。博客使用文字版生产构建，先排除 dist/server/.dev.vars。不要使用本地示例配置直接覆盖线上版本。

博客 sitemap.xml 是索引，推送脚本展开同源的 sitemap-pages.xml、sitemap-posts.xml 和 sitemap-topics.xml，补上首页并去重。先用 --dry-run 核对两个域名、网址数量与密钥文件，核对结果后交给自动任务推送。仅响应 200 或 202 代表接收，不能作为已收录的证据。

运行 `node scripts/seo/search-report.mjs <私有生产配置.json> 28` 按来源和落地页查看最近 28 天请求量估计值。需登录 Wrangler 并有 Analytics Engine 查询权限。只统计指定公开页 GET 响应中能识别的外部来源，缺失 Referer 时单列 ChatGPT 的 utm_source。数据不包含原始来源网址、查询参数或用户标识。来源可能被隐藏或伪造，不能当作独立人数、成交或 AI 引用量。没有流量时数据集可能尚未创建。
