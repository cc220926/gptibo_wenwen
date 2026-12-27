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
const proPlansSource = { title: 'OpenAI 帮助中心 · ChatGPT Pro 档位', href: 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers' }
const sharedUsageSource = { title: 'OpenAI 帮助中心 · ChatGPT 和 Codex 的共享额度', href: 'https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits' }

export const publicArticles: readonly PublicArticle[] = [
  {
    slug: 'recharge-or-account', category: 'buying', title: 'ChatGPT 充值和成品账号有什么区别？',
    updated: '2026-12-27',
    answer: '充值会在你自己的 ChatGPT 账号上开通或续费订阅。ChatGPT Plus 成品号是另一个账号，由客服人工发货，原账号的聊天记录不会转入新账号。',
    sources: [{ title: 'OpenAI 帮助中心 · 个人账号与多设备使用', href: 'https://help.openai.com/en/articles/10471989-openai-account-sharing-policy' }],
    sections: [
      { title: '继续使用自己的账号', paragraphs: ['选择 ChatGPT 订阅并确认套餐。付款确认后，原订单会显示「连接你的账号」。充值完成后可在同一账号查看订阅。'] },
      { title: '购买成品账号', paragraphs: ['如果商店展示了 ChatGPT Plus 成品号，请先查看商品页报价，再联系客服购买。付款前请与客服确认交付时间、账号使用条件和售后范围。'] },
      { title: '下单前核对', paragraphs: ['核对商品、规格、最终金额以及售后范围。本站提供独立服务，品牌名称用于识别商品，不表示获得品牌方授权或背书。'] },
      { title: '换手机或换电脑，需要再买一份吗', paragraphs: ['先在能看到会员的设备上查看 ChatGPT 账号，再用同一个账号登录新设备。本人可以跨设备使用，个人账号仅限创建者本人使用。若两台设备登录了不同账号，会员不会随设备切换而转移。'] },
    ], related: '/product/chatgpt',
  },
  {
    slug: 'codex-credits', category: 'buying', title: 'Codex 点数、订阅和接码有什么区别？',
    updated: '2026-12-27',
    keywords: 'Codex 点数 250 500 额度 用量 价格 一次性 订阅 接码 任务次数 500点能用多久 余额没变 美元余额 Balance Credits 充值点数',
    answer: '订阅包含一定的 Codex 用量。套餐额度用完后，部分任务可以用额外点数继续。短信接码不会增加额度。选 250 点还是 500 点，要看下次重置前还缺多少点。',
    nextHelp: 'codex-reset',
    sections: [
      { title: '先在当前账号查三项数字', paragraphs: ['打开 ChatGPT「设置」里的「用量」，分别看套餐剩余额度、重置时间和额外点数。套餐百分比不能直接折算成点数。若要查以往的消耗，打开 Codex 桌面端的「设置 → 用量与账单 → 分析」，查看点数历史。'] },
      {
        title: '250 点还是 500 点',
        paragraphs: ['只算重置前必须完成、确实会扣点的任务。用相似任务的历史消耗估算总点数，再减去当前可用余额。'],
        checklist: {
          columns: ['预计缺口', '接下来怎么做'],
          rows: [
            ['没有缺口', '先用现有余额。任务能等到重置时，可以暂缓购买。'],
            ['1 至 250 点', '确认当前功能可使用额外点数，再核对一份 250 点的价格。'],
            ['251 至 500 点', '比较一份 500 点和两份 250 点的总价。分次补充前先核对购买条件。'],
            ['超过 500 点', '区分临时赶工和每周固定用量，再比较整月补点支出与升级费用。'],
          ],
        },
      },
      { title: '500 点能用多久？', paragraphs: [
        '假设每周做 20 次小改动，每次用 2 点，另有 8 轮调试，每轮用 18 点。一周共用 184 点，500 点用两周后还剩 132 点。',
        '这只是个例子。想知道自己的任务一次要用多少点，可以等开始扣点后，单独跑一项常做的任务，记下模型和前后余额。几项任务一起跑，就很难分清各自用了多少点。',
      ] },
      { title: '为什么账户里有钱，点数却没增加？', paragraphs: ['Balance 显示美元余额，Credits 才是用量点数。往美元账户里充钱不会自动增加点数。要核对点数是否到账，先确认原订单显示充值完成，再到同一个账号的用量页查点数。'] },
      { title: '接码服务如何购买', paragraphs: ['如果接码商品页提示本站缺货，可按页面提示前往外站。价格、交付和售后以外站为准。已有的站内接码订单仍可在「我的订单」查看。'] },
      { title: '下单前核对什么？', paragraphs: ['在平时使用 Codex 的账号里核对当前套餐和余额，再到商品页确认账号适用条件、规格和售后范围。点数直充需要这个账号的完整 Session。付款后从原订单查看进度，到账后回到同一账号核对余额。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 个人套餐如何使用点数', href: 'https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans' },
      { title: 'OpenAI 帮助中心 · ChatGPT 账户余额的用途', href: 'https://help.openai.com/en/articles/20001508-using-your-chatgpt-balance' },
    ],
    related: '/product/codex-credits',
  },
  {
    slug: 'after-payment', category: 'order', title: '付款后还需要完成哪些步骤？',
    updated: '2026-12-17',
    keywords: '已付钱 已付款 没到账 付款后没开通 等待充值 处理中',
    answer: '站内付款确认后，回到「我的订单」打开这笔订单。给自己的 ChatGPT 账号充 Plus、Pro 或 Codex 点数，需要在「连接你的账号」核对账号并提交完整 Session。人工发货的商品请与客服确认交付进度。',
    sections: [
      { title: '查看原订单', paragraphs: ['进入“我的订单”，找到对应订单并查看最新状态。若页面暂未更新，先刷新订单进度；请求超时本身不能证明付款或交付失败。'] },
      { title: '查看交付资料', paragraphs: ['通过客服购买的 ChatGPT Plus 成品号由客服人工发货。历史订单中的成品号或接码 CDK，仍可按原订单说明在「我的订单」或下单邮箱查看。', '在外站购买接码服务后，请到对应网站查询订单或申请售后。'] },
      { title: '不要重复提交', paragraphs: ['遇到处理中或网络超时，先核对原订单，再按订单提供的操作继续。不要因为页面没有立即更新就重复购买。'] },
    ],
  },
  {
    slug: 'order-recovery', category: 'order', title: '关闭页面后如何找回订单？',
    keywords: '查单 查订单 找不到订单 付款后找不到订单 支付页面关了 订单丢了',
    answer: '先使用下单时的浏览器进入“我的订单”。如果换了设备或浏览器，可在订单页使用下单邮箱验证找回；该功能是否可用以页面提示为准。',
    sections: [
      { title: '原浏览器查询', paragraphs: ['保留下单浏览器的 Cookie，打开“我的订单”查看已有记录。不要先清理浏览器数据，以免丢失当前设备的订单访问凭据。'] },
      { title: '下单邮箱验证', paragraphs: ['在“我的订单”打开邮箱找回入口，填写下单邮箱，接收验证码并完成验证。邮件服务未启用或暂不可用时，页面会显示说明。', '验证码只用于本站的验证步骤，不要在聊天、评价截图或公开内容中展示。'] },
      { title: '仍找不到订单', paragraphs: ['核对邮箱是否与下单时一致。保留订单号和付款记录，通过原商店的联系支持入口说明问题；请勿发送账号密码或 Session。'] },
    ],
  },
  {
    slug: 'after-sales', category: 'support', title: '如何申请售后，退款范围如何确认？',
    updated: '2026-12-27',
    keywords: '申请售后 退款进度 退款金额 退款到账 订阅质保 取消续费 截图 隐私 打码',
    answer: '打开「我的订单」，找到这笔订单，查看购买须知和售后入口。能不能退、能退多少，以订单页为准。提交申请后，记得回原订单查看审核结果和退款进度。',
    sections: [
      { title: '本站订单怎么查退款进度？', paragraphs: ['申请后，回到原订单就能查看处理方式、服务状态和下一步要做什么。退款进度和到账时间以订单提示为准。如果商品不支持售后质保，订单里也会注明。'] },
      { title: 'ChatGPT 订阅的质保范围', paragraphs: [purchaseGuidance.warranty] },
      { title: '发截图给客服前，要遮住什么？', paragraphs: ['请写清楚哪一步出了问题，保留报错原文和发生时间。需要附图时，遮住邮箱、头像和无关订单，别漏掉画面边缘的通知和邮件标题。不要在说明或截图里提供密码、Session、验证码、完整卡密或银行卡号。'] },
      { title: '在其他平台取消了续费，已扣的钱会自动退吗？', paragraphs: ['关闭自动续费是为了停止下次扣款。想退回已扣的费用，还要另外申请。苹果内购向 Apple 申请，ChatGPT 官网和 Google Play 的订阅请联系 OpenAI。各平台的退款条件和处理时间不适用于本站订单。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 申请订阅退款', href: 'https://help.openai.com/en/articles/7232895-how-do-i-request-a-refund-for-my-chatgpt-subscription' },
      { title: 'Apple 支持 · 申请退款', href: 'https://support.apple.com/en-us/118223' },
    ],
  },
  {
    slug: 'open-plus-in-china', category: 'buying', title: '国内怎么开通 ChatGPT Plus？不用信用卡可以吗？',
    answer: '可以。在本站用支付宝付款，Plus 会员开在你自己的 ChatGPT 账号上，不需要海外信用卡，也不需要把账号密码交给任何人。实时价格见 ChatGPT 商品页。',
    keywords: '国内开通 没有信用卡 支付宝 国内怎么买 Plus 国内订阅 大陆购买',
    sections: [
      { title: '为什么自己开通比较难', paragraphs: ['ChatGPT Plus 官方价格为每月 20 美元，只能用海外信用卡、Apple 或 Google Play 付款，不支持支付宝和微信。国内发行的银行卡经常被拒。'] },
      { title: '在本站开通的步骤', paragraphs: ['1. 在 ChatGPT 商品页选择 Plus，核对购买须知，填写可以正常收信的邮箱，用支付宝付款。', '2. 付款后回到原订单，按页面指引获取并提交要充值账号的完整 Session。不需要提供密码或短信验证码。', '3. 在原订单查看进度。显示完成后，刷新 ChatGPT 即可看到 Plus 会员。多数订单 3 分钟内完成。'] },
      { title: '下单前确认', paragraphs: ['如果账号当前还有未到期的订阅，充值可能失败，原订单会提示”当前订阅尚未到期”。请先在 ChatGPT 的”设置 → 我的套餐”里查看当前套餐和到期时间。还没有 ChatGPT 账号的，可以先在 chatgpt.com 免费注册。'] },
    ], related: '/product/chatgpt',
  },
  {
    slug: 'plus-vs-pro', category: 'buying', title: 'ChatGPT Plus 和 Pro 有什么区别，该怎么选？',
    updated: '2026-12-27',
    answer: '平时用 ChatGPT 写作、学习，偶尔写点代码，Plus 通常就够了。如果经常用完五小时额度，周额度却还剩不少，可以考虑 Pro。Pro 的共享额度只按周设限。',
    keywords: 'Plus Pro 区别 Pro 100 Pro 200 Pro 500 5x 10x 20x 25x 额度 价格 选套餐 深度研究 找不到入口 Codex Cloud 云端任务 文件上传 周额度',
    nextHelp: 'pro-200-ultrafast',
    sections: [
      { title: '先看最近一周的使用量', paragraphs: [
        '打开 ChatGPT 设置里的「用量」。如果你的 Plus 账号已和 Codex 共用额度，五小时额度和周额度都得有剩余。三档 Pro 的共享额度都只设周上限，个别工具仍可能另有限制。',
        '比如，文档传不上去时，先看提示。文件太大或存储空间已满，即使增加上传次数也没用。',
      ] },
      { title: '三档 Pro 怎么选？', paragraphs: [
        'Pro 100、Pro 200、Pro 500 的周额度依次增加。如果你只在集中审查代码时碰到五小时上限，可以先看 Pro 100。要是每周都得停下来等额度恢复，再比较高一档的费用。',
        '本站的 Pro 5×、Pro 10×、Pro 25× 分别对应官方的 Pro 100、Pro 200、Pro 500。规格中的倍数不能换算成固定的消息条数。',
      ] },
      { title: '找不到深度研究或 Codex Cloud，升级有用吗？', paragraphs: [
        '先点输入框里的加号，找「深度研究」。如果没看到，试试切到 Instant 后再打开菜单。如果界面上还有 Chat 和 Work 两个标签，请到 Chat 里找。能否使用还取决于所在地区和工作区权限，单独调高推理强度不会启动深度研究。',
        '本地能用 Codex，未必就能在云端跑任务。Codex Cloud 正逐步向符合条件的 Plus 账号开放。请用 ChatGPT 账号登录，核对当前工作区是否允许云端任务。只用 API 密钥登录无法启动云端任务。',
      ] },
      { title: '下单前看价格和当前订阅', paragraphs: ['本站人民币价格、可售状态和适用条件以商品页显示为准。已有订阅时，先在自己的账号里查看当前套餐和到期时间，再核对所选规格是否支持新开或续费。'] },
      { title: '从低一档换到高一档，怎样算差价？', paragraphs: ['先按相同的计费周期比较两档报价。假如升级能省下几个小时的等待时间，用月费差价除以每月省下的小时数，就知道少等一小时要多花多少钱。升级当天要补多少，另看付款确认页。'] },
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
    answer: '在 ChatGPT 里，Pro 200 用户需要选中 GPT-6.2 Sol Work 才能开启 Ultrafast。默认的 GPT-6.2 Sol 没有这个选项。选模型时，留意名称末尾的 Work。',
    sections: [
      { title: '在哪儿打开超快模式？', paragraphs: [
        '在网页版或桌面应用里，点输入框旁的模型名称，展开滑杆上方的列表。在旧版模型里选中 GPT-6.2 Sol Work，再点闪电按钮，查看有没有 Ultrafast。',
        '在 Codex 里，对应的模型恰好叫 GPT-6.2 Sol。照着教程操作时，先看截图用的是 Codex 还是 ChatGPT。',
      ] },
      { title: '已经把滑杆拉到 Pro，为什么速度没变？', paragraphs: ['订阅页上的 Pro 是套餐名。如果你的界面已合并 Chat 和 Work，先看滑杆上方的名称。这里显示 Default 时，滑杆上的 Pro 指 GPT-6.3 Astra 的最高推理级别。点闪电按钮才能调输出速度，这款模型最快只能选 Fast。'] },
      { title: '加购点数能开通吗？', paragraphs: ['不能。点数用来补充用量，不能给其他模型开通超快模式。要是你已选对模型却仍看不到选项，先在个人工作区核对当前套餐，再把模型全名和能选的速度记下来，方便向官方支持说明情况。'] },
    ],
    nextHelp: 'codex-reset',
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
    nextHelp: 'completed-still-free',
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
            ['收到警告或停用通知', '看清邮件写的是警告、临时暂停还是永久关闭，再找到这项决定对应的申诉入口。'],
          ],
        },
      },
      { title: '会员提前消失，怎么申请核查？', paragraphs: ['核对原订单里的充值账号和现在登录的账号。确认一致后，从原订单联系客服，说明什么时候发现订阅中断。请遮住截图里的 Session 和验证码。', subscriptionWarranty] },
      { title: '没收到通知，还能申诉吗？', paragraphs: [
        '如果能打开通知，请用对应邮件里的链接申诉。打不开警告或永久关闭通知时，可以从下方的官方说明查找相应表单。若已经无法登录，一直没收到通知，请联系 OpenAI 支持。',
        '申诉时写明哪项决定需要复核，附上报错原文和发生时间，注明时区。账号能否恢复由 OpenAI 审核，商城客服只能帮你核查订单。',
      ] },
    ],
    sources: [supportedRegionsSource, { title: 'OpenAI 帮助中心 · 账号受限原因与申诉方式', href: 'https://help.openai.com/en/articles/10562188-openai-account-warnings-safety-suspensions-and-closures' }],
  },
  {
    slug: 'invoice', category: 'order', title: '可以开发票吗？公司能报销吗？',
    updated: '2026-12-27',
    keywords: '发票 报销 增值税普通发票 普票 专票 开票 公司 抬头 税号 ChatGPT 发票下载 电子收据 Billing Invoices',
    answer: '本站可以开具增值税普通发票，暂不提供增值税专用发票。请从已付款的原订单联系客服申请。能否报销、发票抬头怎么写，建议先问公司财务。',
    nextHelp: 'plus-rmb-price',
    sections: [
      { title: '本站订单如何开票？', paragraphs: ['在「我的订单」里打开已付款的订单，点「联系客服」，提供订单号，说明需要开具增值税普通发票。请和客服确认开票方式、开具时间，以及需要提供的发票抬头、税号等信息。'] },
      {
        title: '网页账单里找不到这笔钱，去哪里查凭证？',
        paragraphs: ['先看付款记录上的收款方。手机内购的收据要到对应的应用商店查，在 ChatGPT 网页账单里找不到。'],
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
      { title: '公司报销需要哪些材料？', paragraphs: ['向财务确认能否用平台账单或应用商店收据报销。外币订单还要问清按哪天的汇率折算，保留对应月份的账单和付款凭证。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 查看 ChatGPT 历史账单', href: 'https://help.openai.com/en/articles/12356340-finding-past-chatgpt-invoices' },
    ],
  },
  {
    slug: 'renewal-before-expiry', category: 'buying', title: '现在的会员还没到期，可以续费吗？',
    updated: '2026-12-27',
    answer: '先查看 ChatGPT 当前套餐和到期时间，再核对所选规格的续费条件。不同规格的限制可能不同。',
    keywords: '已有订阅 会员没到期 有效订阅 叠加 续费限制 account_has_subscription',
    sources: [{ title: 'OpenAI 帮助中心 · Plus 订阅周期', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' }],
    sections: [
      { title: '购买前确认规格', paragraphs: ['在 ChatGPT 核对订阅状态，再看本站商品说明中的新开或续费条件。如果不确定该规格能否用于当前账号，从原商店联系支持确认。'] },
      { title: '已付款，原订单提示订阅仍有效', paragraphs: ['先查看原订单显示的原因和可用操作。若订单允许重试，到满足条件时再回原订单继续。'] },
      { title: '续订日和到期日怎么区分', paragraphs: ['回到上次付款的平台查看订阅详情。写着下次续订日期时，先确认原渠道是否还会扣款。已取消并显示到期日时，查看当期结束时间。官方个人 Plus 目前不支持一次预付多个月，不能直接把新订单的时长加到原到期日上。'] },
    ], related: '/product/chatgpt',
  },
  {
    slug: 'account-credentials', category: 'account', title: '给自己的 ChatGPT 账号充值，为什么需要 Session？',
    updated: '2026-12-17',
    answer: '给自己的 ChatGPT 账号开通或续费 Plus、Pro，或者充值 Codex 点数，都需要这个账号的完整 Session。Session 是 ChatGPT 的登录凭据，充值服务用它访问你指定的账号并办理充值。你不用把登录密码发给客服。',
    keywords: '自有账号 直充 Session 登录凭据 密码 邮箱 客服 充值账号 成品号 接码',
    sections: [
      { title: '怎么确认充到哪个账号？', paragraphs: ['付款确认后，打开原订单的「连接你的账号」。确认充值前，请核对「充值目标账号」显示的邮箱。下单时填写的收件邮箱用来接收订单通知，两者可以不同。'] },
      { title: '买成品号或接码也需要 Session 吗？', paragraphs: [separateDelivery, '请勿向客服或外站发送登录凭据。'] },
    ],
  },
  {
    slug: 'session-expired', category: 'account', title: 'Session 已过期或无权访问，怎么办？',
    answer: '先在 chatgpt.com 退出并重新登录要充值的账号，再按原订单说明获取新的完整 Session。已付款的订单允许重试时，直接在原订单继续，无需再次付款。',
    keywords: '重新获取完整Session后重试 请重新获取完整Session后重试 session无效 凭据失效 核验失败 账号校验失败 JSON 复制不完整 浏览器翻译 连接账号 session expired access denied',
    sections: [
      { title: '1. 重新登录要充值的账号', paragraphs: ['保留原订单页面，在同一个浏览器另开标签页，到 chatgpt.com 退出并重新登录。用原来的登录方式，在 ChatGPT 的账户设置核对账号，尤其是用 Apple 登录或有多个账号时。'] },
      { title: '2. 确认复制了完整的 Session', paragraphs: [
        ['按订单里的「获取 Session 说明」打开获取页。如果只显示 ', { code: '{}' }, '，表示页面返回的是空对象。先确认已在同一浏览器登录，再刷新获取页。'],
        ['复制时，从开头的 ', { code: '{' }, ' 到结尾的 ', { code: '}' }, ' 都要包含。手机上可以用「全选」，保留页面返回的完整内容。'],
        '如果仍提示核验失败，关闭获取页的自动翻译，暂时停用可能改写页面内容的插件，再刷新并重新复制。也可以换个浏览器重新登录并获取，两步都在同一浏览器完成。',
      ] },
      { title: '3. 回原订单按提示重试', paragraphs: ['打开「我的订单」，找到已付款的原订单，进入「连接你的账号」。如果显示「更换 Session 后重试」，先点它打开表单。如果表单已展开，直接粘贴新获取的 Session，核对表单显示的账号，再按页面提示提交。', '如果显示「提交待确认」，先点「刷新进度」。仍待确认时，按提示用原资料核对同一次提交，等订单允许更换资料时再提交新的 Session。'] },
      { title: '4. 这些情况请联系客服', paragraphs: ['重新登录并完整复制后仍报错、已付款却找不到重试入口，或刷新后一直显示提交待确认时，在原订单点「联系客服」。提供订单号和报错文字即可。请把 Session 留在订单表单内，截图中也要遮住登录凭据。'] },
    ],
  },
  {
    slug: 'save-session', category: 'account', title: '加密保存 Session 有什么用？可以取消吗？',
    answer: '如果原订单提供加密保存选项，勾选后可在资料仍有效且订单允许时，用原资料重试同一笔订单。你可以在提交前取消勾选。',
    keywords: '默认勾选 取消保存 不保存 保留资料 保存期限 留存 账号资料 数据安全',
    sections: [
      { title: '保存只用于这笔订单', paragraphs: ['页面出现「加密保存 Session」时，提交前可以自行选择。取消勾选后仍可继续提交；如果之后需要重试，再按订单提示提供资料。'] },
      { title: '保存后资料也可能失效', paragraphs: ['原资料能否继续使用，以订单上显示的状态和按钮为准。如果页面提示资料不可用，请在原订单提交新的 Session。'] },
    ],
  },
  {
    slug: 'apple-login', category: 'account', title: '用 Apple 登录的 ChatGPT 账号可以充值吗？',
    updated: '2026-12-27',
    keywords: 'Apple ID 苹果登录 隐藏邮箱 隐藏邮件地址 Apple 账户 转发地址 邮箱不一样 账号不同',
    answer: '可以先请客服核对你的账号和所选套餐。此前有用户通过 Apple 登录 ChatGPT，在本站成功开通了会员。',
    nextHelp: 'completed-still-free',
    sections: [
      { title: '为什么邮箱看起来不一样？', paragraphs: ['如果你用 Apple 登录 ChatGPT 时选择了隐藏邮箱，账户设置里显示的可能是转发地址，和你平时收邮件的地址不同。'] },
      { title: '换到电脑上怎么找回原账号？', paragraphs: ['在电脑上也选择用 Apple 登录，使用当初注册时的 Apple 账户。若页面提示注册新账号，先退出注册流程，再核对手机和电脑上的登录方式。'] },
      { title: '确认要充值的账号', paragraphs: ['客服确认套餐适用后，在原订单按提示连接账号。对照 ChatGPT 账户设置里的邮箱，确认「充值目标账号」没有选错。下单时留的收件邮箱可以和充值账号的邮箱不同。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 用 Apple 登录与隐藏邮箱', href: 'https://help.openai.com/en/articles/7426629-why-cant-i-log-in-to-chatgpt' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'recharge-in-progress', category: 'activation', title: '订单显示充值中，还要等多久？',
    updated: '2026-12-05',
    answer: purchaseGuidance.progress,
    keywords: '到账时间 什么时候到账 刷新进度 等多久 转圈 提交待确认 超时',
    sections: [
      { title: '看订单上显示的进度', paragraphs: ['先核对原订单上的商品和账号。系统处理所需的时间随套餐和订单状态而异，可稍后点「刷新进度」查看结果。'] },
      { title: '页面提示提交待确认', paragraphs: ['先点「刷新进度」，并按订单提示核对这一次提交。仍有疑问时，带订单号联系支持。'] },
    ],
  },
  {
    slug: 'confirm-recharge', category: 'activation', title: '怎么确认订阅或 Codex 点数已经到账？',
    updated: '2026-12-05',
    answer: '先在原订单确认显示「充值已完成」，再登录该订单对应的 ChatGPT 账号，查看订阅套餐或 Codex 点数。',
    keywords: '怎么确认开通 到账确认 充值结果 查看订阅 查看点数 购买完成',
    sections: [
      { title: '先核对原订单', paragraphs: ['打开「我的订单」，对照商品名称和页面显示的账号线索，确认查看的是这次要核对的订单。自有账号充值在付款确认后需要有目标账号的完整 Session 才能继续。'] },
      { title: '再到账户里确认', paragraphs: ['购买会员就查看 ChatGPT 的订阅套餐；购买点数就查看对应账号里的 Codex 用量或点数。若订单已完成但权益显示不一致，从原订单联系支持。'] },
    ],
  },
  {
    slug: 'completed-still-free', category: 'activation', title: '订单已完成，为什么 ChatGPT 还是免费版？',
    updated: '2026-12-27',
    keywords: '显示 Free 仍显示 Free 未生效 会员没显示 已完成没到账 没看到 Plus 充值成功 手机有会员 电脑还是免费版 恢复购买 个人工作区',
    answer: '原订单显示「充值已完成」后，请用充值时的 ChatGPT 账号重新登录。如果手机是 Plus，电脑却显示 Free，先核对两边的账号和工作区。确认账号无误后仍是免费版，请从原订单联系客服，不用再买一份。',
    nextHelp: 'retry-original-order',
    sections: [
      { title: '1. 查看原订单的充值状态', paragraphs: ['打开「我的订单」，核对商品和规格。页面还显示「连接你的账号」时，按原订单提示继续。显示「正在充值」时，稍后再刷新进度。处理时间请看商品说明和原订单提示。'] },
      { title: '2. 手机有会员，电脑上怎么查？', paragraphs: [
        '打开手机上的 ChatGPT，在账户设置里查看登录邮箱。电脑上先切回个人工作区，打开设置，在 Account 里核对邮箱，再到 Billing 查看套餐。如果当初用 Apple 登录时隐藏了邮箱，电脑上也要用原来的 Apple 账户登录。',
        '核对原订单中的充值账号后，刷新网页或关闭 App 再打开。如果仍是免费版，退出后按原来的方式登录同一个账号。订阅不能直接转给另一个账号。',
      ] },
      { title: '3. 哪些情况可以在原订单重试？', paragraphs: ['订单提示「充值未完成」并提供重试入口时，可按提示选「使用原资料重试」或「更换 Session 后重试」，无需再付款。看到「提交待确认」时，先刷新进度，再按提示核对原提交。'] },
      { title: '4. 什么时候联系本站客服？', paragraphs: ['充值已完成，重新登录后仍是免费版，或充值未完成却没有重试入口，请在原订单点「联系客服」。核查期间请保留原订单。提供订单号和订阅页截图时，记得遮住邮箱等个人信息。'] },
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
    answer: '已付款的订单如果提供重试入口，可以在同一笔订单继续，无需再次付款。先看页面提示的原因和可用按钮。',
    keywords: '充值失败 充值未完成 原订单 原资料 重试 换 Session 再付一次 补发',
    sections: [
      { title: '仍可使用上次的资料', paragraphs: ['如果显示「使用原资料重试」，核对账号后再操作。若显示「核对原提交」，就按提示查询这一次提交的结果。'] },
      { title: '订单提示换资料或联系支持', paragraphs: ['如果原资料已失效且页面允许重新提交，按指引提供新的 Session。如果订单处于售后处理、退款或关闭状态，按页面提示查看进度或带订单号联系支持。'] },
    ],
  },
  {
    slug: 'codex-reset', category: 'activation', title: 'Codex 额度什么时候重置？为什么还有余额却不能用？',
    updated: '2026-12-27',
    keywords: 'Codex 限额 5 小时 五小时 周限额 周额度 重置时间 恢复 倒计时 还有余额 手动重置 重置次数 点数不足',
    answer: '在 ChatGPT 设置的「用量」里，找到已用完的那项额度，看同一行的重置时间。若五小时额度和周额度都用完了，光等一个倒计时结束还不够。',
    nextHelp: 'codex-api-billing',
    sections: [
      { title: '两项额度都用完了，要等到哪天？', paragraphs: [
        '假设你的 Plus 账号已启用共享额度。周二下午三点，用量页上两项都显示已用完。五小时额度下午四点恢复，周额度周四上午九点恢复。到了四点，周额度还是零。要是不用额外点数，也没有可用的重置机会，就得等到周四上午。Pro 的共享额度只设周上限。',
        '如果提示里只写了某款模型或工具受限，就查它自己的恢复时间。',
      ] },
      { title: '还有余额，为什么任务停了？', paragraphs: [
        '先核对账号和工作区。用量页的百分比表示套餐剩余额度，Credits 显示额外点数，Balance 里的美元余额不能直接当点数用。只有支持扣点的任务才能在套餐额度用完后继续。',
        '加购点数解决不了文件上传限制，也不能开通没有权限的模型。用 API 密钥登录时，要到开发者平台查对应项目的用量和预算。',
      ] },
      { title: '可以手动重置吗？', paragraphs: [
        '部分账号会收到额外的重置机会。在 Codex 桌面端打开 Settings → Usage & billing，或到网页版的用量设置里查看。手机应用暂不支持手动重置。',
        '先看这次机会能重置哪几项额度。通常，其中至少有一项的剩余额度低于 80%，才能手动重置。重置机会到期前的最后 48 小时，只要有一项的剩余额度低于 100% 就能用。重置后再看一眼下次恢复时间。',
      ] },
      { title: '已到时间仍无法继续', paragraphs: ['刷新页面，看看提示有没有变。涉及工作区权限或预算，请管理员核对。若仍提示同一项额度已用完，联系官方支持时附上提示原文，写明预计恢复时间和实际重试时间，两处都注明时区。'] },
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
        '假设月初还剩 200 点，月中买了 1,000 点，月底还剩 800 点。假如这期间没领过赠送的点数，也没有点数到期或退款，当月就用掉了 400 点。点数单价相同的话，用单价乘以 400 就是当月的点数费。',
        '把这笔钱加上原套餐的月费，看看这个月一共花了多少。再算一遍换成 Pro 的费用，别漏掉升级后仍要买的点数。拿不准时，可以分别按不用补和还要买一包算一遍。',
      ] },
      { title: '买点数后按时交了稿，还要算停工损失吗？', paragraphs: ['比如上周末你买了点数，赶在交稿前改完了文档。如果升级后不用买这批点数，就把省下的点数费记一笔。当时你并没有停工，不能再把原本可能要等的几个小时折成收入。'] },
      { title: '已经补过点数还不能用', paragraphs: ['回到原订单查看处理进度，再确认使用中的账号、余额和最新错误提示。若余额已经增加却仍无法使用，先核对限制类型，避免连续下单。'] },
    ],
    sources: [{ title: 'OpenAI 开发者文档 · Codex 套餐和用量', href: 'https://developers.openai.com/codex/pricing/' }],
    related: '/product/codex-credits',
  },
  {
    slug: 'seller-check', category: 'buying', title: '选择 ChatGPT 代充服务前，要向商家确认哪些信息？',
    updated: '2026-12-27',
    keywords: '代充 靠谱 选平台 商家 报价单 凭证 收款方',
    answer: '先核实服务支持地区和交付账号，再查收款方、计费周期、凭证与售后入口。只要无法确认会员会开在哪个账号，先暂停付款。',
    nextHelp: 'order-recovery',
    sections: [
      { title: '先核实资格和账号', paragraphs: ['按下方官方列表核对实际使用地点。所在地不受支持时请暂停购买。若要在原来的对话里继续工作，核实交付的就是当前账号，不能把另一账号的会员当作原账号续费。'] },
      {
        title: '把这四个问题发给商家',
        paragraphs: ['将答复和商品页放在一起对照。两边说法不同，请对方在下单前澄清。'],
        checklist: {
          columns: ['核对项目', '可以直接问'],
          rows: [
            ['账号和期限', '权益开在我的原账号吗？起止日期在哪里确认？'],
            ['付款和续订', '本次合计付多少？下期还会自动扣费吗？由谁收款？'],
            ['凭证和报销', '谁开具凭证？能写什么抬头和商品名称？在哪里下载？'],
            ['未到账处理', '订单已完成但仍显示 Free，从哪里提请核查和查看结果？'],
          ],
        },
      },
      { title: '在付款前试一次查单入口', paragraphs: ['在本站帮助中心搜索「找回」，打开「关闭页面后如何找回订单？」了解查单方式。若是其他商家的订单，先确认能在原商家找到相应入口。需要报销时，提前把凭证要求交给经办人确认。'] },
    ],
    sources: [
      supportedRegionsSource,
      { title: 'OpenAI 帮助中心 · 订阅与账号归属', href: 'https://help.openai.com/en/articles/20001056-troubleshooting-chatgpt-subscription-access-and-account-changes' },
    ],
  },
  {
    slug: 'plus-rmb-price', category: 'buying', title: 'ChatGPT Plus 每月实际花了多少人民币？',
    updated: '2026-12-27',
    keywords: 'Plus 价格 人民币 汇率 多少钱 月费 美元 手续费 含税 银行入账 比上个月贵',
    answer: 'ChatGPT Plus 在美国官网的月费是 20 美元。核对这期的人民币支出时，查看银行最终入账金额，再加上单独收取的费用。本站价格可在商品页查看，下单时以所选规格的订单应付金额为准。',
    nextHelp: 'duplicate-subscription',
    sections: [
      {
        title: '从付款记录找到这一期的金额',
        paragraphs: ['先查收款方和服务周期，再打开相应的账单。'],
        checklist: {
          columns: ['购买渠道', '核对入口和金额'],
          rows: [
            ['ChatGPT 网页', '在设置的账单页确认币种和含税合计。外币交易再看银行最终入账。'],
            ['iPhone 内购', '用付款的 Apple 账户查购买记录。本期看收据，下期看订阅详情。'],
            ['Google Play', '切到购买时的 Google 账号，在「付款和订阅」里查订单及续订。'],
            ['本站', '打开「我的订单」核对商品、规格和实付。历史报价不能代替订单凭证。'],
          ],
        },
      },
      { title: '收据和银行扣款要相加吗？', paragraphs: ['同一笔付款只算一次。收据已经含税，就不用再加税。如果银行另外扣了一笔手续费，就把它加进总额。手续费已经算进入账金额的，别重复计算。'] },
      { title: '同一个套餐，为什么这个月更贵？', paragraphs: ['先对比两期收据的币种和换汇前的含税总额。外币金额没变，查银行的换汇记录和手续费。收据金额变了，再看首期优惠是否到期、套餐有没有变更、税款是否调整。'] },
      { title: '同一个月有两笔扣款', paragraphs: ['对照两张收据上的账号、收款方和服务起止日期。如果订阅时间重叠，先查原订阅是否仍在自动续费，再决定是否换渠道。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · Plus 定价', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' },
      { title: 'OpenAI 帮助中心 · 多币种计费', href: 'https://help.openai.com/en/articles/10421635-multicurrency-billing' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'payment-declined', category: 'order', title: 'ChatGPT 网页付款被拒，银行卡有记录还要再付吗？',
    updated: '2026-12-27',
    keywords: '银行卡 信用卡 支付失败 付款被拒 拒付 3D Secure 验证 未入账 待处理 已扣款 没有收据 扣了钱 授权请求',
    answer: '先别再付。银行记录显示「待处理」时，向发卡行确认这笔钱有没有正式入账。已经入账却没收到收据，请核对付款账号的订阅和账单，再联系收款方查这笔交易。',
    nextHelp: 'completed-still-free',
    sections: [
      { title: '网页提示付款被拒，怎么向银行查询？', paragraphs: [
        '把交易时间、币种和金额告诉发卡行，问银行有没有收到授权请求。银行查不到记录时，单凭网页提示还不能断定是银行拒绝了付款。',
        '如果确实是银行拒绝了交易，问清原因，再确认这张卡是否支持线上定期扣款。核对所在地和发卡地区是否都在支持范围内，再检查卡片有效期、可用额度、账单地址和邮编。确认原交易没有成功，再考虑重试。',
      ] },
      { title: '结账页要求 3D Secure 验证', paragraphs: ['保留原结账页，检查浏览器有没有拦截验证窗口。到银行应用核对收款方和金额，按提示完成验证后再回结账页看结果。别把验证码发给客服。'] },
      { title: '已经扣了钱，去哪里查？', paragraphs: [
        '如果是在官网订的个人会员，切回 ChatGPT 个人工作区，打开设置里的 Billing。苹果或 Google Play 内购请查对应商店的购买记录。本站订单请回「我的订单」查进度，无需再去官网付款。',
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
      { title: '先找原订阅', paragraphs: ['用订阅中的账号进入 ChatGPT 设置，打开「我的套餐」。通过 Apple 或 Google Play 订阅的，再回原商店查看订阅状态和扣款安排。'] },
      {
        title: '确认付款前逐行核对',
        paragraphs: ['先记下原套餐的续订日，再对照变更确认页。不同平台显示的项目可能不同。'],
        checklist: {
          columns: ['页面字段', '如何判断'],
          rows: [
            ['生效时间', '看写的是立即生效还是下期生效。旧套餐续订日不一定是新套餐开始日。'],
            ['旧套餐抵扣', '只记录明确列出的抵扣金额。没有显示时，向原平台确认。'],
            ['本次应付', '看含税合计。页面已经扣除的金额，自己算账时别再减一次。'],
            ['下次续费', '记下日期、币种和金额，看近期是否还有另一笔自动扣款。'],
          ],
        },
      },
      { title: '为什么不能直接用两档月费相减？', paragraphs: ['以美国网页版为例，Plus 每月 20 美元，Pro 100 每月 100 美元。相差的 80 美元是一个完整月的差价。月中升级时，原订阅还有几天能用、能抵多少，要看原平台怎么结算。本站订单请另查所选规格的价格和续费条件。'] },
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
        '要把赠额领到某个 API 组织，你还得是这个组织的所有者，有权管理账单，并且两个账号都用同一个邮箱。激活后，在组织账单的 Credit grants 里可以查看金额和到期日。',
      ] },
      { title: '需要别人帮忙查账时', paragraphs: ['请提供项目名、必要的请求编号和发生时间。别把 API 密钥或带有密钥的日志发给别人。要查本站购买的点数是否到账，请回原订单查看进度，再核对充值账号里的点数余额。'] },
    ],
    nextHelp: 'codex-credits',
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
    answer: '换设备只需登录原来的 ChatGPT 账号。想把苹果内购改成网页续费，先在 Apple 账户里取消订阅，等当期结束后再查网页版的套餐状态。如果想退回已扣的费用，还得另外申请。',
    nextHelp: 'after-sales',
    sections: [
      { title: '怎样确认苹果已经取消续订？', paragraphs: ['在 iPhone「设置」里点自己的名字，打开「订阅」，选中 ChatGPT，点「取消订阅」并确认。按 Apple 的说明，如果没有取消按钮，或到期提示显示为红色，表示订阅已经取消。卸载应用不会取消订阅。'] },
      { title: '苹果扣款失败，能马上改到网页上买吗？', paragraphs: [
        '先查苹果的订阅状态。即使 ChatGPT 暂时显示免费版，更新银行卡后，苹果仍可能补扣原来的续费款。此时如果又在网页开通，就可能同时有两份订阅。',
        '原订阅到期后，用同一个 ChatGPT 账号登录网页版，查看账单和套餐。网页已有有效订阅时，核对起止日期即可，不用再买。',
      ] },
      { title: '已经扣了两次，找谁处理？', paragraphs: [
        '对照两张收据上的收款方、订阅账号、商品和服务期限。如果确认同时订了两份，选定要保留的那份，再到另一个平台关闭自动续费。',
        '如果要退款，苹果内购请向 Apple 申请，ChatGPT 官网订单请向 OpenAI 申请。能否退款由受理方审核。',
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
