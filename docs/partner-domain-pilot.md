# Workers 单店域名试点

代理在主站工作台的「我的商店 → 自定义域名」绑定平台为本店预留的子域名。在自己的权威 DNS 添加页面给出的 CNAME、归属 TXT 和证书验证记录，使用「我已添加，检查解析」查看结果。使用普通子域名与 DNS-only CNAME。DNS 记录、Cloudflare 域名接入状态和证书均通过后，访问根路径即可进入该店。解绑立即停用店铺页面。再次绑定需要新 TXT。

## 平台接入

1. 单店试点采用两个入口。原平台 Worker 提供代理后台、支付通知和定时履约。独立入口为 `worker/partner-domain-entry.ts`，示例配置见 `wrangler.partner-domain.example.jsonc`，使用同一套构建资产、D1 和必需的买家 API 限流绑定，设置 `assets.run_worker_first=true`。只将试点主机的精确路由交给该入口。此入口无需 Cron、后台登录密钥或 Cloudflare 管理权限。
2. 在同一店铺数据库应用迁移 `0067_partner_domain_pilot.sql` 后再启用新版应用。两个入口配置相同的 `PILOT_PARTNER_ID` 和小写 `PILOT_HOSTNAME`。主站另需 `PILOT_CNAME_TARGET`、`PILOT_CF_ZONE_ID`、`PILOT_CF_HOSTNAME_ID` 和仅读取该区域 Custom Hostnames 的 secret `PILOT_CF_READ_TOKEN`。其中 hostname ID 对应平台预先为该域名创建的 Cloudflare for SaaS Custom Hostname，选择 TXT 证书验证。配置 SaaS fallback origin 并记录实际接入目标。试点验证只读取 Cloudflare 状态。[Cloudflare Worker 回源说明](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/worker-as-origin/)
3. 在独立入口配置该店已获准的 `PARTNER_PRODUCT_IDS`、相应商品开关、支付、发货、邮件、邮箱找回及限流绑定。试点支持多邻国兑换码、Gemini 领取链接与 X Premium 赠送，商品需同时满足平台销售范围、店铺定价与上下架条件。真实试点前应确认至少一项可购买。试点配置不应扩大其他代理的销售范围。支付与供应商商户需与主站相同，`PAYMENT_NOTIFY_ORIGIN` 保持主站，`ORDER_TESTING_ENABLED=false`。使用 Turnstile 时将试点域名加入控件与独立入口 `TURNSTILE_HOSTNAMES`，保留本站域名核验。
4. 用独立域名访问商品、核对子站售价、扫码支付。在原域名的「我的订单」刷新并核对交付结果，主站工作台核对订单归属。停止试点先解绑，再移除精确路由和 Cloudflare 自定义主机。历史订单保留原店铺和金额，主站仍可通过邮箱找回。更换试点域名前应先按旧配置解绑。
