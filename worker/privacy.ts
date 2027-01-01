import { retentionNotice, sessionNotice, supportPrivacy } from '../shared/privacy.ts'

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
    <section><h2>充值资料如何使用</h2>
      <p>${sessionNotice}本站及履约服务商会在处理本次订单时使用这些资料。</p>
      <p>${retentionNotice}需要重新提交资料时，请按原订单提示继续办理，无需再次付款。</p>
    </section>
    <section><h2>资料删除与订单记录</h2>
      <p>本站已取消 Session 保存功能。历史保存副本由系统清理；正在同步的订单会在本次同步结束后清理。</p>
      <p>本说明中的清理范围为本站保存的 Session 副本，不代表其他服务商的资料已同步删除。</p>
      <p>订单、支付和售后记录单独保存，用于订单查询、对账、售后及必要的记录留存。</p>
    </section>
    <section><h2>联系与个人信息权利</h2>
      <p>${supportPrivacy}</p>
      <p>如需查询、更正、复制或删除个人信息、撤回同意、了解合作方和保存期限，或未找到删除按钮，请通过原订单的客服入口或<a href="/">首页</a>的「联系客服」提出申请。我们会核实订单归属并依法处理。</p>
    </section>
  </div>
</article>`
