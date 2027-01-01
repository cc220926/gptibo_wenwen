import { retentionNotice, sessionAccess, supportPrivacy } from '../shared/privacy.ts'

// Static copy only. No order lookup, catalog, customer identifiers or external scripts.
export const privacyBody = `<article class="help-article">
  <header><h1>隐私政策</h1><p class="public-date">文文的 AI 充电站 · 更新于 2027 年 1 月 1 日</p></header>
  <div class="help-article-body">
    <p>文文的 AI 充电站是独立服务商。本政策说明我们在下单、支付、充值和售后过程中使用哪些资料，以及你可以如何管理和删除这些资料。</p>
    <section><h2>订单资料如何使用</h2>
      <p>下单邮箱、订单号、商品规格、支付状态、金额及交易标识用于收款核对、交付通知、查单、售后和退款。按商品需要，我们也会处理目标账号、交付信息，以及你主动提供的客服或开票资料。</p>
      <p>浏览器中的订单会话标识用于识别订单归属。网站会处理访问来源、公开页面路径、订单归因和安全校验信息，用于统计、排查故障和防止滥用。</p>
      <p>支付渠道处理收付款，邮件服务商发送通知，基础设施服务商提供网络和数据存储。</p>
    </section>
    <section><h2>充值时如何处理 Session</h2>
      <p>办理个人账号订阅或点数充值时，本站及履约服务商会处理完整 Session，用于核对账号、核验资格和办理充值。</p>
      <p>${sessionAccess}个人账号使用条款禁止共享登录凭据。</p>
      <p>你可以决定是否为重试保存副本。即使不保存，办理本次充值仍涉及上述资料处理。</p>
    </section>
    <section><h2>重试资料的选择和期限</h2>
      <p>${retentionNotice}已有订单的副本沿用原到期时间。资料可能提前失效。到期后不再提供重试，定时任务清理过期资料，正在同步时清理可能延后。</p>
      <p>订单、支付和售后记录与重试副本分开处理。为交付、对账、处理争议和履行法定留存义务所需的记录，不会随重试副本一起删除。</p>
    </section>
    <section><h2>如何撤回保存并删除资料</h2>
      <p>进入<a href="/orders">我的订单</a>，打开对应订单，选择「删除已存资料」并确认。删除后无法恢复本站的重试副本，不影响订单查询、支付状态或已经发出的任务。同步期间如提示忙，请稍后刷新再试。</p>
      <p>删除副本不等于撤销账号登录，也无法撤回已发出的请求或清除其他服务商持有的资料。若担心账号安全，请通过官方账号安全设置管理登录设备。<a href="/help/chatgpt-active-sessions">查看登录设备管理指南</a>。</p>
    </section>
    <section><h2>联系与个人信息权利</h2>
      <p>${supportPrivacy}</p>
      <p>如需查询、更正、复制或删除个人信息、撤回同意、了解合作方和保存期限，或未找到删除按钮，请通过原订单的客服入口或<a href="/">首页</a>的「联系客服」提出申请。我们会核实订单归属并依法处理。</p>
    </section>
  </div>
</article>`
