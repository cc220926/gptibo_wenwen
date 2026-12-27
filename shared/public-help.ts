import { orderSupportInstructions, sessionSubmissionInstructions } from './storefront-order-copy.ts'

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
const separateDelivery = '成品号和接码服务按订单说明交付，不用提交现有账号的 Session。'
const contactOrderSupport = '在原订单点「联系客服」，' + orderSupportInstructions
// The subscription warranty on its own (no references to other products), for
// places that must only mention listed services; the full text appends them.
export const subscriptionWarranty = '标明支持质保的自有账号 ChatGPT Plus / Pro 充值套餐，从原订单显示充值成功时起享有 30 天订阅质保。期间因非用户原因导致订阅中断，可从原订单联系支持。封号、多人共享、反向代理、违规使用和主动拒付不在保障范围内。'
export const purchaseGuidance = {
  progress: '自有账号充值付款后，在原订单的「连接你的账号」里提交完整的 Session。' + '显示「正在充值」时，稍后点「刷新进度」。显示「充值已完成」后，登录充值账号核对会员或点数。',
  credentials: rechargeRequirement + sessionSubmissionInstructions + separateDelivery,
  region: '本站的付款方式不会改变 ChatGPT 的地区限制。中国大陆目前未列入 OpenAI 的支持地区，购买前请核对官方最新名单。',
  warranty: subscriptionWarranty + '其他商品按购买时约定的售后规则处理。外站订单请联系对应网站。',
}
const accountPolicySource = { title: 'OpenAI 帮助中心 · 个人账号与多设备使用', href: 'https://help.openai.com/en/articles/10471989-openai-account-sharing-policy' }
const termsSource = { title: 'OpenAI 个人使用条款（账号访问与凭据共享限制）', href: 'https://openai.com/policies/terms-of-use/' }
const balanceSource = { title: 'OpenAI 帮助中心 · ChatGPT 账户余额的用途', href: 'https://help.openai.com/en/articles/20001508-using-your-chatgpt-balance' }
const proPlansSource = { title: 'OpenAI 帮助中心 · ChatGPT Pro 档位', href: 'https://help.openai.com/en/articles/9793128-about-chatgpt-pro-tiers' }
const sharedUsageSource = { title: 'OpenAI 帮助中心 · ChatGPT 和 Codex 的共享额度', href: 'https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-shared-usage-limits' }

export const publicArticles: readonly PublicArticle[] = [
  {
    slug: 'recharge-or-account', category: 'buying', title: 'ChatGPT 原号充值和成品号有什么区别？',
    updated: '2026-12-27',
    keywords: '原号续费 自有账号 自己的账号 Plus 成品号 人工发货 换设备 聊天记录 账号归属',
    answer: '原号充值把会员开在你现在用的 ChatGPT 账号上，原来的聊天记录还在。成品号由客服人工发货，用的是另一个账号，原来的订阅和聊天记录不会转过去。',
    sections: [
      { title: '第一次开通和续费，分别选哪种？', paragraphs: ['第一次给自己的账号开会员，在商品页选择支持新开的套餐。已有会员想接着用，先看本期到期日，再查看套餐的续费条件。' + sessionSubmissionInstructions + '换手机或电脑时，登录原账号就能查原来的对话。'] },
      { title: '成品号怎么交付？', paragraphs: ['商品页标有「联系客服购买」的，由客服确认交付时间、注册邮箱归属、账号找回方式和售后范围。个人账号的使用规则见文末的 OpenAI 参考资料。'] },
      { title: '是 OpenAI 官方商店吗？', paragraphs: ['本站是独立的第三方商城，与 OpenAI 没有授权关系。本站订单的交付和售后由商城客服处理。'] },
    ],
    nextHelp: 'account-credentials',
    sources: [accountPolicySource, termsSource],
    related: '/product/chatgpt',
  },
  {
    slug: 'codex-credits', category: 'buying', title: 'Codex 点数买 250 点还是 500 点？',
    updated: '2026-12-27',
    keywords: 'Codex 点数 250 500 额度 用量 价格 一次性 订阅 接码 任务次数 500点能用多久 余额没变 美元余额 Balance Credits 充值点数 点数包 短信接码 点数和订阅的区别',
    answer: '商城的 250 点和 500 点都是一次性点数包。套餐额度用完后，部分任务可以用点数继续。预计还缺 200 点，选 250 点就够了。缺 400 点，可以比较一份 500 点和两份 250 点的价格。',
    nextHelp: 'codex-reset',
    sections: [
      { title: '还剩多少点，在哪里查？', paragraphs: ['打开 ChatGPT 设置里的「用量」，看 Credits 还剩多少点。套餐剩余百分比不能直接换算成点数。想查以前的扣点记录，可以在 Codex 桌面端打开「设置 → 用量与账单 → 分析」。'] },
      {
        title: '套餐里有 Codex 额度，还要买多少点？',
        paragraphs: ['先查套餐额度什么时候恢复，再看这之前还有哪些任务要完成。参考同类任务的扣点记录，估出总用量，减去现有点数，就是这次要补的数量。'],
        checklist: {
          columns: ['预计缺口', '接下来怎么做'],
          rows: [
            ['现有点数够用', '用已有点数完成手头的任务。额度重置后，可以继续用套餐额度。'],
            ['1 至 250 点', '如果任务支持扣点，选一份 250 点。'],
            ['251 至 500 点', '一份 500 点就能补足。想分两次买，先看商品页的购买条件。'],
            ['超过 500 点', '如果每周都要补点，比较一下继续买点数和升级套餐的月开销。'],
          ],
        },
      },
      { title: '500 点能用多久？', paragraphs: [
        '假设每周做 20 次小改动，每次用 2 点，另有 8 轮调试，每轮用 18 点。这样一周用掉 184 点，买 500 点用两周，还剩 132 点。',
        '实际扣点多少跟模型和任务有关。想估得更准，可以在开始扣点后，单独跑一项常做的任务，比较前后两次的余额。',
      ] },
      { title: '为什么账户里有钱，点数却没增加？', paragraphs: ['Balance 里的是美元余额。往账户里充美元，Credits 里的点数不会跟着增加。买了点数却没看到余额变化，请先查原订单的进度。'] },
      { title: '接码也能增加 Codex 用量吗？', paragraphs: ['接码只用于接收短信，不增加套餐额度或点数。商品页显示本站缺货时，如果有外站入口，价格、交付和售后以外站说明为准。以前在本站买的接码服务，仍可在「我的订单」里查。'] },
      { title: '点数会充到哪个账号？', paragraphs: ['付款确认后，在原订单的「连接你的账号」里提交完整的 Session。核对页面上的「充值目标账号」，确认是你平时用来登录 Codex 的 ChatGPT 账号。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 个人套餐如何使用点数', href: 'https://help.openai.com/en/articles/12642688-using-credits-for-flexible-usage-in-chatgpt-personal-plans' },
      balanceSource,
    ],
    related: '/product/codex-credits',
  },
  {
    slug: 'after-payment', category: 'order', title: 'ChatGPT 代充付款成功后，在哪里看进度？',
    updated: '2026-12-27',
    keywords: '已付钱 支付宝扣款 充值进度 付款后没开通 已付款没到账 支付成功 待提交凭据 提交 Session 连接你的账号 等待充值 付款后还要做什么 已过期 人工发货 接码 CDK',
    answer: '打开「我的订单」，找到刚付过款的那一笔。显示「待提交凭据」时，付款已经确认，充值账号还没连接。显示「充值中」时，稍后点「刷新进度」就能查看结果，无需再次付款。',
    sections: [
      { title: '钱扣了，订单却显示「待付款」或「已过期」', paragraphs: ['在原订单点「刷新进度」。付款码过期后，如果页面有「核对付款结果」按钮，点一下就能查这次付款。如果支付宝已经扣款，订单却一直没更新，可以在原订单点「联系客服」，提供订单号和报错原文。付款记录也可以一并提供。'] },
      { title: '订单显示「待提交凭据」', paragraphs: [sessionSubmissionInstructions + '核对页面上的「充值目标账号」，勾选「我已核对账号，并授权本次充值」后，点页面上的充值按钮。显示「充值已完成」后，登录该账号核对会员或点数。'] },
      { title: '人工发货的商品到哪里领？', paragraphs: ['从客服处购买的 ChatGPT Plus 成品号，直接找原客服查交付进度。历史订单里的成品号或接码 CDK，按原订单说明到「我的订单」或下单邮箱查看。外站购买的接码服务，请回购买网站查单或申请售后。'] },
    ],
    nextHelp: 'account-credentials',
  },
  {
    slug: 'order-recovery', category: 'order', title: '关闭页面后如何找回订单？',
    updated: '2026-12-27',
    keywords: '查单 查订单 找不到订单 付款后找不到订单 支付页面关了 订单丢了 邮箱找回订单 换手机 验证码 搜索订单号',
    answer: '在下单时用的浏览器里打开「我的订单」，就能查到最近的订单。换了手机或浏览器，可以点「邮箱找回订单」，用下单时留的邮箱验证。',
    sections: [
      { title: '还在原来的浏览器里，为什么找不到？', paragraphs: ['切回「全部订单」，清空搜索框，再输入订单号。列表最多显示最近 100 笔。旧订单如果没留邮箱，请用原来的浏览器查询，清除浏览器数据后可能无法找回。'] },
      { title: '换了设备，怎么用邮箱找回？', paragraphs: [
        '点「邮箱找回订单」，填下单邮箱，点「发送验证码」。收到邮件后填写验证码，再点「验证并查看订单」。下单邮箱和 ChatGPT 登录邮箱可以不同。',
        '验证后，3 天内可以直接查询这个邮箱下的订单。过了 3 天，只需重新验证，订单不会因此被删除。',
        '如果用的是公用电脑，查完请点「退出邮箱查询」。退出后，用这个浏览器下过的订单仍然可见。收到的验证码填在原来的邮箱验证页面。',
      ] },
      { title: '收不到验证码或找回后仍看不到订单', paragraphs: ['检查邮箱地址有没有填错，再确认打开的是下单时的商城。如果页面提示邮件服务暂不可用，或者验证后仍然找不到订单，联系原商店客服，提供订单号和报错原文。找不到订单号时，可以先提供付款记录。'] },
    ],
    nextHelp: 'after-payment',
  },
  {
    slug: 'after-sales', category: 'support', title: '商城订单怎么申请售后？退款金额和进度在哪儿看？',
    updated: '2026-12-27',
    keywords: '申请售后 退款进度 退款金额 退款到账 订阅质保 取消续费 截图 隐私 打码 撤回申请 查看售后',
    answer: '在「我的订单」里找到这笔订单，点「申请售后」查看可申请的退款金额。提交后，点「查看售后」查进度，最终能退多少钱以处理结果为准。',
    sections: [
      { title: '申请售后时要填什么？', paragraphs: [
        '写明遇到的问题和报错原文，核对申请金额后点「提交售后申请」。部分申请提交后会自动处理，无法自行撤回。如果页面提示充值将暂停，请确认后再提交。',
        '如果没看到申请入口，请先查订单状态和「购买须知」。待付款、已关闭的订单没有申请入口。商品标明不支持售后质保的，页面会说明原因。',
      ] },
      { title: '退款什么时候到账？', paragraphs: ['原订单显示已退款后，可以到付款时用的账户里查退款记录。支付渠道处理退款需要时间，订单状态可能比账户余额先更新。'] },
      { title: 'ChatGPT 订阅的质保范围', paragraphs: [purchaseGuidance.warranty] },
      { title: '找客服查单要提供什么？', paragraphs: [contactOrderSupport + '如果需要截图，截下报错区域即可。通知和邮件标题可以裁掉。'] },
      { title: '在其他平台取消了续费，已扣的钱会自动退吗？', paragraphs: ['关闭自动续费是为了停止下次扣款。已扣款项需要另行申请退款。苹果内购请向 Apple 申请，ChatGPT 官网和 Google Play 的订阅请联系 OpenAI。本站订单的退款进度可以直接在「我的订单」里查。'] },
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
      { title: '支付宝已经扣款，还要再付一次吗？', paragraphs: ['不用。回到原订单，点「已付款，核对结果」或「刷新进度」。如果仍显示「待付款」，请在原订单点「联系客服」，提供订单号和报错原文，支付宝付款记录也可以一并提供。'] },
    ],
    nextHelp: 'after-payment',
    related: '/product/chatgpt',
  },
  {
    slug: 'plus-vs-pro', category: 'buying', title: 'ChatGPT Plus 和 Pro 怎么选？5×、10×、25× 有什么区别？',
    updated: '2026-12-27',
    answer: '平时写作、学习，偶尔用 Codex 改代码，可以选 Plus。如果经常连续工作几小时，周额度还够用却总碰到五小时上限，可以先看 Pro 5×。Pro 的共享额度只设周上限。',
    keywords: 'Plus Pro 区别 Pro 100 Pro 200 Pro 500 5x 10x 25x Pro5x Pro10x Pro25x 额度 价格 选套餐 深度研究 找不到入口 Codex Cloud 云端任务 文件上传 周额度',
    nextHelp: 'pro-200-ultrafast',
    sections: [
      { title: '先看最近一周的使用量', paragraphs: [
        '打开 ChatGPT 设置里的「用量」。如果你的 Plus 账号已和 Codex 共用额度，五小时额度和周额度都得有剩余。如果页面只提示某个工具受限，就查这个工具自己的限制。',
        '比如上传文档时提示文件过大，先压缩或拆分文件。要是存储空间已满，就得先腾出空间。',
      ] },
      { title: '商城里的 Pro 倍数对应哪一档？', paragraphs: [
        '商城里的 Pro 5×、Pro 10×、Pro 25× 分别对应官方的 Pro 100、Pro 200、Pro 500，周额度逐档增加。',
        '如果用 Pro 5× 到周三就常常用完一周的额度，可以比较 Pro 10× 和 25× 的月费。偶尔赶项目才超出额度，且任务支持扣点，也可以算算单独补点要花多少钱。不同任务的用量有差别，套餐倍数不能直接换算成消息条数。',
      ] },
      { title: '找不到深度研究或 Codex Cloud，升级有用吗？', paragraphs: [
        '点输入框里的加号，找「深度研究」。没看到的话，可以切到 Instant 再打开菜单。界面上还有 Chat 和 Work 两个标签时，到 Chat 里找。能否使用还取决于所在地区和工作区权限，单独调高推理强度不会启动深度研究。',
        '本地能用 Codex，未必就能在云端跑任务。Codex Cloud 正逐步向符合条件的 Plus 账号开放。请用 ChatGPT 账号登录，核对当前工作区是否允许云端任务。只用 API 密钥登录无法启动云端任务。',
      ] },
      { title: '新开和续费的价格在哪儿看？', paragraphs: ['在商品页切换套餐，「你的订单」会显示对应的人民币价格。如果看到「仅续费」，这档只适用于已有订阅的账号。'] },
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
    answer: '商城里的 Pro 10× 对应 Pro 200。在 ChatGPT 里，把模型切到 GPT-6.2 Sol Work，再点闪电按钮找 Ultrafast。只有名称末尾带 Work 的这个版本支持，默认的 GPT-6.2 Sol 没有这一项。',
    sections: [
      { title: '在哪儿打开超快模式？', paragraphs: [
        '在网页版或桌面应用里，点输入框旁的模型名称，展开滑杆上方的列表。GPT-6.2 Sol Work 在旧版模型里。',
        '如果你看的是 Codex 教程，模型名称会有点不同。Codex 里对应的模型叫 GPT-6.2 Sol。',
      ] },
      { title: '已经把滑杆拉到 Pro，为什么速度没变？', paragraphs: ['订阅页上的 Pro 是套餐名。如果 Chat 和 Work 已合并，且滑杆上方显示 Default，滑杆上的 Pro 指 GPT-6.3 Astra 的最高推理级别。点闪电按钮才能调输出速度，这款模型最快只能选 Fast。'] },
      { title: '加购点数能开通吗？', paragraphs: ['Ultrafast 能否开启取决于套餐和模型，额外点数只用来补充用量。选对模型后仍看不到选项，可以切回个人工作区核对套餐。联系官方支持时，附上模型全名和闪电菜单里能选的速度。'] },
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
    slug: 'is-it-safe', category: 'account', title: 'ChatGPT 会员提前失效，怎么申请质保？',
    updated: '2026-12-27',
    answer: '如果会员提前变回免费版，请用充值时的账号登录，核对当前套餐。确认订阅中断后，在原订单点「联系客服」，请客服查一下是否在质保期内。如果只是某个模型暂时用不了，可以先查额度。',
    keywords: 'Session 直充 安全 会员失效 申请质保 封号 代充安全吗 账号停用 订阅中断 质保 会员掉了 申诉 暂停账号 账号受限 登录方式 警告 没收到邮件',
    nextHelp: 'after-sales',
    sections: [
      {
        title: '怎么分清额度用完、登录问题和账号停用？',
        paragraphs: ['保留页面上的提示原文和出现时间，方便查清原因。'],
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
      { title: '30 天订阅质保从哪天算？', paragraphs: [
        '标明支持质保的自有账号 Plus / Pro 充值套餐，从原订单显示充值成功时起算 30 天。期间因非用户原因导致订阅中断，可以从原订单联系客服核对。提供订单号、报错原文和发现会员失效的时间。',
        '账号被停用需要向 OpenAI 申诉。封号不在订阅质保范围内，其他例外情况见下方的售后说明。',
      ] },
      { title: '没收到通知，还能申诉吗？', paragraphs: [
        '账号已经无法登录，又一直没收到邮件，可以联系 OpenAI 支持。若收到了警告或永久关闭通知，却打不开邮件，可以从下方的官方说明查找相应表单。临时暂停账号的申诉请用暂停通知里的专用链接。',
        '申诉时请写明希望复核的决定，并提供报错原文和发生时间，注明时区。OpenAI 负责审核账号申诉，本站客服可以帮你核对充值记录。',
      ] },
    ],
    sources: [supportedRegionsSource, { title: 'OpenAI 帮助中心 · 账号受限原因与申诉方式', href: 'https://help.openai.com/en/articles/10562188-openai-account-warnings-safety-suspensions-and-closures' }],
  },
  {
    slug: 'invoice', category: 'order', title: 'ChatGPT 代充能开公司发票吗？',
    updated: '2026-12-27',
    keywords: '发票 报销 增值税普通发票 普票 专票 开票 公司 抬头 税号 ChatGPT 发票下载 电子收据 Billing Invoices',
    answer: '可以开增值税普通发票，暂不提供专票。付款后，打开「我的订单」，在要开票的订单里点「联系客服」。如果是公司报销，先向财务确认发票抬头和税号。',
    nextHelp: 'plus-rmb-price',
    sections: [
      { title: '申请开票要提供什么？', paragraphs: ['把订单号发给客服，说明要开个人还是公司抬头的普通发票。需要公司抬头的，按客服提示提供开票信息，再确认预计开票时间。'] },
      {
        title: '在不同平台买的会员，分别去哪里查凭证？',
        paragraphs: ['如果记不清当初在哪儿订的，可以看付款记录上的收款方。'],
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
    answer: '有的套餐要等本期会员到期后才能续费。已经付款却提示「当前订阅尚未到期」，可以在原订单查看「可充值时间」。到时回这笔订单查看重试入口，无需重新下单。',
    sections: [
      { title: '怎么查这期会员哪天结束？', paragraphs: ['在原付款平台打开订阅详情。标着「下次续订」的日期，是平台预计再次扣款的日子。关闭自动续费后，可以查看本期服务的结束时间。官方个人 Plus 目前不支持一次预付多个月，提前下单也不代表会员时长会自动叠加。'] },
      { title: '「暂不可充值」要等多久？', paragraphs: [
        '先看账号检测结果。网页订阅可能要等到本期结束。如果原来是通过 iOS 或 Google Play 订阅的，只有页面明确提示时，才需要在到期后再等 72 小时。订单显示的「可充值时间」是北京时间。',
        '如果提示「不符合升级条件」，请按提示核对账单地区。如果不确定是哪项条件不满足，' + contactOrderSupport,
      ] },
    ],
    nextHelp: 'retry-original-order',
    sources: [{ title: 'OpenAI 帮助中心 · Plus 订阅周期', href: 'https://help.openai.com/en/articles/6950777-what-is-chatgpt-plus' }],
    related: '/product/chatgpt',
  },
  {
    slug: 'account-credentials', category: 'account', title: 'ChatGPT 原号充值为什么需要 Session？',
    updated: '2026-12-27',
    keywords: '自有账号 直充 Session 登录凭据 密码 验证码 账号安全 下单邮箱 充值目标账号 收件邮箱 Plus Pro Codex 点数 成品号 接码',
    answer: '本站给自有账号充值时，需要在原订单的「连接你的账号」里提交完整的 Session。Session 是登录凭据，充值服务可以用它访问你要充值的 ChatGPT 账号。',
    sections: [
      { title: '哪些订单涉及 Session？', paragraphs: ['给自己的账号开通或续费 Plus、Pro，以及充值 Codex 点数，都属于原号充值。' + separateDelivery] },
      { title: '付款后在哪里提交 Session？', paragraphs: [sessionSubmissionInstructions + '核对充值目标账号，按页面提示确认并提交。提交后回原订单查看进度。'] },
      { title: '下单邮箱和充值账号必须一致吗？', paragraphs: ['可以不同。下单邮箱用来收通知和找回订单，不能代替登录凭据。想确认会员或点数充到哪个账号，看订单里的「充值目标账号」就行。'] },
      { title: '找客服查单要提供什么？', paragraphs: [contactOrderSupport] },
    ],
    nextHelp: 'after-sales',
    sources: [termsSource, accountPolicySource],
  },
  {
    slug: 'session-expired', category: 'account', title: 'ChatGPT Session 已过期或无权访问，怎么办？',
    updated: '2026-12-27',
    keywords: 'Session 已失效 重新获取完整Session后重试 请重新获取完整Session后重试 session无效 凭据失效 核验失败 账号校验失败 JSON 复制不完整 浏览器翻译 空对象 连接账号 session expired access denied',
    answer: '先看原订单的状态。显示「提交待确认」时，点「刷新进度」查询上一次的结果，无需再次付款。如果提示「无权访问」，请记下提示出现在哪个页面，方便客服判断是登录还是订单出了问题。',
    sections: [
      { title: '网页上为什么只看到一对大括号？', paragraphs: [
        ['如果页面只显示 ', { code: '{}' }, '，说明没有返回登录资料，可能还没登录，也可能登录已经失效。普通窗口和无痕窗口的登录状态可能不同。'],
        ['从开头的 ', { code: '{' }, ' 到结尾的 ', { code: '}' }, ' 之间有内容，也只能说明它不是空对象，不能据此判断 Session 是否有效。'],
      ] },
      { title: '能登录 ChatGPT，订单为什么还提示失效？', paragraphs: ['浏览器当前的登录状态和上次提交的 Session 可能不同。即使现在能打开 ChatGPT，上次的 Session 也可能已经过期。可以先核对浏览器里登录的是哪个账号。'] },
      { title: '资料失效后，怎么在原订单处理？', paragraphs: ['如果原订单出现「更换 Session 后重试」，在这笔订单的表单里提交新的 Session。如果「提交待确认」一直没变，或提示资料失效却没有重试入口，请在原订单点「联系客服」，提供订单号和报错原文。'] },
    ],
    nextHelp: 'account-credentials',
    sources: [termsSource],
  },
  {
    slug: 'save-session', category: 'account', title: '加密保存 Session 有什么用？可以不保存吗？',
    updated: '2026-12-27',
    keywords: '默认勾选 取消勾选 取消保存 不保存 保存多久 保留资料 保存期限 留存 账号资料 数据安全 原资料重试 30天',
    answer: '可以不保存。订单页的「加密保存 Session，便于本订单重试」默认勾选，提交前可以取消。勾选后，资料只用于这笔订单的重试，最多保存 30 天。',
    sections: [
      { title: '取消勾选会影响这次充值吗？', paragraphs: ['取消保存后，本次充值照常在原订单提交 Session。这项设置影响的是以后能否用原资料重试。页面上的「我已核对账号，并授权本次充值」是单独的充值授权。'] },
      { title: '保存后还能用多久？', paragraphs: ['只有保存的 Session 仍然有效，订单也允许重试，页面才会显示「使用原资料重试」。即使还没满 30 天，失效的资料也不能再用。'] },
      { title: '提交后还能取消保存吗？', paragraphs: ['取消勾选只对本次提交生效，无法删除以前保存的资料。要核实保存情况，' + contactOrderSupport] },
    ],
    nextHelp: 'account-credentials',
  },
  {
    slug: 'apple-login', category: 'account', title: '用 Apple 登录 ChatGPT，代充时怎么核对账号？',
    updated: '2026-12-27',
    keywords: 'Apple ID 苹果登录 可以充值吗 苹果账号代充 隐藏邮箱 隐藏邮件地址 Apple 账户 转发地址 邮箱不一样 账号不同',
    answer: '在 ChatGPT 设置里找到登录邮箱，和订单里的「充值目标账号」核对一下。如果当初选了「隐藏邮箱」，这里显示的可能是 Apple 的转发地址。',
    nextHelp: 'completed-still-free',
    sections: [
      { title: '用 Apple 登录，就一定是苹果内购吗？', paragraphs: ['不一定。想确认有没有通过苹果订阅，在 iPhone「设置」里点自己的名字，打开「订阅」，查看有没有 ChatGPT 和对应的订阅日期。'] },
      { title: '换到电脑上怎么找回原账号？', paragraphs: ['在电脑上也选择用 Apple 登录，选当初注册时的 Apple 账户。若页面提示注册新账号，先退出注册流程，再核对手机和电脑上的登录方式。'] },
      { title: '下单邮箱和账号邮箱不同，有影响吗？', paragraphs: ['下单邮箱用来接收通知和找回订单，可以和登录邮箱不同。能否充值要看账号当前的订阅状态和所选套餐的开通条件。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 用 Apple 登录与隐藏邮箱', href: 'https://help.openai.com/en/articles/7426629-why-cant-i-log-in-to-chatgpt' },
    ],
    related: '/product/chatgpt',
  },
  {
    slug: 'recharge-in-progress', category: 'activation', title: 'ChatGPT 代充多久到账？订单一直显示「充值中」怎么办？',
    updated: '2026-12-27',
    keywords: '到账时间 什么时候到账 充值慢 一直充值中 刷新进度 等多久 转圈 排队处理中 提交待确认 超时 待人工核实 需要进一步确认',
    answer: '处理时间可以参考商品页的说明。原订单显示「正在充值」时，系统还在处理，稍后点「刷新进度」就能查结果。超过商品页注明的时间仍没更新，可以从原订单联系客服核查。',
    sections: [
      { title: '钱扣了，为什么还没开始充值？', paragraphs: ['如果还停在「连接你的账号」，说明付款已确认。请在原订单的表单里提交完整的 Session，核对目标账号后按页面提示完成充值。'] },
      { title: '「提交待确认」和「正在充值」有什么区别？', paragraphs: [
        '看到「提交待确认」，说明系统还没确认充值服务是否收到了这次提交。先点「刷新进度」。如果仍未确认，请用「核对原提交」查询上一次的结果。',
        '显示「排队处理中」或「正在确认充值结果」时，等这笔订单更新就行，无需重复提交或付款。',
      ] },
      { title: '显示「待人工核实」怎么办？', paragraphs: ['请在原订单点「联系客服」，提供订单号和页面上的提示原文。看到「需要进一步确认」时也可以这样处理。'] },
    ],
    nextHelp: 'confirm-recharge',
  },
  {
    slug: 'confirm-recharge', category: 'activation', title: '怎么确认 ChatGPT 会员或 Codex 点数已经到账？',
    updated: '2026-12-27',
    keywords: '怎么确认开通 到账确认 充值结果 查看订阅 查看点数 购买完成 充值已完成 续费成功 会员到账 查有效期 会员有效期 点数余额 Credits',
    answer: '原订单显示「充值已完成」后，登录这笔订单对应的 ChatGPT 账号。新开会员看套餐名称，续费看有效期有没有延长。买的是 Codex 点数，到「用量」里查 Credits 余额。',
    sections: [
      { title: '开通或续费了会员，在哪里看？', paragraphs: ['在 ChatGPT 网页版切回个人工作区，打开设置，在「账户」（Account）里核对邮箱，再到「账单」（Billing）里查看套餐。续费后套餐名称可能没变，还要看本期结束时间或下次续订日。'] },
      { title: '买的是点数，为什么套餐没变？', paragraphs: ['点数单独记在 Credits 里，到账后套餐名称不变。在 ChatGPT 设置的「用量」或 Codex 的 Usage & Billing 里都能查看。页面上的百分比代表套餐剩余额度。'] },
      { title: '订单已完成，为什么账号里查不到？', paragraphs: ['请核对订单里的账号和完成时间。如果页面只显示部分邮箱地址，可以对照可见的部分。确认账号无误后仍查不到订阅或点数，' + contactOrderSupport] },
    ],
    nextHelp: 'completed-still-free',
  },
  {
    slug: 'completed-still-free', category: 'activation', title: '订单已完成，为什么 ChatGPT 还是免费版？',
    updated: '2026-12-27',
    keywords: '显示 Free 仍显示 Free 未生效 会员没显示 已完成没到账 没看到 Plus 充值成功 手机有会员 电脑还是免费版 恢复购买 个人工作区',
    answer: '先确认订单里买的是 Plus 或 Pro，再用充值时的账号登录 ChatGPT，切回个人工作区。如果手机上有会员，电脑却显示 Free，核对一下两边账户设置里的邮箱。',
    nextHelp: 'is-it-safe',
    sections: [
      { title: '怎么核对订单和充值结果？', paragraphs: ['打开「我的订单」，看看这笔订单的详情里是否写着「充值已完成」。如果买的是 Codex 点数，到「用量」查看 Credits，点数到账后套餐名称不会变。'] },
      { title: '怎么核对两台设备上的账号？', paragraphs: [
        '打开手机上的 ChatGPT，在账户设置里查看登录邮箱。电脑上切回个人工作区，对照账户设置里的邮箱，看两边是否一致。如果当初用 Apple 登录时隐藏了邮箱，电脑上也要用原来的 Apple 账户登录。',
        '核对原订单中的充值账号后，刷新网页或关闭 App 再打开。如果仍是免费版，退出后按原来的方式登录同一个账号。订阅不能直接转给另一个账号。',
      ] },
      { title: '账号没错，仍然看不到会员怎么办？', paragraphs: [contactOrderSupport + '也可以说明哪台设备上看不到会员，方便核对。'] },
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
    answer: '可以，前提是原订单显示「可重新提交」。在这笔订单里重试，无需再付款。看到「提交待确认」时，先点「刷新进度」查上一次的结果。',
    sections: [
      {
        title: '原订单里的按钮有什么区别？',
        paragraphs: ['如果订单提示订阅还没到期，按页面上的「可充值时间」安排重试。其他情况可以对照下面的按钮查看。'],
        checklist: {
          columns: ['页面按钮', '适用情况'],
          rows: [
            ['核对原提交', '进度刷新后仍显示「提交待确认」，用这个按钮查询上一次提交的结果。'],
            ['使用原资料重试', '上一次充值未成功，已保存的资料仍可用。先核对页面显示的账号。'],
            ['更换 Session 后重试', '在原订单的表单里提交新的 Session。有些订单会直接显示表单。'],
          ],
        },
      },
      { title: '没有重试按钮怎么办？', paragraphs: ['「正在充值」的订单还在处理，已完成的订单无需重试。如果已经申请售后或正在核对退款，点「查看售后」查进度。订单已关闭或提示「待人工核实」时，' + contactOrderSupport] },
    ],
    nextHelp: 'session-expired',
  },
  {
    slug: 'codex-reset', category: 'activation', title: 'Codex 额度什么时候重置？为什么还有余额却不能用？',
    updated: '2026-12-27',
    keywords: 'Codex 限额 5 小时 五小时 周限额 周额度 重置时间 恢复 倒计时 还有余额 手动重置 重置次数 点数不足',
    answer: '在 ChatGPT 设置里打开「用量」，找到用完的那项额度，旁边会显示重置时间。如果五小时额度和周额度都已用完，要等两项都恢复才能继续用套餐额度。支持扣点的任务也可以用额外点数继续。',
    nextHelp: 'codex-api-billing',
    sections: [
      { title: '两项额度都用完了，要等到哪天？', paragraphs: [
        '比如你的 Plus 账号启用了共享额度，五小时额度和周额度都已用完。五小时额度周二下午四点恢复，周额度周四上午九点恢复。如果不用额外点数，也没有手动重置的机会，周四上午九点才能继续用套餐额度。Pro 的共享额度只设周上限。',
        '如果提示里只写了某款模型或工具受限，就查它自己的恢复时间。',
      ] },
      { title: '还有余额，为什么任务停了？', paragraphs: [
        '在同一账号和工作区里，核对余额旁边的英文名称。Credits 显示可用点数，Balance 显示美元余额。能用点数继续的任务，扣的是 Credits。',
        '如果提示文件上传受限，请查上传额度。提示无权使用模型，找工作区管理员确认权限。用 API 密钥登录时，到开发者平台查看对应项目的用量和预算。',
      ] },
      { title: '可以手动重置吗？', paragraphs: [
        '部分账号会收到额外的重置机会。在 Codex 桌面端打开 Settings → Usage & billing，或到网页版的用量设置里查看。手机应用暂不支持手动重置。',
        '先看这次能重置哪些额度。通常要等到其中一项的剩余额度低于 80% 才能重置。在重置机会到期前的最后 48 小时，只要有一项剩余额度低于 100% 就能用。重置后记得查看下次恢复时间。',
      ] },
      { title: '过了重置时间，怎么还不能用？', paragraphs: ['刷新页面，看看提示有没有变。涉及工作区权限或预算，请管理员核对。若仍提示同一项额度已用完，联系官方支持时请附上提示原文。写清楚页面预计几点恢复、你实际几点重试，并注明时区。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 套餐用量与点数', href: 'https://help.openai.com/en/articles/12642688-chatgpt-rate-card-for-plus-pro-and-business' },
      proPlansSource,
      sharedUsageSource,
      { title: 'OpenAI 帮助中心 · Codex 重置机会和使用条件', href: 'https://help.openai.com/en/articles/20001498-how-resets-work-in-codex' },
    ],
  },
  {
    slug: 'codex-top-up-or-upgrade', category: 'buying', title: 'Codex 额度用完了，买点数还是升级 Pro 更划算？',
    updated: '2026-12-27',
    keywords: 'Codex Credits 加购 充值点数 等恢复 补点 升级 Pro 额度不够用 买点数还是升级 补点划算吗 250点 500点 月费',
    answer: '偶尔赶工，而且任务支持扣点，可以按这次的用量选 250 点或 500 点。每月都要补好几次，就把点数费加到现在的月费里，再跟升级 Pro 后的月开销比。时间宽裕的话，也可以等套餐额度恢复。',
    nextHelp: 'codex-credits',
    sections: [
      {
        title: '怎么判断这次能不能用点数？',
        paragraphs: ['用刚才跑任务的账号打开「用量」，确认工作区没选错。页面上如果有几项限制，要看这次具体卡在哪一项。'],
        checklist: {
          columns: ['你看到的提示', '先做这一步'],
          rows: [
            ['短时额度耗尽', '看五小时额度什么时候恢复，再查本周还有多少额度。'],
            ['本周用量已满', '查周额度恢复日期。只恢复了五小时额度，任务仍可能无法继续。'],
            ['可以使用额外点数', '查余额和扣点记录，按剩余工作估算缺口。'],
            ['工作区限制或无权使用模型', '请管理员核对模型权限和工作区预算。个人点数不能代替工作区授权。'],
          ],
        },
      },
      { title: '一次买的点数分几个月用，怎么算？', paragraphs: [
        '比如月初还剩 200 点，月中买了 1,000 点，月底还剩 800 点。如果期间没有赠送、过期或退款的点数，这个月就用掉了 400 点。每点价格一样的话，用单价乘以 400 就是当月的点数费。',
        '把这 400 点的费用加上原套餐的月费，再跟升级后的开销比较。假如升到 Pro 后每月还得额外用 100 点，就用 Pro 月费加上 100 点的费用来算。',
      ] },
      { title: '用量有时多、有时少，怎么比？', paragraphs: ['拿最近赶项目的那个月，跟用量平稳的月份比一比。如果只有上线前一周需要补点，就按那周实际用掉的点数算。每周都得补点，再看看换成 Pro 后每月能少花多少点数费。'] },
      { title: '点数到账了，为什么任务还没法继续？', paragraphs: ['在「用量」里核对账号和点数余额。余额已经增加，就按上表查模型权限和工作区限制。如果原订单显示「充值已完成」，余额却没变，' + contactOrderSupport] },
    ],
    sources: [{ title: 'OpenAI 开发者文档 · Codex 套餐和用量', href: 'https://developers.openai.com/codex/pricing/' }],
    related: '/product/codex-credits',
  },
  {
    slug: 'seller-check', category: 'buying', title: '第一次买 ChatGPT 代充，怎么下单？',
    updated: '2026-12-27',
    keywords: 'ChatGPT 代充 新手 首次购买 新开 仅续费 原号充值 购买须知 下单流程 凭证 报销 查单 售后保障 支持地区 地区限制 中国大陆 国内开通 支付宝',
    answer: '想给现在的账号开通 Plus 或 Pro，在商品页选好套餐，确认下方写着「自有账号开通」。「仅续费」适用于已有订阅的账号。用支付宝付款后，从「我的订单」打开这笔订单，在「连接你的账号」里提交完整的 Session。',
    nextHelp: 'order-recovery',
    sections: [
      {
        title: '付款前后，去哪里查订单信息？',
        paragraphs: ['选好套餐后，点「购买须知」查看开通条件和售后范围。'],
        checklist: {
          columns: ['想确认的事', '在商城哪里看'],
          rows: [
            ['账号和期限', '看「你的订单」里的套餐名和订阅周期。续费前，再看原订阅的到期日和自动续费状态。'],
            ['付款金额', '订单里的「合计」是所选套餐的价格。用支付宝付款时，核对收款方和应付金额。'],
            ['凭证和报销', '本站可开增值税普通发票。付款后在原订单点「联系客服」申请。'],
            ['充值进度', '打开「我的订单」，在这笔订单里点「刷新进度」。显示「充值已完成」后，登录充值账号核对会员。已申请售后的，点「查看售后」查处理结果。'],
          ],
        },
      },
      { title: '下单邮箱必须和 ChatGPT 登录邮箱一样吗？', paragraphs: ['可以不同。下单时留一个常用邮箱，方便收通知和找回订单。想确认会员开在哪个账号上，看订单里的「充值目标账号」就行。'] },
      { title: '原号充值要确认哪些条件？', paragraphs: ['原号充值是在你的个人账号上开通或续费。商家另外发给你一个账号，或邀请你加入工作区，都不会延长原账号的会员期。', purchaseGuidance.region] },
    ],
    related: '/product/chatgpt',
    sources: [
      supportedRegionsSource,
      { title: 'OpenAI 帮助中心 · 订阅与账号归属', href: 'https://help.openai.com/en/articles/20001056-troubleshooting-chatgpt-subscription-access-and-account-changes' },
    ],
  },
  {
    slug: 'plus-rmb-price', category: 'buying', title: 'ChatGPT Plus 代充一个月多少钱？',
    updated: '2026-12-27',
    keywords: 'Plus 价格 人民币 汇率 多少钱 月费 美元 手续费 含税 银行入账 比上个月贵 余额抵扣',
    answer: '在商品页选中 Plus，就能看到当前的人民币价格。付款前，在「你的订单」里核对订阅周期和合计金额。要查上个月实际花了多少钱，打开「我的订单」看那笔订单的实付金额。',
    nextHelp: 'duplicate-subscription',
    sections: [
      {
        title: '商城价格和官网的 20 美元怎么比？',
        paragraphs: ['美国官网的 ChatGPT Plus 月费是 20 美元。想和商城报价比较，先确认两边的订阅周期相同。用外币付款的，还要算上换汇和单独收取的手续费。'],
        checklist: {
          columns: ['购买渠道', '核对入口和金额'],
          rows: [
            ['本站', '新订单看结算页的应付金额。要查上个月花了多少，打开当时的订单看实付。'],
            ['ChatGPT 网页', '在设置的账单页确认币种和含税合计。外币交易再看银行最终入账。'],
            ['iPhone 内购', '本期实付金额看 Apple 收据。下次续费要付多少，查「订阅」里的 ChatGPT。'],
            ['Google Play', '打开「付款和订阅」，对照当月订单和下次续订金额，看看优惠是否已到期。'],
          ],
        },
      },
      { title: '收据和银行卡扣款要相加吗？', paragraphs: [
        '同一笔付款只算一次。如果入账金额已经包含税款或手续费，就不用再加。',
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
    slug: 'payment-declined', category: 'order', title: 'ChatGPT 官网付款被拒，银行卡有扣款记录怎么办？',
    updated: '2026-12-27',
    keywords: '银行卡 信用卡 支付失败 付款被拒 拒付 3D Secure 验证 换支付宝 支付宝代充 未入账 待处理 已扣款 没有收据 扣了钱 授权请求',
    answer: '如果交易显示「待处理」，可以向发卡行确认有没有正式扣款。已经入账的，到 ChatGPT 官网查账单和订阅状态。等这笔交易有了明确结果再决定是否重试，避免重复扣款。',
    nextHelp: 'open-plus-in-china',
    sections: [
      { title: '问银行时要提供哪些信息？', paragraphs: [
        '把交易时间、币种和金额告诉发卡行，问银行有没有收到授权请求。银行查不到记录时，单凭网页提示还不能断定是银行拒绝了付款。',
        '如果银行拒绝了交易，可以询问具体原因，确认这张卡能否用于线上定期扣款。重试前，核对所在地和发卡地区是否都在支持范围内，再检查卡片有效期、可用额度、账单地址和邮编。',
      ] },
      { title: '结账页要求 3D Secure 验证', paragraphs: ['保留原结账页，检查浏览器有没有拦截验证窗口。在银行 App 里核对收款方和金额，按提示完成验证后再回结账页看结果。验证码填在银行的验证页面。'] },
      { title: '怎么确认会员有没有开通？', paragraphs: [
        '在 ChatGPT 网页版切回个人工作区，打开设置里的「账单」（Billing），查看当期收据和套餐。苹果或 Google Play 内购要查对应商店的购买记录。',
        '向 OpenAI 支持咨询官网订单时，说明付款在哪一步出了问题，附上报错原文和大致时间，注明时区。手机和网页都试过的话，把两次的情况分开写。',
      ] },
      { title: '官网付款失败，可以改用支付宝吗？', paragraphs: ['本站代充支持支付宝。先确认官网没有扣款成功，也没有生效或即将自动续费的订阅。如果你已经在本站付过款，直接到「我的订单」查进度，官网不需要再付一次。'] },
    ],
    sources: [
      { title: 'OpenAI 帮助中心 · 信用卡被拒', href: 'https://help.openai.com/en/articles/7232916-why-was-my-credit-card-declined' },
      supportedRegionsSource,
    ],
  },
  {
    slug: 'plus-to-pro', category: 'order', title: 'ChatGPT Plus 升级 Pro，剩下的天数能抵多少钱？',
    updated: '2026-12-27',
    keywords: 'Plus 升 Pro 差价 补差 抵扣 退款 剩余天数 扣款日 整月差价 升级当天费用',
    answer: '在本站选 Pro，先看商品页的升级条件和订单应付金额。通过官网或应用商店升级，旧套餐能抵多少钱，要看原平台的升级确认页。两档月费的差价是按整月算的。',
    nextHelp: 'renewal-before-expiry',
    sections: [
      { title: '原来的 Plus 在哪儿订的？', paragraphs: ['用开通 Plus 的账号登录 ChatGPT，在设置里打开「我的套餐」。如果上次是通过 Apple 或 Google Play 付款，回原商店查本期的到期日和下次扣款安排。'] },
      {
        title: '升级确认页上，哪个数字才是今天要付的钱？',
        paragraphs: ['看「本次应付」或含税合计，再核对生效日期。各平台的字段名称可能略有不同。'],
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
      { title: '为什么不能直接用两档月费相减？', paragraphs: ['以美国网页版为例，Plus 每月 20 美元，Pro 100 每月 100 美元。两者每月相差 80 美元。月中升级时，Plus 剩下的天数能抵多少钱，要看付款平台怎么结算。'] },
      { title: '只看到新套餐月价怎么办？', paragraphs: ['在商城切换 Pro 规格后，查看「你的订单」里的合计。页面没写抵扣金额，可以把当前套餐、到期日和想换的档位告诉客服，请客服帮你确认。如果原平台还开着自动续费，也要核对下次扣款时间。'] },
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
    answer: '用 ChatGPT 账号登录 Codex，支持扣点的任务可以用在本站购买的点数。用 API 密钥登录时，费用记在密钥所属组织的 API 账单里，Codex 点数不能抵扣这笔费用。',
    sections: [
      {
        title: '怎么查这笔费用是哪个任务产生的？',
        paragraphs: ['如果你用的是 Codex CLI，查一下当时选的登录方式。即使两边用同一个邮箱，点数和 API 费用也要分开查。'],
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
      { title: '请人帮忙查账，哪些信息可以发？', paragraphs: ['要核对本站购买的点数，' + contactOrderSupport + '查 API 费用时，请向 OpenAI API 支持提供项目名、请求编号和发生时间。'] },
    ],
    nextHelp: 'confirm-recharge',
    sources: [
      { title: 'OpenAI 使用指南 · Codex 登录方式与计费', href: 'https://learn.chatgpt.com/docs/auth' },
      { title: 'OpenAI 帮助中心 · API 用量和费用', href: 'https://help.openai.com/en/articles/10478918-reviewing-api-usage-and-costs' },
      { title: 'OpenAI 帮助中心 · 订阅赠额的领取条件和抵扣范围', href: 'https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions' },
    ],
  },
  {
    slug: 'duplicate-subscription', category: 'order', title: 'ChatGPT 苹果内购改网页续费，会扣两次钱吗？',
    updated: '2026-12-27',
    keywords: '苹果 Apple App Store iOS iPhone 网页 改用代充 换平台 重复订阅 扣了两次 自动续费 取消订阅 续费失败 补扣 退款',
    answer: '两边都在续费就可能扣两次。换到网页续费前，先在 iPhone 上取消 ChatGPT 自动续订，等这期会员到期，再用同一个账号登录网页版查看套餐。如果只想在电脑上用现有的会员，直接登录原账号就行。',
    nextHelp: 'after-sales',
    sections: [
      { title: '怎样确认苹果已经取消续订？', paragraphs: ['在 iPhone「设置」里点自己的名字，打开「订阅」，选中 ChatGPT，点「取消订阅」并确认。按 Apple 的说明，如果没有取消按钮，或到期提示显示为红色，表示订阅已经取消。卸载应用不会取消订阅。'] },
      { title: '苹果扣款失败，能马上改到网页上买吗？', paragraphs: [
        '先查苹果的订阅状态。即使 ChatGPT 暂时显示免费版，更新银行卡后，苹果仍可能补扣原来的续费款。此时如果又在网页开通，就可能同时有两份订阅。',
        '原订阅到期后，查看网页版的账单和套餐。如果网页上也有一份有效订阅，先核对起止日期。如果打算改在本站续费，按所选套餐的续费条件和订单提示的「可充值时间」办理。',
      ] },
      { title: '已经扣了两次，找谁处理？', paragraphs: [
        '对照两张收据上的收款方、订阅账号、商品和服务期限。如果确认同时订了两份，选定要保留的那份，再到另一个平台关闭自动续费。',
        '要退回多扣的那笔钱，请向收据上的收款方申请。苹果内购找 Apple，官网订阅找 OpenAI。申请能否通过由各平台审核。本站订单可以在「我的订单」里查询售后进度。',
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
