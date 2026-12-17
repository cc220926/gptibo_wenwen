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
  sections: { title: string; paragraphs: HelpParagraph[] }[]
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
export const publicArticles: readonly PublicArticle[] = [
  {
    slug: 'recharge-or-account', category: 'buying', title: 'ChatGPT 充值和成品账号有什么区别？',
    updated: '2026-12-17',
    answer: '充值会在你自己的 ChatGPT 账号上开通或续费订阅。ChatGPT Plus 成品号是另一个账号，由客服人工发货，原账号的聊天记录不会转入新账号。',
    sections: [
      { title: '继续使用自己的账号', paragraphs: ['选择 ChatGPT 订阅并确认套餐。付款确认后，原订单会显示「连接你的账号」。充值完成后可在同一账号查看订阅。'] },
      { title: '购买成品账号', paragraphs: ['如果商店展示了 ChatGPT Plus 成品号，请先查看商品页报价，再联系客服购买。付款前请与客服确认交付时间、账号使用条件和售后范围。'] },
      { title: '下单前核对', paragraphs: ['核对商品、规格、最终金额以及售后范围。本站提供独立服务，品牌名称用于识别商品，不表示获得品牌方授权或背书。'] },
    ], related: '/product/chatgpt',
  },
  {
    slug: 'codex-credits', category: 'buying', title: 'Codex 点数、订阅和接码有什么区别？',
    updated: '2026-12-17',
    keywords: 'Codex 点数 250 500 额度 用量 价格 一次性 订阅 接码 任务次数',
    answer: '已有 ChatGPT 套餐，用完 Codex 用量后可选择一次性点数包。每个计费周期的用量取决于订阅套餐。短信接码是单独的服务，不会增加 Codex 点数。',
    sections: [
      { title: '250 点还是 500 点', paragraphs: ['先到 Codex 查看最近的点数消耗。偶尔有一个项目需要补充用量，可以从 250 点开始。经常运行长任务或多轮修改，可以根据近期的消耗考虑 500 点。两档的人民币价格和可售状态在商品页更新。'] },
      { title: '一个任务会用多少点', paragraphs: ['点数消耗会随模型、任务和使用方式变化，同一项目的不同操作也可能消耗不同。可以用自己的近期用量估算，点数包没有固定的任务次数。'] },
      { title: '接码服务如何购买', paragraphs: ['如果接码商品页提示本站缺货，可按页面提示前往外站。价格、交付和售后以外站为准。已有的站内接码订单仍可在「我的订单」查看。'] },
      { title: '下单前核对什么', paragraphs: ['在平时使用 Codex 的账号里核对当前套餐和余额，再到商品页确认账号适用条件、规格和售后范围。点数直充需要这个账号的完整 Session。付款后从原订单查看进度，到账后回到同一账号核对余额。'] },
    ],
    sources: [{ title: 'OpenAI 帮助中心 · 个人套餐如何使用点数', href: 'https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans' }],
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
    updated: '2026-12-05',
    answer: '先查看所购商品的购买须知，再从原订单查看或申请售后。商品是否支持售后、可申请金额和处理方式以订单页面为准，提交申请不等于退款已经完成。',
    sections: [
      { title: '从原订单处理', paragraphs: ['在「我的订单」打开对应订单，查看可用的售后入口和当前进度。如果商品已明确说明不支持售后质保，订单会显示相应提示。'] },
      { title: '金额和进度以订单为准', paragraphs: ['原订单会显示可申请金额、处理方式和最新进度。退款结果和到账时间请查看后续状态。'] },
      { title: 'ChatGPT 订阅的质保范围', paragraphs: [purchaseGuidance.warranty] },
      { title: '说明问题时保护凭据', paragraphs: ['填写发生的问题及必要截图，不填写账号密码、Session、邮箱验证码或完整卡密。申请后的服务状态和后续操作以原订单提示为准。'] },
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
    updated: '2026-12-05',
    answer: '日常写作、学习和偶尔写代码，通常可以从 Plus 开始。如果 Codex、深度研究或长任务频繁碰到用量上限，再按需要比较 Pro 档位。',
    keywords: 'Plus Pro 区别 Pro 100 Pro 200 Pro 500 5x 10x 20x 25x 额度 价格 选套餐',
    sections: [
      { title: '先看最近一周的使用量', paragraphs: ['如果常用功能足够完成手头的任务，Plus 通常够用。如果每周多次因为额度而中断工作，记下碰到上限的功能，再看对应的 Pro 档位能否满足需求。'] },
      { title: 'Pro 档位怎么选', paragraphs: ['OpenAI 将 Pro 分为 Pro 100、Pro 200 和 Pro 500。Pro 200 的用量高于 Pro 100，Pro 500 的包含用量在三档中最高。本站商品页标注为 Pro 5×、Pro 10×、Pro 25×，下单前请核对具体规格。档位名称不能换算成固定的消息数或任务数。'] },
      { title: '下单前看价格和当前订阅', paragraphs: ['本站人民币价格、可售状态和适用条件以商品页显示为准。已有订阅时，先在自己的账号里查看当前套餐和到期时间，再核对所选规格是否支持新开或续费。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · ChatGPT Plus', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' },
      { title: 'OpenAI 帮助中心 · ChatGPT Pro 档位', href: 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'is-it-safe', category: 'account', title: '用 Session 充值后，订阅中断或账号受限怎么办？',
    updated: '2026-12-05',
    answer: '给自己的 ChatGPT 账号充值，需要这个账号的完整 Session。会员还没到期就显示免费版，可以从原订单联系本站核查。若收到 OpenAI 的账号停用通知，可按通知里的说明申请复核。',
    keywords: 'Session 直充 安全 封号 代充安全吗 账号停用 订阅中断 质保 会员掉了 申诉',
    sections: [
      { title: '会员还没到期，账号却显示免费版', paragraphs: ['先核对当前登录的账号和原订单里的充值账号。若是同一个账号，请从原订单说明会员何时消失。', '标明支持质保的自有账号 Plus / Pro 套餐，从订单显示充值成功起计算 30 天。期间因非用户原因导致的订阅中断，可按该订单的质保条款处理。封号不在订阅质保范围内。'] },
      { title: 'ChatGPT 提示账号已停用', paragraphs: ['先查看 OpenAI 通知里写的原因。如果认为处理有误，可以按通知里的入口申请复核。若提示所在地区不受支持，可查阅下方的官方地区名单。'] },
    ],
    sources: [supportedRegionsSource, { title: 'OpenAI 帮助中心 · 账号受限原因与申诉方式', href: 'https://help.openai.com/en/articles/10562188-openai-account-warnings-safety-suspensions-and-closures' }],
  },
  {
    slug: 'invoice', category: 'order', title: '可以开发票吗？公司能报销吗？',
    answer: '可以。本站可开增值税普通发票。需要开票时，请从原订单联系客服，提供订单号确认开票方式。',
    keywords: '发票 报销 增值税普通发票 普票 开票 公司 抬头 税号',
    sections: [
      { title: '如何申请发票', paragraphs: ['在「我的订单」打开已付款的订单，点「联系客服」，说明需要开具增值税普通发票并提供订单号。发票抬头、税号等所需信息和开具时间，以客服确认为准。'] },
      { title: '发票类型', paragraphs: ['目前可开增值税普通发票，暂不提供增值税专用发票。'] },
    ],
  },
  {
    slug: 'renewal-before-expiry', category: 'buying', title: '现在的会员还没到期，可以续费吗？',
    answer: '先查看 ChatGPT 当前套餐和到期时间，再核对所选规格的续费条件。不同规格的限制可能不同。',
    keywords: '已有订阅 会员没到期 有效订阅 叠加 续费限制 account_has_subscription',
    sections: [
      { title: '购买前确认规格', paragraphs: ['在 ChatGPT 核对订阅状态，再看本站商品说明中的新开或续费条件。如果不确定该规格能否用于当前账号，从原商店联系支持确认。'] },
      { title: '已付款，原订单提示订阅仍有效', paragraphs: ['先查看原订单显示的原因和可用操作。若订单允许重试，到满足条件时再回原订单继续。'] },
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
    answer: '本站有通过 Apple 登录的账号充值案例。购买前，请联系客服确认你的账号和所选套餐是否适用。',
    keywords: 'Apple ID 苹果登录 隐藏邮箱 Apple 账户',
    sections: [
      { title: '确认要充值的 ChatGPT 账号', paragraphs: ['用原来登录 ChatGPT 的方式，进入账户设置核对账号。使用了隐藏邮件地址时，ChatGPT 显示的邮箱可能和你平时使用的邮箱不同。'] },
      { title: '核对要买的服务', paragraphs: ['这里的充值指 ChatGPT 订阅。确认套餐适用后，在原订单按提示连接已核对的 ChatGPT 账号。'] },
    ], related: '/product/chatgpt',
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
    answer: '先确认原订单的充值结果，再核对 ChatGPT 账号并重新登录。如果订单确认完成，这个账号仍显示免费版，请从原订单联系客服核查。',
    keywords: '显示 Free 仍显示 Free 未生效 会员没显示 已完成没到账 没看到 Plus 充值成功',
    sections: [
      { title: '1. 查看原订单的充值状态', paragraphs: ['在「我的订单」打开对应订单，核对商品和规格。若页面还要求连接账号，就先按订单指引提交。若显示「正在充值」，稍后回原订单刷新进度。处理时间以所购套餐的商品说明和原订单状态为准。'] },
      { title: '2. 核对账号并刷新订阅状态', paragraphs: ['确认充值完成后，到 ChatGPT 的账户设置核对当前账号。用订单显示的账号线索核对，有多个账号时尤其要注意。然后刷新网页或完全关闭并重开 App。仍显示免费版时，退出并用原来的方式重新登录同一个账号，再查看订阅。'] },
      { title: '3. 根据原订单提示决定是否重试', paragraphs: ['如果原订单提示「充值未完成」并提供重试入口，可在同一笔订单按提示选「使用原资料重试」或「更换 Session 后重试」，无需再次付款。若提示「提交待确认」，先刷新进度，再按提示核对原提交。订单已确认完成时，直接请客服核查。'] },
      { title: '4. 确认已完成仍显示免费版，请联系客服', paragraphs: ['核对账号并重新登录后仍显示免费版，或订单提示未完成却没有重试入口时，从原订单点「联系客服」。提供订单号和订阅页截图，发送前遮住邮箱等个人信息。核查期间请保留这笔订单，避免重复下单。'] },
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
]
