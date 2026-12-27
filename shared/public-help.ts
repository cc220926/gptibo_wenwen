export const publicHelpCategories = [
  { id: 'buying', title: '选套餐' },
  { id: 'order', title: '查付款与订单' },
  { id: 'account', title: '账号与安全' },
  { id: 'activation', title: '充值与到账' },
  { id: 'support', title: '申请售后' },
] as const

type PublicHelpCategory = typeof publicHelpCategories[number]['id']
export type HelpParagraph = string | (string | { code: string })[]
export type PublicArticle = {
  slug: string
  category: PublicHelpCategory
  title: string
  answer: string
  keywords?: string
  sections: {
    title: string
    paragraphs: HelpParagraph[]
    checklist?: { columns: [string, string]; rows: [string, string][] }
  }[]
  nextHelp?: string
  related?: string
  updated?: string
  sources?: readonly { title: string; href: string }[]
}
// Operational guidance is checked against this repository's storefront and order UI.
// No promises of supplier entitlement, delivery time, refund outcome or invented reviews.
export const publicHelpUpdated = '2026-11-24'
export const supportedRegionsSource = {
  title: 'OpenAI 帮助中心 · ChatGPT 支持的国家和地区',
  href: 'https://help.openai.com/en/articles/7947663-chatgpt-and-openai-api-supported-countries-and-territories',
}
const rechargeRequirement = '给自己的 ChatGPT 账号开通或续费 Plus、Pro，或充值 Codex 点数，都需要该账号的完整 Session。'
const separateDelivery = '购买成品账号或接码服务，无需提供你已有账号的 Session。'
// The subscription warranty on its own (no references to other products), for
// places that must only mention listed services; the full text appends them.
export const subscriptionWarranty = '标明支持质保的自有账号 ChatGPT Plus / Pro 充值套餐，从原订单显示充值成功时起享有 30 天订阅质保。期间因非用户原因导致订阅中断，可从原订单联系支持。封号、多人共享、反向代理、违规使用和主动拒付不在保障范围内。'
export const purchaseGuidance = {
  progress: '原订单显示「连接你的账号」时，自有账号充值还需要该账号的完整 Session。显示「正在充值」时请等待处理，无需再次提交或付款。显示「充值已完成」后，到同一账号核对订阅或点数。',
  credentials: rechargeRequirement + '付款确认后，在原订单的「连接你的账号」提交。' + separateDelivery,
  region: '本站的付款方式不会改变 ChatGPT 的地区限制。中国大陆目前未列入 OpenAI 的支持地区，购买前请核对官方最新名单。',
  warranty: subscriptionWarranty + '其他商品按购买时约定的售后规则处理。外站订单请联系对应网站。',
}
const accountPolicySource = { title: 'OpenAI 帮助中心 · 个人账号与多设备使用', href: 'https://help.openai.com/en/articles/10471989-openai-account-sharing-policy' }
const termsSource = { title: 'OpenAI 个人使用条款 · 注册与账号访问', href: 'https://openai.com/policies/terms-of-use/' }
const balanceSource = { title: 'OpenAI 帮助中心 · ChatGPT 账户余额的用途', href: 'https://help.openai.com/en/articles/20001508-using-your-chatgpt-balance' }
const proPlansSource = { title: 'OpenAI 帮助中心 · ChatGPT Pro 档位', href: 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers' }
const sharedUsageSource = { title: 'OpenAI 帮助中心 · ChatGPT 和 Codex 的共享额度', href: 'https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits' }

export const publicArticles: readonly PublicArticle[] = [
  {
    slug: 'recharge-or-account', category: 'buying', title: 'ChatGPT 原号充值和成品账号有什么区别？',
    updated: '2026-12-27',
    keywords: '原号续费 自有账号 自己的账号 Plus 成品号 人工发货 换设备 聊天记录 账号归属',
    answer: '原号充值是在你现在用的 ChatGPT 账号上开通或续费会员。成品号是另一个账号，由客服人工发货。原账号的订阅和聊天记录不会转过去。',
    sections: [
      { title: '想接着用原来的对话，怎么选？', paragraphs: ['先在 ChatGPT 里打开那段对话，看看自己用哪个账号登录。要给这个账号续费，请核对商品页是否支持原号续费。换手机或电脑时，用原来的方式登录同一个账号即可，不用再买一份会员。'] },
      { title: '成品号由谁管理？', paragraphs: ['如果商品页写着「联系客服购买」，先问清谁控制注册邮箱、谁能找回账号，以及商家负责哪些售后问题。OpenAI 规定个人账号限创建者本人使用。即使商家交付了账号，也不能据此认定可以转让或共用。'] },
      { title: '本站与 OpenAI 是什么关系？', paragraphs: ['本站是独立的第三方商店。商品名称用于说明所售服务，不代表本站获得了 OpenAI 的授权。'] },
    ],
    nextHelp: 'account-credentials',
    sources: [accountPolicySource, termsSource],
    related: '/product/chatgpt',
  },
  {
    slug: 'codex-credits', category: 'buying', title: 'Codex 点数、订阅和接码有什么区别？',
    updated: '2026-12-27',
    keywords: 'Codex 点数 250 500 额度 用量 价格 一次性 订阅 接码 任务次数 500点能用多久 余额没变 美元余额 Balance Credits 充值点数',
    answer: '订阅包含一定的 Codex 用量。套餐额度用完后，部分任务可以用额外点数继续。短信接码不会增加额度。选 250 点还是 500 点，要看下次重置前还缺多少点。',
    nextHelp: 'codex-reset',
    sections: [
      { title: '还剩多少点，在哪里查？', paragraphs: ['打开 ChatGPT 设置里的「用量」，看 Credits 还剩多少点。套餐剩余百分比不能直接换算成点数。想查以前的扣点记录，可以在 Codex 桌面端打开「设置 → 用量与账单 → 分析」。'] },
      {
        title: '该买 250 点还是 500 点？',
        paragraphs: ['先看套餐额度什么时候恢复。只算在这之前必须做完、又能用点数的任务。参考同类任务的扣点记录，估算需要多少点，再减去手头的余额。'],
        checklist: {
          columns: ['预计缺口', '接下来怎么做'],
          rows: [
            ['没有缺口', '先用现有余额。任务能等到重置时，可以暂缓购买。'],
            ['1 至 250 点', '确认当前功能可使用额外点数，再核对一份 250 点的价格。'],
            ['251 至 500 点', '比较一份 500 点和两份 250 点的总价。分次补充前先核对购买条件。'],
            ['超过 500 点', '如果每周都要补点，比较一下继续买点数和升级套餐的月开销。'],
          ],
        },
      },
      { title: '500 点能用多久？', paragraphs: [
        '假设每周做 20 次小改动，每次用 2 点，另有 8 轮调试，每轮用 18 点。这样一周用掉 184 点，买 500 点用两周，还剩 132 点。',
        '这只是个例子。想知道自己的任务一次要用多少点，可以等开始扣点后，单独跑一项常做的任务，记下模型和前后余额。几项任务一起跑，就很难分清各自用了多少点。',
      ] },
      { title: '为什么账户里有钱，点数却没增加？', paragraphs: ['Balance 里的是美元余额。往账户里充美元，Credits 里的点数不会跟着增加。买了点数却没看到余额变化，请先查原订单的进度。'] },
      { title: '接码服务在哪儿买？', paragraphs: ['如果商品页显示本站缺货，并提供外站入口，请在购买前看清外站的价格、交付方式和售后说明。以前在本站买的接码服务，仍可在「我的订单」里查。'] },
      { title: '点数会充到哪个账号？', paragraphs: ['核对原订单里的「充值目标账号」，看看是否和平时登录 Codex 的 ChatGPT 账号一致。本站直充需要完整的 Session。它是登录凭据，第三方拿到后可能访问你的账号。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 个人套餐如何使用点数', href: 'https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans' },
      balanceSource,
    ],
    related: '/product/codex-credits',
  },
  {
    slug: 'after-payment', category: 'order', title: 'ChatGPT 充值已付款，接下来要做什么？',
    updated: '2026-12-27',
    keywords: '已付钱 付款后没开通 已付款没到账 支付成功 待提交凭据 等待充值 付款后还要做什么 已过期 人工发货 接码 CDK',
    answer: '打开「我的订单」，查看刚付款的订单。看到「待提交凭据」，说明钱已付清，还没连接充值账号。如果显示「充值中」，等订单更新就行，不用再付钱。',
    sections: [
      { title: '钱扣了，订单却显示「待付款」或「已过期」', paragraphs: ['先在原订单点「刷新进度」。付款码过期后，如果页面有「核对付款结果」按钮，点一下就能查这笔付款。如果银行已扣款，订单却一直没有更新，请保留付款记录和订单号，联系本站客服。'] },
      { title: '订单显示「待提交凭据」', paragraphs: ['点开订单，查看「连接你的账号」里的说明。在本站给自己的账号开通会员或充值 Codex 点数，需要提供完整的 Session。它是登录凭据，充值服务可以用它访问账号。请先阅读下方关于 Session 的说明，别把它发给客服。'] },
      { title: '人工发货的商品到哪里领？', paragraphs: ['通过客服购买的 ChatGPT Plus 成品号，请向经办客服确认交付进度。历史订单里的成品号或接码 CDK，请按原订单说明到「我的订单」或下单邮箱查看。外站购买的接码服务，要回购买网站查单或申请售后。'] },
    ],
    nextHelp: 'account-credentials',
  },
  {
    slug: 'order-recovery', category: 'order', title: '关闭页面后如何找回订单？',
    updated: '2026-12-27',
    keywords: '查单 查订单 找不到订单 付款后找不到订单 支付页面关了 订单丢了 邮箱找回订单 换手机 验证码 搜索订单号',
    answer: '用下单时的浏览器打开「我的订单」。换了手机或浏览器，可以点「邮箱找回订单」，用下单时留的邮箱收验证码。没留邮箱的旧订单，请先在原来的浏览器里查找。',
    sections: [
      { title: '还在原来的浏览器里，为什么找不到？', paragraphs: ['先清空搜索框，切回「全部订单」，再用订单号搜索。页面只显示最近 100 笔订单。查单前别清除浏览器数据，否则可能看不到原来的订单。'] },
      { title: '换了设备，怎么用邮箱找回？', paragraphs: [
        '点「邮箱找回订单」，填下单邮箱，点「发送验证码」。收到邮件后填写验证码，再点「验证并查看订单」。下单邮箱和 ChatGPT 登录邮箱可以不同。',
        '验证后，3 天内可以直接查询这个邮箱下的订单。过了 3 天，只需重新验证，订单不会因此被删除。',
        '如果用的是公用电脑，查完请点「退出邮箱查询」。退出后，用这个浏览器下过的订单仍然可见。验证码只在验证页面填写，不要发给别人。',
      ] },
      { title: '收不到验证码或找回后仍看不到订单', paragraphs: ['核对邮箱有没有填错，确认打开的是下单时的商店。如果页面提示邮件服务暂不可用，或仍找不到订单，请联系下单时的商店，提供付款记录。如果记得订单号，也一并告诉客服。'] },
    ],
    nextHelp: 'after-payment',
  },
  {
    slug: 'after-sales', category: 'support', title: '怎么申请售后？能退多少钱，在哪儿查进度？',
    updated: '2026-12-27',
    keywords: '申请售后 退款进度 退款金额 退款到账 订阅质保 取消续费 截图 隐私 打码 撤回申请 查看售后',
    answer: '在「我的订单」里打开这笔订单，点「申请售后」。页面会列出本次可申请的金额，最终能退多少要看处理结果。已经申请过的，点「查看售后」查进度。',
    sections: [
      { title: '提交前要看清哪些信息？', paragraphs: [
        '先看商品的购买须知和订单提示。若商品明确不支持售后质保，订单页会说明原因。待付款或已关闭的订单没有售后申请入口。',
        '写清楚遇到的问题，核对金额，再点「提交售后申请」。部分申请会自动提交处理，不能自行撤回。页面如果提示充值将暂停，请先确认是否要继续。',
      ] },
      { title: '退款什么时候到账？', paragraphs: ['在原订单里查看处理结果。即使页面已经显示退款，钱回到原付款账户也可能需要一些时间，实际到账时间取决于支付渠道。'] },
      { title: 'ChatGPT 订阅的质保范围', paragraphs: [purchaseGuidance.warranty] },
      { title: '发截图给客服前，要遮住什么？', paragraphs: ['如果客服需要截图，保留报错原文和发生时间，遮住邮箱、头像和无关订单。别漏掉画面边缘的通知和邮件标题。不要在说明或截图里提供密码、Session、验证码、完整卡密或银行卡号。'] },
      { title: '在其他平台取消了续费，已扣的钱会自动退吗？', paragraphs: ['关闭自动续费是为了停止下次扣款。已扣款项需要另行申请退款。苹果内购请向 Apple 申请，ChatGPT 官网和 Google Play 的订阅请联系 OpenAI。本站客服只能处理本站订单。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 申请订阅退款', href: 'https://help.openai.com/en/articles/7232895-how-do-i-request-a-refund-for-my-chatgpt-subscription' },
      { title: 'Apple 支持 · 申请退款', href: 'https://support.apple.com/en-us/118223' },
    ],
  },
  {
    slug: 'open-plus-in-china', category: 'buying', title: 'ChatGPT Plus 和 Pro 代充能用支付宝付款吗？',
    updated: '2026-12-27',
    keywords: '支付宝支付 人民币 没有信用卡 海外信用卡 扫码付款 手机支付 付款二维码 复制金额 支付宝已扣款 新开 续费',
    answer: '可以。在本站开通或续费 ChatGPT Plus、Pro，都能用支付宝付款，按人民币结算，不需要海外信用卡。',
    sections: [
      { title: '手机上怎么付？还需要另一台设备扫码吗？', paragraphs: ['不用。手机下单时，点付款页上的「在手机支付宝中打开」或「打开支付宝付款」。如果看到的是「前往支付」，点进去就能打开收银台。用电脑下单时，打开手机支付宝的「扫一扫」，扫电脑上的付款码即可。'] },
      { title: '支付宝让我输入金额，该填多少？', paragraphs: ['按这笔订单的应付金额填写，角、分也要一致。付款页有「复制金额」按钮的话，可以直接复制。请在倒计时结束前付清，金额不符或超时都可能导致订单无法自动确认。'] },
      { title: '支付宝已经扣款，还要再付一次吗？', paragraphs: ['不用。回到原订单，点「已付款，核对结果」或「刷新进度」。如果仍显示「待付款」，请保留支付宝付款记录和订单号，联系本站客服核对。'] },
    ],
    nextHelp: 'after-payment',
    related: '/product/chatgpt',
  },
  {
    slug: 'plus-vs-pro', category: 'buying', title: 'ChatGPT Plus 和 Pro 有什么区别，该怎么选？',
    updated: '2026-12-27',
    answer: '平时用 ChatGPT 写作、学习，偶尔写点代码，Plus 通常就够了。如果经常用完五小时额度，周额度却还剩不少，可以考虑 Pro。Pro 的共享额度只按周设限。',
    keywords: 'Plus Pro 区别 Pro 100 Pro 200 Pro 500 5x 10x 20x 25x 额度 价格 选套餐 深度研究 找不到入口 Codex Cloud 云端任务 文件上传 周额度',
    nextHelp: 'pro-200-ultrafast',
    sections: [
      { title: '先看最近一周的使用量', paragraphs: [
        '打开 ChatGPT 设置里的「用量」。如果你的 Plus 账号已和 Codex 共用额度，五小时额度和周额度都得有剩余。如果页面只提示某个工具受限，就查这个工具自己的限制。',
        '比如上传文档时提示文件太大，或者存储空间已满，即使增加上传次数也没用。',
      ] },
      { title: '三档 Pro 怎么选？', paragraphs: [
        'Pro 100、Pro 200、Pro 500 的周额度依次增加。如果你只在集中审查代码时碰到五小时上限，可以先看 Pro 100。要是每周都得停下来等额度恢复，再比较高一档的费用。',
        '本站的 Pro 5×、Pro 10×、Pro 25× 分别对应官方的 Pro 100、Pro 200、Pro 500。规格中的倍数不能换算成固定的消息条数。',
      ] },
      { title: '找不到深度研究或 Codex Cloud，升级有用吗？', paragraphs: [
        '点输入框里的加号，找「深度研究」。没看到的话，可以切到 Instant 再打开菜单。界面上还有 Chat 和 Work 两个标签时，到 Chat 里找。能否使用还取决于所在地区和工作区权限，单独调高推理强度不会启动深度研究。',
        '本地能用 Codex，未必就能在云端跑任务。Codex Cloud 正逐步向符合条件的 Plus 账号开放。请用 ChatGPT 账号登录，核对当前工作区是否允许云端任务。只用 API 密钥登录无法启动云端任务。',
      ] },
      { title: '下单前看价格和当前订阅', paragraphs: ['在商品页查看人民币价格和当前可选的规格。已有订阅的话，先查到期时间，再看所选规格是否支持续费。'] },
      { title: '升级后少等一小时，要多花多少钱？', paragraphs: ['用两档套餐的月费差价，除以升级后每月能省下的小时数。只算真正耽误工作的时间。比如额度在开会期间就恢复了，这段时间就不算。升级当天要补多少钱，另看付款确认页。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · ChatGPT Plus', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' },
      proPlansSource,
      sharedUsageSource,
      { title: 'OpenAI 帮助中心 · 深度研究的入口和使用条件', href: 'https://help.openai.com/en/articles/10500283-deep-research-in-chatgpt' },
      { title: 'OpenAI 帮助中心 · 哪些订阅可使用 Codex', href: 'https://help.openai.com/en/articles/11369540-using-codex-with-your-chatgpt-plan' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'pro-200-ultrafast', category: 'buying', title: '订了 ChatGPT Pro 200，为什么找不到 Ultrafast 超快模式？',
    updated: '2026-12-27',
    keywords: 'Pro200 10x 10× 超快模式 极速模式 没有闪电按钮 模型选择器 推理强度 Fast GPT-6.2 Sol Work GPT-6.3 Astra',
    answer: '先看模型名称末尾有没有 Work。在 ChatGPT 里，Pro 200 用户只有选中 GPT-6.2 Sol Work 才能开启 Ultrafast。默认的 GPT-6.2 Sol 没有这个选项。',
    sections: [
      { title: '在哪儿打开超快模式？', paragraphs: [
        '在网页版或桌面应用里，点输入框旁的模型名称，展开滑杆上方的列表。在旧版模型里选中 GPT-6.2 Sol Work，再点闪电按钮，查看有没有 Ultrafast。',
        '在 Codex 里，对应的模型恰好叫 GPT-6.2 Sol。照着教程操作时，先看截图用的是 Codex 还是 ChatGPT。',
      ] },
      { title: '已经把滑杆拉到 Pro，为什么速度没变？', paragraphs: ['订阅页上的 Pro 是套餐名。如果 Chat 和 Work 已合并，且滑杆上方显示 Default，滑杆上的 Pro 指 GPT-6.3 Astra 的最高推理级别。点闪电按钮才能调输出速度，这款模型最快只能选 Fast。'] },
      { title: '加购点数能开通吗？', paragraphs: ['不能。买点数不会改变模型支持的速度。要是你已选对模型却仍看不到选项，先在个人工作区核对当前套餐，再把模型全名和能选的速度记下来，方便向官方支持说明情况。'] },
    ],
    nextHelp: 'codex-top-up-or-upgrade',
    sources: [
      proPlansSource,
      { title: 'OpenAI 帮助中心 · 模型选择与推理级别', href: 'https://help.openai.com/en/articles/20001354-choosing-a-model-in-chatgpt' },
      { title: 'OpenAI 使用指南 · Fast 和 Ultrafast 的适用范围', href: 'https://learn.chatgpt.com/docs/agent-configuration/speed' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'is-it-safe', category: 'account', title: '用 Session 充值后，订阅中断或账号受限怎么办？',
    updated: '2026-12-27',
    answer: '会员还没到期就变回免费版，先核对登录账号，再从原订单联系本站。只有某个模型暂时用不了，先查用量。收到 OpenAI 的停用通知后，可按通知里的说明申请复核。',
    keywords: 'Session 直充 安全 封号 代充安全吗 账号停用 订阅中断 质保 会员掉了 申诉 暂停账号 账号受限 登录方式 警告 没收到邮件',
    nextHelp: 'after-sales',
    sections: [
      {
        title: '对照页面提示排查',
        paragraphs: ['先把提示原文和出现时间记下来。'],
        checklist: {
          columns: ['看到的提示', '接下来怎么做'],
          rows: [
            ['用量已达上限', '到设置里的「用量」查受限项目和恢复时间。单个模型受限不代表账号停用。'],
            ['登录方式不对', '用注册时的登录方式重试。如果当初用 Apple 登录时隐藏了邮箱，确认用的是原来的 Apple 账户。'],
            ['所在地区不受支持', '对照下方的官方地区名单核对实际使用地点。'],
            ['收到警告或停用通知', '先看邮件写的是警告、临时暂停还是永久关闭。需要复核时，请用通知里的申诉链接。'],
          ],
        },
      },
      { title: '会员还没到期就中断了，能申请质保吗？', paragraphs: [
        '如果买的是标明支持质保的自有账号 Plus / Pro 充值套餐，请先查看原订单的充值成功时间。自那时起 30 天内，因非用户原因导致订阅中断，可以从原订单联系客服核查。请告诉客服什么时候发现会员失效，以及当时显示了什么提示。',
        '封号不在质保范围内。收到停用通知，请向 OpenAI 申诉。其他不适用质保的情况见下方的售后说明。',
      ] },
      { title: '没收到通知，还能申诉吗？', paragraphs: [
        '账号已经无法登录，又一直没收到邮件，可以联系 OpenAI 支持。若收到了警告或永久关闭通知，却打不开邮件，可以从下方的官方说明查找相应表单。临时暂停账号的申诉请用暂停通知里的专用链接。',
        '申诉时写明哪项决定需要复核，附上报错原文和发生时间，注明时区。账号能否恢复由 OpenAI 审核，商城客服只能帮你核查订单。',
      ] },
    ],
    sources: [supportedRegionsSource, { title: 'OpenAI 帮助中心 · 账号受限原因与申诉方式', href: 'https://help.openai.com/en/articles/10562188-openai-account-warnings-safety-suspensions-and-closures' }],
  },
  {
    slug: 'invoice', category: 'order', title: '商城订单怎么开发票？公司报销需要哪些凭证？',
    updated: '2026-12-27',
    keywords: '发票 报销 增值税普通发票 普票 专票 开票 公司 抬头 税号 ChatGPT 发票下载 电子收据 Billing Invoices',
    answer: '本站可以开具增值税普通发票，暂不提供增值税专用发票。请从已付款的原订单联系客服申请。能否报销、发票抬头怎么写，建议先问公司财务。',
    nextHelp: 'plus-rmb-price',
    sections: [
      { title: '本站订单如何开票？', paragraphs: ['打开「我的订单」，找到已付款的订单，点「联系客服」。提供订单号，说明要开普通发票，再问清是否需要提供发票抬头和税号，以及什么时候能拿到发票。'] },
      {
        title: '网页账单里找不到这笔钱，去哪里查凭证？',
        paragraphs: ['先看付款记录上的收款方。手机内购的收据不会出现在 ChatGPT 网页账单里。'],
        checklist: {
          columns: ['购买渠道', '去哪里查'],
          rows: [
            ['本站', '从「我的订单」打开原订单，找客服确认开票进度。'],
            ['ChatGPT 官网个人订阅', '在设置里打开 Billing，进入 Invoices，点当月账单旁的 View。更早的记录可点 View all。'],
            ['苹果内购', '用当时付款的 Apple 账户查看购买记录和电子收据。'],
            ['Google Play', '用当时付款的 Google 账号，在「付款和订阅」里查「预算与历史记录」，也可以找确认邮件。'],
          ],
        },
      },
      { title: '拿到收据就能报销吗？', paragraphs: ['向财务确认能否用平台账单或应用商店收据报销。外币订单还要问清按哪天的汇率折算，保留对应月份的账单和付款凭证。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 查看 ChatGPT 历史账单', href: 'https://help.openai.com/en/articles/12356340-finding-past-chatgpt-invoices' },
    ],
  },
  {
    slug: 'renewal-before-expiry', category: 'buying', title: 'ChatGPT 会员还没到期，可以提前续费吗？',
    updated: '2026-12-27',
    keywords: '提前续订 会员没到期 已有订阅 有效订阅 叠加 续费限制 当前订阅尚未到期 暂不可充值 可充值时间 72小时 account_has_subscription',
    answer: '能不能提前续费，要看你选的规格和当前订阅状态。先查原订阅是否还会自动扣款。如果本站订单提示「暂不可充值」，请按页面上的「可充值时间」安排续费。',
    sections: [
      { title: '下次续订日就是到期日吗？', paragraphs: ['打开上次付款的平台，查看订阅详情。「下次续订」表示届时可能继续扣款。关闭自动续费后，再看本期服务哪天结束。官方个人 Plus 目前不支持一次预付多个月，别把新订单的时长直接加到原到期日上。'] },
      { title: '已经付款，原订单提示「当前订阅尚未到期」', paragraphs: [
        '先看账号检测结果。网页订阅可能要等到本期结束。如果原来是通过 iOS 或 Google Play 订阅的，只有页面明确提示时，才需要在到期后再等 72 小时。订单显示的「可充值时间」是北京时间。',
        '到了提示的时间，回原订单查看能否重试，不用再买一份。如果页面写的是「不符合升级条件」，请核对提示中提到的账单地区，即使等到订阅到期，也可能仍无法升级。',
      ] },
    ],
    nextHelp: 'retry-original-order',
    sources: [{ title: 'OpenAI 帮助中心 · Plus 订阅周期', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' }],
    related: '/product/chatgpt',
  },
  {
    slug: 'account-credentials', category: 'account', title: '给自己的 ChatGPT 账号充值，为什么需要 Session？',
    updated: '2026-12-27',
    keywords: '自有账号 直充 Session 登录凭据 密码 验证码 账号安全 充值目标账号 收件邮箱 成品号 接码',
    answer: '在本站给自己的 ChatGPT 账号开通 Plus、Pro 或充值 Codex 点数，都需要提供完整的 Session。Session 是登录凭据，充值服务能用它访问你的账号。',
    sections: [
      { title: '不发密码，别人还能访问我的账号吗？', paragraphs: ['有可能。拿到有效的 Session 后，对方可能看到你的对话和附件。OpenAI 的个人使用条款禁止共享登录凭据或让他人使用你的账号。本站要求提供完整 Session 的流程与这项限制有冲突。建议不要交出凭据，已经付款的用户可从原订单咨询售后。'] },
      { title: '订单上的两个邮箱为什么不一样？', paragraphs: ['下单邮箱用来收通知、找回订单。「连接你的账号」里显示的「充值目标账号」才是本次要充值的账号。如果和你平时登录 ChatGPT 用的账号不一致，请先停下来核对。'] },
      { title: '成品号和接码服务也需要原账号的 Session 吗？', paragraphs: [separateDelivery, '联系客服时，只提供订单号和必要的报错文字。不要把密码、Session 或验证码发到聊天窗口里。'] },
    ],
    nextHelp: 'after-sales',
    sources: [termsSource, accountPolicySource],
  },
  {
    slug: 'session-expired', category: 'account', title: 'ChatGPT Session 已过期或无权访问，怎么办？',
    updated: '2026-12-27',
    keywords: 'Session 已失效 重新获取完整Session后重试 请重新获取完整Session后重试 session无效 凭据失效 核验失败 账号校验失败 JSON 复制不完整 浏览器翻译 空对象 连接账号 session expired access denied',
    answer: '先确认浏览器里还能不能登录原来的 ChatGPT 账号，再看原订单的状态。显示「提交待确认」时，先点「刷新进度」，别换资料重新提交，也不用再付款。',
    sections: [
      { title: '网页上为什么只看到一对大括号？', paragraphs: [
        ['如果页面只显示 ', { code: '{}' }, '，说明没有返回登录资料，可能还没登录，也可能登录已经失效。普通窗口和无痕窗口的登录状态可能不同。'],
        ['从开头的 ', { code: '{' }, ' 到结尾的 ', { code: '}' }, ' 之间有内容，也只能说明它不是空对象，不能据此判断 Session 是否有效。'],
      ] },
      { title: '能登录 ChatGPT，订单为什么还提示失效？', paragraphs: ['你现在能登录，不代表上次提交的资料仍然有效。先用原来的登录方式核对账号。看到「无权访问」时，记下是在哪个页面出现的，别把整段登录资料发给客服排查。'] },
      { title: '已付款的订单怎么处理？', paragraphs: ['如果原订单一直显示「提交待确认」，或提示资料失效却没有重试入口，请从原订单联系客服。提供订单号和提示原文即可。截图时请把 Session 完整遮住。'] },
    ],
    nextHelp: 'account-credentials',
    sources: [termsSource],
  },
  {
    slug: 'save-session', category: 'account', title: '加密保存 Session 有什么用？可以不保存吗？',
    updated: '2026-12-27',
    keywords: '默认勾选 取消勾选 取消保存 不保存 保存多久 保留资料 保存期限 留存 账号资料 数据安全 原资料重试 30天',
    answer: '可以不保存。如果订单页有「加密保存 Session，便于本订单重试」这一项，默认会勾选，你可以在提交前取消勾选。勾选后，系统会为这笔订单保留资料，最长 30 天。',
    sections: [
      { title: '取消勾选会影响这次充值吗？', paragraphs: ['取消保存只影响以后能否用原资料重试。这次充值仍需要 Session，页面上的「我已核对账号，并授权本次充值」是另一项单独的授权。'] },
      { title: '保存后还能用多久？', paragraphs: ['只有保存的 Session 仍然有效，订单也允许重试，页面才会显示「使用原资料重试」。即使还没满 30 天，失效的资料也不能再用。'] },
      { title: '提交后还能取消保存吗？', paragraphs: ['提交前的勾选框不能用来删除已经保存的资料。要核实这笔订单的保存情况，请从原订单联系本站客服，别把 Session 再发一遍。'] },
    ],
    nextHelp: 'account-credentials',
  },
  {
    slug: 'apple-login', category: 'account', title: '用 Apple 登录的 ChatGPT 账号可以充值吗？',
    updated: '2026-12-27',
    keywords: 'Apple ID 苹果登录 隐藏邮箱 隐藏邮件地址 Apple 账户 转发地址 邮箱不一样 账号不同',
    answer: '能否充值取决于账号和所选套餐。用 Apple 登录和通过苹果内购付款是两回事。下单前，请先向客服确认所选规格能否用于你的账号。',
    nextHelp: 'completed-still-free',
    sections: [
      { title: '为什么邮箱看起来不一样？', paragraphs: ['如果你用 Apple 登录 ChatGPT 时选择了隐藏邮箱，账户设置里显示的可能是转发地址，和你平时收邮件的地址不同。'] },
      { title: '换到电脑上怎么找回原账号？', paragraphs: ['在电脑上也选择用 Apple 登录，选当初注册时的 Apple 账户。若页面提示注册新账号，先退出注册流程，再核对手机和电脑上的登录方式。'] },
      { title: '确认要充值的账号', paragraphs: ['把 ChatGPT 账户设置里的邮箱和原订单的「充值目标账号」对照一下。用过隐藏邮箱的，请按转发地址核对，别只看接收订单通知的邮箱。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 用 Apple 登录与隐藏邮箱', href: 'https://help.openai.com/en/articles/7426629-why-cant-i-log-in-to-chatgpt' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'recharge-in-progress', category: 'activation', title: '订单显示「充值中」，还要等多久？',
    updated: '2026-12-27',
    keywords: '到账时间 什么时候到账 刷新进度 等多久 转圈 排队处理中 提交待确认 超时 待人工核实 需要进一步确认',
    answer: '「正在充值」表示订单还在处理，单凭这个状态无法判断还要等几分钟。可以稍后点「刷新进度」。如果订单显示「待人工核实」，请从原订单联系客服，不用再付款。',
    sections: [
      { title: '钱扣了，为什么还没开始充值？', paragraphs: ['如果自有账号的订单还停在「连接你的账号」，说明付款已确认，账号连接还没完成。这个环节涉及 ChatGPT 的登录凭据 Session，先看清账号授权和使用风险。'] },
      { title: '「提交待确认」和「正在充值」有什么区别？', paragraphs: [
        '「提交待确认」表示暂时还不知道充值服务有没有收到这次提交。先刷新进度。如果仍未确认，只核对原提交，不要换资料再试。',
        '看到「排队处理中」或「正在确认充值结果」，说明这笔任务还没结束。保留订单，等页面更新即可。',
      ] },
      { title: '什么时候需要联系客服？', paragraphs: ['看到「待人工核实」或「需要进一步确认」，请把订单号和当前提示告诉客服。如果已经超过商品页注明的处理时间，订单状态却一直没变，也请联系客服核查。'] },
    ],
    nextHelp: 'confirm-recharge',
  },
  {
    slug: 'confirm-recharge', category: 'activation', title: '怎么确认 ChatGPT 会员或 Codex 点数已经到账？',
    updated: '2026-12-27',
    keywords: '怎么确认开通 到账确认 充值结果 查看订阅 查看点数 购买完成 充值已完成 会员有效期 点数余额 Credits',
    answer: '原订单显示「充值已完成」后，登录这笔订单对应的 ChatGPT 账号。买的是 Plus 或 Pro，就查当前套餐和有效期。买的是 Codex 点数，就查「用量」里的点数余额。',
    sections: [
      { title: '开通或续费了会员，在哪里看？', paragraphs: ['在 ChatGPT 网页版切回个人工作区，打开设置，在「账户」（Account）里核对邮箱，再到「账单」（Billing）里查看套餐。续费后套餐名称可能没变，还要看本期结束时间或下次续订日。'] },
      { title: '买的是点数，为什么套餐没变？', paragraphs: ['点数到账不会改变套餐名称。到 ChatGPT 设置里的「用量」查看 Credits，也可以在 Codex 的 Usage & Billing 里查。别把套餐剩余百分比当成点数余额。'] },
      { title: '订单已完成，为什么账号里查不到？', paragraphs: ['如果订单里显示了部分邮箱地址或完成时间，可以用来核对账号和这次充值。确认没看错订单后，仍查不到订阅或点数，请从这笔订单联系客服，不要重新下单。'] },
    ],
    nextHelp: 'completed-still-free',
  },
  {
    slug: 'completed-still-free', category: 'activation', title: '订单已完成，为什么 ChatGPT 还是免费版？',
    updated: '2026-12-27',
    keywords: '显示 Free 仍显示 Free 未生效 会员没显示 已完成没到账 没看到 Plus 充值成功 手机有会员 电脑还是免费版 恢复购买 个人工作区',
    answer: '手机上有 Plus，电脑却显示 Free？先核对两边的账号和工作区。用充值时的账号重新登录后，如果仍是免费版，请从原订单联系客服，不用再买一份。',
    nextHelp: 'is-it-safe',
    sections: [
      { title: '订单里买的是会员还是点数？', paragraphs: ['打开原订单，确认买的是 Plus 或 Pro，而且详情里写着「充值已完成」。如果买的是 Codex 点数，套餐名称不会因此改变。'] },
      { title: '怎么核对两台设备上的账号？', paragraphs: [
        '打开手机上的 ChatGPT，在账户设置里查看登录邮箱。电脑上切回个人工作区，对照账户设置里的邮箱，看两边是否一致。如果当初用 Apple 登录时隐藏了邮箱，电脑上也要用原来的 Apple 账户登录。',
        '核对原订单中的充值账号后，刷新网页或关闭 App 再打开。如果仍是免费版，退出后按原来的方式登录同一个账号。订阅不能直接转给另一个账号。',
      ] },
      { title: '账号没错，仍然看不到会员怎么办？', paragraphs: ['已完成的订单不用重试。请在原订单点「联系客服」，提供订单号，说明哪台设备上看不到会员。如果需要发订阅页截图，先遮住邮箱等个人信息。'] },
      { title: '如果当时是在手机应用里买的', paragraphs: [
        '先查应用商店的当期收据。收据邮箱可能和登录 ChatGPT 的邮箱不同。',
        '通过苹果内购的，请在 iPhone 上登录付款时用的 Apple 账户，再用开通会员时的账号登录 ChatGPT。在应用设置中点「恢复购买」，找不到时进入「账户」查看。',
        '通过 Google Play 购买的，请切换到付款时的 Google 账号，在「付款和订阅」里查订阅状态。交易记录可以在「预算与历史记录」里找。',
      ] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 找回原订阅账号', href: 'https://help.openai.com/en/articles/20001056-troubleshooting-chatgpt-subscription-access-and-account-changes' },
    ],
  },
  {
    slug: 'retry-original-order', category: 'activation', title: '充值未完成，可以在原订单重试吗？',
    updated: '2026-12-27',
    keywords: '充值失败 充值未完成 可重新提交 需重新提交 原订单 原资料 重试 换 Session 再付一次 补发 核对原提交 提交待确认',
    answer: '已付款的订单显示「可重新提交」时，可以回原订单重试，不用再付款。如果显示「提交待确认」，先核对上一次提交的结果，别把它当成充值失败。',
    sections: [
      {
        title: '原订单里的按钮有什么区别？',
        paragraphs: ['先看失败原因。如果提示订阅还没到期，等到页面注明的可充值时间再处理。'],
        checklist: {
          columns: ['页面按钮', '适用情况'],
          rows: [
            ['核对原提交', '先点「刷新进度」。如果还是「提交待确认」，点这个按钮查上一次的结果。'],
            ['使用原资料重试', '上一次充值未成功，已保存的资料仍可用。先核对页面显示的账号。'],
            ['更换 Session 后重试', '订单允许更换资料。有些订单会直接显示表单。Session 是登录凭据，请先了解风险。'],
          ],
        },
      },
      { title: '没有重试按钮怎么办？', paragraphs: ['正在充值时请等结果。已完成的订单不用重试。如果订单正在处理售后、核对退款，或已有退款记录，请先查看售后进度。已关闭或提示「待人工核实」的订单，请联系客服核查。'] },
    ],
    nextHelp: 'session-expired',
  },
  {
    slug: 'codex-reset', category: 'activation', title: 'Codex 额度什么时候重置？为什么还有余额却不能用？',
    updated: '2026-12-27',
    keywords: 'Codex 限额 5 小时 五小时 周限额 周额度 重置时间 恢复 倒计时 还有余额 手动重置 重置次数 点数不足',
    answer: '在 ChatGPT 设置的「用量」里，找到已用完的那项额度，看同一行的重置时间。若五小时额度和周额度都用完了，光等一个倒计时结束还不够。',
    nextHelp: 'codex-api-billing',
    sections: [
      { title: '两项额度都用完了，要等到哪天？', paragraphs: [
        '以启用了共享额度的 Plus 账号为例。假如两项额度都已用完，五小时额度在周二下午四点恢复，周额度在周四上午九点恢复。到周二下午四点，周额度依然是零。如果不用额外点数，也没有手动重置的机会，就得等到周四上午九点。Pro 的共享额度只设周上限。',
        '如果提示里只写了某款模型或工具受限，就查它自己的恢复时间。',
      ] },
      { title: '还有余额，为什么任务停了？', paragraphs: [
        '套餐额度耗尽后，只有支持扣点的任务才能用额外点数继续。先核对账号和工作区，再看剩下的是点数（Credits）还是美元余额（Balance）。美元余额不能直接当点数用。',
        '加购点数解决不了文件上传限制，也不能开通没有权限的模型。用 API 密钥登录时，要到开发者平台查对应项目的用量和预算。',
      ] },
      { title: '可以手动重置吗？', paragraphs: [
        '部分账号会收到额外的重置机会。在 Codex 桌面端打开 Settings → Usage & billing，或到网页版的用量设置里查看。手机应用暂不支持手动重置。',
        '先看这次能重置哪些额度。通常要等到其中一项额度低于 80% 才能重置。在重置机会到期前的最后 48 小时，只要有一项剩余额度低于 100% 就能用。重置后记得查看下次恢复时间。',
      ] },
      { title: '过了重置时间，怎么还不能用？', paragraphs: ['刷新页面，看看提示有没有变。涉及工作区权限或预算，请管理员核对。若仍提示同一项额度已用完，联系官方支持时附上提示原文，写明预计恢复时间和实际重试时间，两处都注明时区。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 套餐用量与点数', href: 'https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business' },
      proPlansSource,
      sharedUsageSource,
      { title: 'OpenAI 帮助中心 · Codex 重置机会和使用条件', href: 'https://help.openai.com/en/articles/20001498-how-resets-work-in-codex' },
    ],
  },
  {
    slug: 'codex-top-up-or-upgrade', category: 'buying', title: 'Codex 额度用完了，应该等恢复、买点数还是升 Pro？',
    updated: '2026-12-27',
    keywords: 'Codex Credits 加购 补点 升级 Pro 额度不够用 买点数还是升级 补点划算吗',
    answer: '如果等额度恢复还来得及交稿，就不用急着买点数。今天必须做完的话，先查这项任务能不能用点数继续。要是每月都得补点，再算算升 Pro 是否划算。',
    nextHelp: 'codex-credits',
    sections: [
      {
        title: '先看页面提示',
        paragraphs: ['在触发限制的账号和工作区里打开「用量」。同时看到多个限制时，逐项核对。'],
        checklist: {
          columns: ['你看到的提示', '先做这一步'],
          rows: [
            ['短时额度耗尽', '对照恢复时间和交付时间，再看本周还剩多少额度。'],
            ['本周用量已满', '查周额度恢复日期。只恢复了五小时额度，任务仍可能无法继续。'],
            ['可以使用额外点数', '查余额和扣点记录，按剩余工作估算缺口。'],
            ['工作区限制或无权使用模型', '先找管理员核对权限和预算，补个人点数未必能解决。'],
          ],
        },
      },
      { title: '一次买的点数分几个月用，怎么算？', paragraphs: [
        '比如月初还剩 200 点，月中买了 1,000 点，月底还剩 800 点。如果期间没有赠送、过期或退款的点数，这个月就用掉了 400 点。每点价格一样的话，用单价乘以 400 就是当月的点数费。',
        '把这 400 点的费用加上原套餐的月费，再跟升级后的开销比较。假如升到 Pro 后每月还得额外用 100 点，就用 Pro 月费加上 100 点的费用来算。',
      ] },
      { title: '赶工时买了点数，还要算停工损失吗？', paragraphs: ['比如你周末买了点数，按时交了稿，收入也没受影响。算这次赶工的额外开销时，记下点数费就够了。'] },
      { title: '补了点数，任务怎么还跑不了？', paragraphs: ['回到原订单查看处理进度，再确认使用中的账号、余额和最新错误提示。若余额已经增加却仍无法使用，先核对限制类型，避免连续下单。'] },
    ],
    sources: [{ title: 'OpenAI 开发者文档 · Codex 套餐和用量', href: 'https://developers.openai.com/codex/pricing/' }],
    related: '/product/codex-credits',
  },
  {
    slug: 'seller-check', category: 'buying', title: '选择 ChatGPT 代充服务前，要向商家确认哪些信息？',
    updated: '2026-12-27',
    keywords: '代充靠谱吗 选平台 代充商家 报价单 凭证 收款方 售后保障 原号续费 支持地区 地区限制 中国大陆 国内开通 支付宝',
    answer: '先查实际使用地点是否在 OpenAI 支持地区内。再问清会员开在哪个账号、谁收款、出了问题找谁。商家答复和商品页对不上时，先别付款。',
    nextHelp: 'order-recovery',
    sections: [
      { title: '先看账号和使用地区', paragraphs: ['想保留原来的对话，先确认商家提供的是原号充值。商家给你另一个账号，或邀请你加入工作区，都不代表原账号已经续费。', purchaseGuidance.region] },
      {
        title: '付款前，向商家问清这四件事',
        paragraphs: ['可以把下面的问题发给商家，保留对方的答复和当时的商品说明。'],
        checklist: {
          columns: ['核对项目', '可以直接问'],
          rows: [
            ['账号和期限', '会员会开在我现在用的账号上吗？在哪儿看生效日和到期日？'],
            ['付款和续订', '这次付给谁，一共多少钱？下期会自动扣款吗？'],
            ['凭证和报销', '谁能开票？发票能写什么抬头和商品名称？'],
            ['未到账处理', '订单已完成，账号却还是免费版，去哪儿申请核查？在哪儿看结果？'],
          ],
        },
      },
      { title: '关闭付款页后还能找到这笔订单吗？', paragraphs: ['下单前先找一下商店的查单入口。要用邮箱找回订单，就留一个自己能正常收信的地址。'] },
    ],
    sources: [
      supportedRegionsSource,
      { title: 'OpenAI 帮助中心 · 订阅与账号归属', href: 'https://help.openai.com/en/articles/20001056-troubleshooting-chatgpt-subscription-access-and-account-changes' },
    ],
  },
  {
    slug: 'plus-rmb-price', category: 'buying', title: 'ChatGPT Plus 每月实际花了多少人民币？',
    updated: '2026-12-27',
    keywords: 'Plus 价格 人民币 汇率 多少钱 月费 美元 手续费 含税 银行入账 比上个月贵 余额抵扣',
    answer: '在美国，ChatGPT Plus 网页订阅的月费是 20 美元。用银行卡付外币时，实际花了多少人民币，要看银行最终入账金额和另收的手续费。在本站购买，直接查订单里的实付金额。',
    nextHelp: 'duplicate-subscription',
    sections: [
      {
        title: '从付款记录找到这一期的金额',
        paragraphs: ['先查收款方和服务周期，再打开相应的账单。'],
        checklist: {
          columns: ['购买渠道', '核对入口和金额'],
          rows: [
            ['ChatGPT 网页', '在设置的账单页确认币种和含税合计。外币交易再看银行最终入账。'],
            ['iPhone 内购', '本期实付金额看 Apple 收据。下次续费要付多少，查「订阅」里的 ChatGPT。'],
            ['Google Play', '打开「付款和订阅」，对照当月订单和下次续订金额，看看优惠是否已到期。'],
            ['本站', '打开「我的订单」核对商品、规格和实付。历史报价不能代替订单凭证。'],
          ],
        },
      },
      { title: '收据和银行卡扣款要相加吗？', paragraphs: [
        '不用。收据和银行流水记的是同一笔付款。税款或手续费已经算进入账金额的，就别再加一遍。',
        '如果在官网用了美元余额抵扣，银行卡扣款就可能比账单总额少。想知道这期订阅费是多少，把抵扣额和银行卡实付额换算成同一币种再相加。只想知道本次刷卡花了多少钱，看银行流水就行。',
      ] },
      { title: '同一个套餐，为什么这个月更贵？', paragraphs: ['先对比两期收据的币种和换汇前的含税总额。外币金额没变，查银行的换汇记录和手续费。收据金额变了，再看首期优惠是否到期、套餐有没有变更、税款是否调整。'] },
      { title: '一个月扣了两次钱怎么办？', paragraphs: ['对照两张收据上的账号、收款方和服务起止日期。如果订阅时间重叠，先查原订阅是否仍在自动续费，再联系收款方核实。'] },
    ],
    sources: [
      balanceSource,
      { title: 'OpenAI 帮助中心 · Plus 定价', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' },
      { title: 'OpenAI 帮助中心 · 多币种计费', href: 'https://help.openai.com/en/articles/10421635-multicurrency-billing' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'payment-declined', category: 'order', title: 'ChatGPT 官网付款被拒，银行卡却有扣款记录，还要再付吗？',
    updated: '2026-12-27',
    keywords: '银行卡 信用卡 支付失败 付款被拒 拒付 3D Secure 验证 未入账 待处理 已扣款 没有收据 扣了钱 授权请求',
    answer: '先别重复付款。如果交易显示「待处理」，请向发卡行确认是否已正式扣款。如果已经入账却没收到收据，请先查 ChatGPT 账号里的订阅和账单，再联系收款方核实。',
    nextHelp: 'completed-still-free',
    sections: [
      { title: '问银行时要提供哪些信息？', paragraphs: [
        '把交易时间、币种和金额告诉发卡行，问银行有没有收到授权请求。银行查不到记录时，单凭网页提示还不能断定是银行拒绝了付款。',
        '如果银行拒绝了交易，问清原因，确认这张卡能否用于线上定期扣款。重试前，先确认上次付款没有成功。还要核对所在地和发卡地区是否都在支持范围内，检查卡片有效期、可用额度、账单地址和邮编。',
      ] },
      { title: '结账页要求 3D Secure 验证', paragraphs: ['保留原结账页，检查浏览器有没有拦截验证窗口。在银行 App 里核对收款方和金额，按提示完成验证后再回结账页看结果。别把验证码发给客服。'] },
      { title: '已经扣了钱，去哪里查？', paragraphs: [
        '如果是在官网订的个人会员，切回 ChatGPT 个人工作区，打开设置里的「账单」（Billing）。苹果或 Google Play 内购请查对应商店的购买记录。本站订单请回「我的订单」查进度，无需再去官网付款。',
        '联系客服时，说明付款在哪一步出了问题，附上报错原文和大致时间，注明时区。手机和网页都试过的话，把两次的情况分开写。',
      ] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 信用卡被拒', href: 'https://help.openai.com/en/articles/7232916-why-was-my-credit-card-declined' },
      supportedRegionsSource,
    ],
  },
  {
    slug: 'plus-to-pro', category: 'order', title: 'Plus 升级 Pro，剩余天数能抵多少钱？',
    updated: '2026-12-27',
    keywords: 'Plus 升 Pro 差价 补差 抵扣 退款 剩余天数 扣款日 整月差价 升级当天费用',
    answer: '看原付款平台的升级确认页。先找旧套餐的抵扣金额，再看这次要付多少、哪天生效、下次什么时候扣款。只看两档月费的差额，算不出今天要补多少钱。',
    nextHelp: 'renewal-before-expiry',
    sections: [
      { title: '先找原订阅', paragraphs: ['用当初开通会员的账号登录 ChatGPT，在设置里打开「我的套餐」。如果是通过 Apple 或 Google Play 订阅的，请回原商店查看订阅状态和下次扣款时间。'] },
      {
        title: '确认付款前逐行核对',
        paragraphs: ['先记下原套餐的续订日，再对照变更确认页。不同平台显示的项目可能不同。'],
        checklist: {
          columns: ['页面字段', '如何判断'],
          rows: [
            ['生效时间', '看写的是立即生效还是下期生效。新套餐生效的日期可能和原续订日不同。'],
            ['旧套餐抵扣', '只记录明确列出的抵扣金额。没有显示时，向原平台确认。'],
            ['本次应付', '看含税合计。页面已经扣除的金额，自己算账时别再减一次。'],
            ['下次续费', '记下日期、币种和金额，看近期是否还有另一笔自动扣款。'],
          ],
        },
      },
      { title: '为什么不能直接用两档月费相减？', paragraphs: ['以美国网页版为例，Plus 每月 20 美元，Pro 100 每月 100 美元。两者每月相差 80 美元。月中升级时，Plus 剩下的天数能抵多少钱，要看付款平台怎么结算。本站订单请另查所选规格的价格和续费条件。'] },
      { title: '只看到新套餐月价怎么办？', paragraphs: ['没看到这次要付的总额，先别确认。打算换个平台购买，先查清旧订阅是否还会自动续费，再看自己的账号是否符合新订单的条件。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · ChatGPT Plus 月费', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' },
      proPlansSource,
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'codex-api-billing', category: 'order', title: '买了 Codex 点数，为什么还会收到 API 账单？',
    updated: '2026-12-27',
    keywords: 'Codex CLI 终端 API Key 密钥 API账单 额外扣费 重复收费 API费用 API赠额 Pro 赠送额度 订阅抵扣',
    answer: '用 ChatGPT 账号登录 Codex，可以用套餐额度或加购的点数。用 API 密钥登录 Codex，开发者平台会向密钥所属的组织计费，这笔费用不能用 Codex 点数抵扣。',
    sections: [
      {
        title: '怎么查这笔费用是哪个任务产生的？',
        paragraphs: ['如果你在终端里用 Codex CLI，先确认启动时选了哪种登录方式。即使用同一个邮箱注册，订阅和 API 也要分开查账。'],
        checklist: {
          columns: ['使用方式', '到哪里查'],
          rows: [
            ['用 ChatGPT 账号登录 Codex', '打开 ChatGPT 设置里的「用量」，核对套餐剩余额度和点数消耗。'],
            ['用 API 密钥登录 Codex', '到开发者平台查看密钥所属的组织和项目，核对用量和 API 费用。'],
            ['用脚本调用 API', '在开发者平台选择运行脚本时用的项目，核对任务时间和请求记录。'],
          ],
        },
      },
      { title: '账单上的时间对不上怎么办？', paragraphs: ['在 API 平台的 Analytics 下打开 Usage，选中对应项目。这里的时间按协调世界时（UTC）显示。先把本地日志换算成同一时区，再核对午夜前后的记录。最近的用量可能稍后才显示。'] },
      { title: '订阅送的 API 赠额可以抵扣吗？', paragraphs: [
        '用密钥登录 Codex 产生的费用不能用这笔赠额抵扣。普通脚本调用 Responses API 时，记在关联组织名下的费用可以用已激活的赠额抵扣。',
        '符合条件的 Pro 订户和部分 Business 工作区付费满七天后可以申领，Plus 和免费试用不在范围内。个人订阅由本人申领，Business 则由工作区所有者申领。',
        '申领前请核对接收赠额的 API 组织。你必须是该组织的所有者，有权管理账单。ChatGPT 账号和 API 账号也要使用同一邮箱。激活后，在组织账单的 Credit grants 里可以查看金额和到期日。',
      ] },
      { title: '请人帮忙查账，哪些信息可以发？', paragraphs: ['请提供项目名、必要的请求编号和发生时间。别把 API 密钥或带有密钥的日志发给别人。要查本站购买的点数是否到账，请回原订单查看进度，再核对充值账号里的点数余额。'] },
    ],
    nextHelp: 'confirm-recharge',
    sources: [
      { title: 'OpenAI 使用指南 · Codex 登录方式与计费', href: 'https://learn.chatgpt.com/docs/auth' },
      { title: 'OpenAI 帮助中心 · API 用量和费用', href: 'https://help.openai.com/en/articles/10478918-reviewing-api-usage-and-costs' },
      { title: 'OpenAI 帮助中心 · 订阅赠额的领取条件和抵扣范围', href: 'https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions' },
    ],
  },
  {
    slug: 'duplicate-subscription', category: 'order', title: '苹果内购改网页续费，怎么避免 ChatGPT 重复扣款？',
    updated: '2026-12-27',
    keywords: '苹果 Apple App Store iOS 网页 重复订阅 扣了两次 自动续费 取消订阅 续费失败 补扣 退款',
    answer: '如果只是换到电脑上用，登录原来的 ChatGPT 账号就行。想改在网页上续费，先取消苹果订阅，等这期会员到期后再去网页查看。',
    nextHelp: 'after-sales',
    sections: [
      { title: '怎样确认苹果已经取消续订？', paragraphs: ['在 iPhone「设置」里点自己的名字，打开「订阅」，选中 ChatGPT，点「取消订阅」并确认。按 Apple 的说明，如果没有取消按钮，或到期提示显示为红色，表示订阅已经取消。卸载应用不会取消订阅。'] },
      { title: '苹果扣款失败，能马上改到网页上买吗？', paragraphs: [
        '先查苹果的订阅状态。即使 ChatGPT 暂时显示免费版，更新银行卡后，苹果仍可能补扣原来的续费款。此时如果又在网页开通，就可能同时有两份订阅。',
        '原订阅到期后，用同一个 ChatGPT 账号登录网页版，查看账单和套餐。网页已有有效订阅时，核对起止日期即可，不用再买。',
      ] },
      { title: '已经扣了两次，找谁处理？', paragraphs: [
        '对照两张收据上的收款方、订阅账号、商品和服务期限。如果确认同时订了两份，选定要保留的那份，再到另一个平台关闭自动续费。',
        '要退回多扣的那一笔，请向收据上的收款方申请退款。苹果内购找 Apple，网页订阅找 OpenAI。申请能否通过，要看平台的审核结果。',
      ] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 避免跨平台重复扣费', href: 'https://help.openai.com/en/articles/20001043-how-do-i-avoid-being-charged-twice-if-i-subscribe-to-chatgpt-on-ios-android-and-the-web' },
      { title: 'Apple 支持 · 取消订阅', href: 'https://support.apple.com/zh-cn/118428' },
      { title: 'Apple 支持 · 申请退款', href: 'https://support.apple.com/en-us/118223' },
      { title: 'OpenAI 帮助中心 · 申请订阅退款', href: 'https://help.openai.com/en/articles/7232895-how-do-i-request-a-refund-for-my-chatgpt-subscription' },
    ],
  },
]
