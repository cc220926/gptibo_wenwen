import { retentionNotice, sessionNotice, supportPrivacy } from './privacy.ts'
import { codexGuides } from './codex-guides.ts'
import { chatgptGuides } from './chatgpt-guides.ts'

export const publicHelpCategories = [
  { id: 'buying', title: '选套餐' },
  { id: 'order', title: '查付款与订单' },
  { id: 'account', title: '账号与安全' },
  { id: 'activation', title: '充值与到账' },
  { id: 'support', title: '申请售后' },
  { id: 'billing', title: '官方订阅与扣款' },
  { id: 'login', title: '登录与两步验证' },
  { id: 'usage', title: 'ChatGPT 使用技巧与报错' },
  { id: 'codex-start', title: 'Codex 安装与入门' },
  { id: 'codex-work', title: 'Codex 日常开发' },
  { id: 'codex-setup', title: 'Codex 配置与协作' },
  { id: 'codex-fix', title: 'Codex 登录与排错' },
] as const

type PublicHelpCategory = typeof publicHelpCategories[number]['id']
export type HelpParagraph = string | (string | { code: string })[]
export type HelpScreenshot = { image: string; format?: 'png'; width: number; height: number; alt: string; caption: string }
export type PublicArticle = {
  example?: { title: string; code: string }
  steps?: { title: string; items: string[] }
  slug: string
  category: PublicHelpCategory
  title: string
  answer: string
  keywords?: string
  sections: {
    title: string
    paragraphs: (HelpParagraph | HelpScreenshot)[]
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
    slug: 'codex-credits', category: 'buying', title: 'Codex 点数包怎么选？按用量估算需要补多少点',
    updated: '2027-01-01',
    keywords: 'Codex 点数 点数包 余额 额度 用量 价格 一次性 订阅 接码 任务次数',
    answer: '先看额度何时重置，再从剩余任务预计消耗的点数里扣掉已有余额。按这个缺口比较各档总价。订阅提供套餐内用量，点数包可补充符合条件的额外用量，短信接码不增加额度。',
    nextHelp: 'codex-reset',
    sections: [
      { title: '先看重置时间和点数余额', paragraphs: ['打开 ChatGPT「设置」里的「用量」，查看套餐剩余额度、重置时间和点数余额。套餐百分比不能直接换算成点数。使用团队工作区时，先核对工作区的额度和消费限制，个人余额不能提高工作区的限额。'] },
      {
        title: '按重置前的点数缺口选规格',
        paragraphs: ['只算重置前必须完成、预计会扣点的任务。假设这些任务按以往记录估计要用 900 点，账号还有 200 点，缺口就是 700 点。这个数字是估算用量，不代表商店提供同样大小的点数包。', '查看价格表中当前在售的规格。先核对能否满足这次的用量，再比较整包总价和每 100 点的成本。'],
        checklist: {
          columns: ['使用情况', '接下来怎么做'],
          rows: [
            ['余额够用，或可以等到重置', '现有额度或下次重置后的额度可以覆盖这次任务。'],
            ['使用团队工作区', '先确认工作区能否使用额外点数，以及管理员设置的消费上限。'],
            ['偶尔需要额外用量', '确认当前功能支持额外点数。对照预计缺口，核对整包价格和剩余点数的使用条件。'],
            ['缺口超过当前最大规格', '先核对购买限制和重置时间，不要假定可以连续购买或叠加使用。'],
            ['每周都需要补点', '比较整月补点支出和升级后的月费及额外点数费用。'],
          ],
        },
      },
      { title: '没有消耗记录时', paragraphs: ['先完成一项有代表性的任务，记下前后余额和使用的模型。如果余额没变，可能还在用套餐内额度。等有实际扣点记录再估算，避免用消息条数推算天数。'] },
      { title: '接码服务如何购买', paragraphs: ['如果接码商品页提示本站缺货，可按页面提示前往外站。价格、交付和售后以外站为准。已有的站内接码订单仍可在「我的订单」查看。'] },
      { title: '下单前核对什么', paragraphs: ['在平时使用 Codex 的账号里核对当前套餐和余额，再到商品页确认账号适用条件、规格和售后范围。点数直充需要这个账号的完整 Session。付款后从原订单查看进度，到账后回到同一账号核对余额。'] },
    ],
    sources: [{ title: 'OpenAI 帮助中心 · ChatGPT 和 Codex 的用量与点数计费', href: 'https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business' }],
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
    slug: 'open-plus-in-china', category: 'buying', title: '购买 ChatGPT Plus 可以用支付宝吗？有哪些地区限制？',
    updated: '2027-01-01',
    answer: '本站支持支付宝付款。付款方式不会改变 ChatGPT 的支持地区。中国大陆目前未列入 OpenAI 公布的支持名单，请先核对实际使用地点。',
    keywords: '国内开通 没有信用卡 支付宝 国内怎么买 Plus 国内订阅 大陆购买 地区限制',
    sections: [
      { title: '付款前先核对地区和订阅状态', paragraphs: ['请对照下方的官方支持名单核对实际使用地点。付款不能解除地区限制。已有订阅时，先查看当前套餐和到期时间，再核对所选规格能否续费。'] },
      { title: '在哪里核对价格和进度', paragraphs: ['本站是独立第三方服务商。请在商品页核对人民币报价和购买须知，付款金额以结算页为准。', '付款后打开「我的订单」查看处理进度。订单显示完成后，到同一 ChatGPT 账号核对会员状态。'] },
    ],
    sources: [supportedRegionsSource],
    related: '/product/chatgpt',
  },
  {
    slug: 'plus-vs-pro', category: 'buying', title: 'ChatGPT Plus 和 Pro 有什么区别，该怎么选？',
    updated: '2027-01-01',
    answer: '日常写作、学习和偶尔写代码，通常可以从 Plus 开始。如果 Codex、深度研究或长任务频繁碰到用量上限，再按需要比较 Pro 档位。',
    keywords: 'Plus Pro 区别 Pro 100 Pro 200 Pro 500 10x 20x 50x 额度 价格 选套餐',
    sections: [
      { title: '先看最近一周的使用量', paragraphs: ['如果常用功能足够完成手头的任务，Plus 通常够用。如果每周多次因为额度而中断工作，记下碰到上限的功能，再看对应的 Pro 档位能否满足需求。'] },
      {
        title: 'Plus、Pro 100、Pro 200 和 Pro 500 怎么选',
        paragraphs: ['下表把 OpenAI 套餐名和本站规格放在一起，方便核对。本站的倍数是规格名称，不能据此推算固定的消息数或任务数。旧订单中写作「Pro 10×」的档位对应 Pro 200，现名为 Pro 20X。'],
        checklist: {
          columns: ['官方套餐与本站名称', '适合考虑的情况'],
          rows: [
            ['Plus', '日常任务大多能完成，偶尔碰到限额且可以等到重置。'],
            ['Pro 100（本站 Pro 10X）', 'Plus 经常中断工作，想先试月费最低的 Pro 档。'],
            ['Pro 200（本站 Pro 20X）', 'Pro 100 的每周用量经常不够，希望减少等待时间。'],
            ['Pro 500（本站 Pro 50X）', 'Pro 200 仍频繁触及周限额，需要三档中最高的每周用量。'],
          ],
        },
      },
      { title: '下单前看价格和当前订阅', paragraphs: ['本站人民币价格、可售状态和适用条件以商品页显示为准。已有订阅时，先在自己的账号里查看当前套餐和到期时间，再核对所选规格是否支持新开或续费。'] },
      { title: '从低一档换到高一档，怎样算差价', paragraphs: ['选择相同的订阅周期，拿新档报价减去原档报价。再按最近一周的记录，算出每月有几小时确实因为额度耗尽无法工作。用月差价除以预计能省下的小时数，就能判断每节省一小时要多付多少钱。实际升级扣款请另查结账明细。'] },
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
    updated: '2027-01-01',
    answer: '办理自有 ChatGPT 账号的 Plus、Pro 订阅或 Codex 点数充值时，本站及履约服务商需要处理完整 Session。提交的 Session 用于核对账号和办理本次充值。',
    keywords: '自有账号 直充 Session 登录凭据 密码 邮箱 客服 充值账号 成品号 接码',
    sections: [
      { title: '谁能访问账号？', paragraphs: [supportPrivacy] },
      { title: '充值资料会保存多久？', paragraphs: [retentionNotice] },
      { title: '怎么确认充到哪个账号？', paragraphs: ['付款确认后，打开原订单的「连接你的账号」。确认充值前，请核对「充值目标账号」显示的邮箱。下单时填写的收件邮箱用来接收订单通知，两者可以不同。'] },
      { title: '买成品号或接码也需要 Session 吗？', paragraphs: [separateDelivery] },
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
      { title: '3. 回原订单按提示重试', paragraphs: ['打开「我的订单」，找到已付款的原订单，进入「连接你的账号」。如果显示「更换 Session 后重试」，按订单提示打开表单，粘贴新获取的 Session，核对表单显示的账号，再按页面提示提交。', '如果显示「提交待确认」，先点「刷新进度」。仍待确认时，按提示用原资料核对同一次提交，等订单允许更换资料时再提交新的 Session。'] },
      { title: '4. 这些情况请联系客服', paragraphs: ['重新登录并完整复制后仍报错、已付款却找不到重试入口，或刷新后一直显示提交待确认时，在原订单点「联系客服」。提供订单号和报错文字即可。请把 Session 留在订单表单内，截图中也要遮住登录凭据。'] },
    ],
  },
  {
    slug: 'save-session', category: 'account', title: '充值后会保存 Session 吗？',
    updated: '2027-01-01',
    answer: retentionNotice,
    keywords: '不保存 Session 资料删除 历史副本 重新提交 充值资料',
    sections: [
      { title: '充值资料用于什么？', paragraphs: [sessionNotice, '本站及履约服务商会在处理本次订单时使用这些资料。'] },
      { title: '之前保存的资料怎么办？', paragraphs: ['本站已取消保存功能。历史副本由系统清理；正在同步的订单会在本次同步结束后清理。订单、支付和售后记录单独保存。'] },
      { title: '如果需要重试怎么办？', paragraphs: ['在原订单查看处理结果。订单允许重新提交时，按提示提供 Session 继续办理，无需再次付款。如果显示「提交待确认」，先刷新进度；仍未确认时，按原订单提示核对同一次提交。', supportPrivacy] },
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
    updated: '2026-12-27',
    answer: '先确认原订单的充值结果，再核对 ChatGPT 账号并重新登录。如果订单确认完成，这个账号仍显示免费版，请从原订单联系客服核查。',
    keywords: '显示 Free 仍显示 Free 未生效 会员没显示 已完成没到账 没看到 Plus 充值成功',
    sources: [{ title: 'OpenAI 帮助中心 · 找回原订阅账号', href: 'https://help.openai.com/en/articles/20001056-troubleshooting-chatgpt-subscription-access-and-account-changes' }],
    sections: [
      { title: '1. 查看原订单的充值状态', paragraphs: ['在「我的订单」打开对应订单，核对商品和规格。若页面还要求连接账号，就先按订单指引提交。若显示「正在充值」，稍后回原订单刷新进度。处理时间以所购套餐的商品说明和原订单状态为准。'] },
      { title: '2. 核对账号并刷新订阅状态', paragraphs: ['确认充值完成后，到 ChatGPT 的账户设置核对当前账号。用订单显示的账号线索核对，有多个账号时尤其要注意。然后刷新网页或完全关闭并重开 App。仍显示免费版时，退出并用原来的方式重新登录同一个账号，再查看订阅。'] },
      { title: '3. 根据原订单提示决定是否重试', paragraphs: ['如果原订单提示「充值未完成」并提供重试入口，可在同一笔订单按提示选「使用原资料重试」或「更换 Session 后重试」，无需再次付款。若提示「提交待确认」，先刷新进度，再按提示核对原提交。订单已确认完成时，直接请客服核查。'] },
      { title: '4. 确认已完成仍显示免费版，请联系客服', paragraphs: ['核对账号并重新登录后仍显示免费版，或订单提示未完成却没有重试入口时，从原订单点「联系客服」。提供订单号和订阅页截图，发送前遮住邮箱等个人信息。核查期间请保留这笔订单，避免重复下单。'] },
      { title: '如果只有手机商店的收据', paragraphs: ['苹果或 Google Play 内购请去相应商店查当期购买记录，再回到购买时登录的 ChatGPT 账号。手机上能看到 Plus 时，先查看那台设备的账号和登录方式。接收商店收据的邮箱可能与 ChatGPT 账号不同。'] },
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
    keywords: 'Codex 限额 5 小时 五小时 周限额 周额度 重置时间 恢复 倒计时',
    answer: '在 ChatGPT 设置的「用量」里找到已经耗尽的项目，查看同一行的重置时间。额外点数余额和套餐剩余额度要分开看。',
    sections: [
      { title: '先核对使用身份', paragraphs: ['确认是当前使用 Codex 的账号和工作区。若通过 API 计费，改查对应项目的用量和预算。'] },
      { title: '同时出现两行时间', paragraphs: ['如果 Plus 的 5 小时额度已用完，周额度还剩 30%，先看 5 小时额度何时恢复。如果两项都耗尽，只有其中一项重置时仍可能受限。Pro 的 ChatGPT 和 Codex 共享周额度没有这项 5 小时限制。'] },
      { title: '已到时间仍无法继续', paragraphs: ['刷新后查看最新提示。若是模型权限或工作区预算问题，请向管理员确认。若仍是原限额，记录时区、预计重置时刻、实际重试时刻和提示原文，向官方支持反馈。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 套餐用量与点数', href: 'https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business' },
      { title: 'OpenAI 帮助中心 · Pro 周额度', href: 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers' },
    ],
  },
  {
    slug: 'codex-top-up-or-upgrade', category: 'buying', title: 'Codex 额度用完了，应该等恢复、买点数还是升 Pro？',
    updated: '2026-12-27',
    keywords: 'Codex Credits 加购 补点 升级 Pro 额度不够用',
    answer: '先查被限制的功能和重置时间。能等就等，临时缺额度再查能否用点数。考虑升级时，需要一起比较两种方案下仍要额外购买的点数。',
    nextHelp: 'codex-credits',
    sections: [
      {
        title: '先看提示里写了什么',
        paragraphs: ['在触发限制的账号和工作区里打开「用量」。同时看到多个限制时，逐项核对。'],
        checklist: {
          columns: ['你看到的提示', '先做这一步'],
          rows: [
            ['短时额度耗尽', '看短时重置时间和周剩余额度。来得及验收就先等。'],
            ['本周用量已满', '查周额度恢复日期。仅短时额度恢复，任务仍可能无法继续。'],
            ['可以使用额外点数', '查余额和扣点记录，按剩余工作估算缺口。'],
            ['工作区限制或无权使用模型', '先找管理员核对权限和预算，补个人点数未必能解决。'],
          ],
        },
      },
      { title: '再按同一周期算两笔钱', paragraphs: ['留在原套餐的费用等于原月费加本月补点支出。换档的费用等于新月费加换档后预计仍要补的点数费。若无法估计后一项，至少分别算一次不用补、一次仍需补一包。'] },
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
    keywords: 'Plus 价格 人民币 汇率 多少钱 月费 美元 手续费',
    answer: 'ChatGPT Plus 官方美元标价为每月 20 美元。查实际花费时，按同一期订单的人民币入账额加上单独收取的费用。本站报价可直接查当前规格，最终以订单应付金额为准。',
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
      { title: '两条记录要不要相加', paragraphs: ['收据与银行卡记录对应同一笔付款时，只计一次。手续费已含在银行入账额内时，不再另加。只有同一交易还单列了一笔实际收取的费用，才把它加进总额。'] },
      { title: '同一月份出现两笔已入账付款', paragraphs: ['按账号、收款方、服务起止日期逐笔对照。若两张收据购买的是重叠时段，先查原订阅是否还在自动续费，再决定是否换渠道。'] },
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
    keywords: '银行卡 信用卡 支付失败 付款被拒 拒付 3D Secure 验证 未入账',
    answer: '有待处理或已入账的交易时，先核对订阅和账单，查清原交易状态后再决定是否重试。本站订单、官方网页和手机商店请分开处理。',
    sections: [
      { title: '银行明确拒绝交易', paragraphs: ['确认所在地和发卡地区均受支持，再核对有效期、可用额度、账单地址和邮编。用交易时间、币种和金额向银行查询拒绝原因，并确认是否允许线上定期扣款。'] },
      { title: '页面要求 3D 验证', paragraphs: ['按银行提示完成验证，返回原结账页查看结果。验证窗口未出现时检查浏览器弹窗设置。银行已扣款但页面仍未支付时，保留提示并联系收款平台核查。'] },
      { title: '商店或本站已经收款', paragraphs: ['苹果和 Google Play 内购请查原商店订单。本站已付的订单请回「我的订单」查看进度，不要再去网页另付一笔。'] },
    ],
    sources: [{ title: 'OpenAI 帮助中心 · 信用卡被拒', href: 'https://help.openai.com/en/articles/7232916-why-was-my-credit-card-declined' }, supportedRegionsSource],
  },
  {
    slug: 'plus-to-pro', category: 'order', title: 'Plus 升级 Pro，剩余天数能抵多少钱？',
    updated: '2026-12-27',
    keywords: 'Plus 升 Pro 差价 补差 抵扣 退款 剩余天数 扣款日',
    answer: 'Plus 剩余天数能抵多少钱，以原计费平台确认页为准。核对当次应付、变更生效日和下一笔扣款，再确认升级。整月价格相减只能估算以后每月的预算变化。',
    nextHelp: 'renewal-before-expiry',
    sections: [
      { title: '先找原订阅', paragraphs: ['用订阅中的账号进入 ChatGPT 设置，打开「我的套餐」。通过 Apple 或 Google Play 订阅的，再回原商店查看订阅状态和扣款安排。'] },
      {
        title: '确认付款前逐行核对',
        paragraphs: ['先保留原套餐的续订日，再对照变更确认页。不同平台显示的项目可能不同。'],
        checklist: {
          columns: ['页面字段', '如何判断'],
          rows: [
            ['生效时间', '看写的是立即生效还是下期生效。旧套餐续订日不一定是新套餐开始日。'],
            ['旧套餐抵扣', '只记录明确列出的抵扣金额。没有显示时，向原平台确认。'],
            ['本次应付', '以含税合计为准。合计已经扣过抵扣款时，不要再减一次。'],
            ['下次续费', '记下日期、币种和金额，看近期是否还有另一笔自动扣款。'],
          ],
        },
      },
      { title: '只看到新套餐月价怎么办', paragraphs: ['如果还没看到本次合计，先别确认。若是在另一家商店新下单，另查旧订阅是否仍会续费，确认账号符合新订单的条件后再操作。'] },
    ],
    sources: [{ title: 'OpenAI 帮助中心 · Pro 套餐变更', href: 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers' }],
    related: '/product/chatgpt',
  },
  {
    slug: 'duplicate-subscription', category: 'order', title: '苹果内购改网页续费，怎么避免 ChatGPT 重复扣款？',
    updated: '2026-12-27',
    keywords: '苹果 Apple App Store iOS 网页 重复订阅 扣了两次 自动续费',
    answer: '只想换设备使用时，直接登录原 ChatGPT 账号。要换付款渠道时，先在苹果取消续订，等当期结束再核对网页订阅状态。',
    sections: [
      { title: '先确认苹果是否仍会续费', paragraphs: ['在 iPhone「设置」里点自己的名字，进入「订阅」找到 ChatGPT，确认状态和日期。卸载应用不会取消订阅。苹果扣款失败后仍可能重试，网页显示 Free 时也要查原订阅。'] },
      { title: '确认网页端的状态', paragraphs: ['用购买时的 ChatGPT 账号登录，查看账单和套餐。如果网页已经有有效订阅，先核对它的起止日期，不必再次开通。'] },
      { title: '已经出现两笔扣款', paragraphs: ['对照两张收据的收款方、商品和服务期，确认是否确有两份订阅。在不再保留的一方关闭续订。已扣费用另向对应收款方申请核查，退款结果以其审核为准。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 避免跨平台重复扣费', href: 'https://help.openai.com/en/articles/20001043-how-do-i-avoid-being-charged-twice-if-i-subscribe-to-chatgpt-on-ios-android-and-the-web' },
      { title: 'Apple 支持 · 取消订阅', href: 'https://support.apple.com/zh-cn/118428' },
    ],
  },
  ...chatgptGuides,
  ...codexGuides,
]
