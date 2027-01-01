import type { PublicArticle } from './public-help.ts'

const screenshots = {
  menu: { image: 'menu', width: 1200, height: 613, alt: '头像菜单里的设置齿轮' },
  methods: { image: 'methods', width: 1200, height: 720, alt: '账户安全与登录页中的身份验证器应用和活动会话' },
  bind: { image: 'bind', width: 1200, height: 979, alt: '绑定验证器弹窗中的二维码区域和六位验证码输入框' },
  signin: { image: 'signin', width: 1080, height: 767, alt: '登录或注册窗口中的 Google 和 Apple 按钮' },
  otp: { image: 'otp', width: 1080, height: 767, alt: '邮箱验证页上的验证码输入框、继续和重新发送按钮' },
  billing: { image: 'billing', width: 620, height: 520, alt: '账户设置中位于使用情况下方的账单入口' },
}

const mfa = { title: 'OpenAI 帮助中心 · 设置多重身份验证与恢复访问', href: 'https://help.openai.com/en/articles/7967234-managing-multi-factor-authentication-mfa' }
const sessions = { title: 'OpenAI 帮助中心 · 管理活跃会话', href: 'https://help.openai.com/en/articles/20001257-managing-active-sessions-in-chatgpt' }
const login = { title: 'OpenAI 帮助中心 · 登录失败排查', href: 'https://help.openai.com/en/articles/7426629-why-cant-i-log-in-to-chatgpt' }
const verification = { title: 'OpenAI 帮助中心 · 邮件验证码与登录确认', href: 'https://help.openai.com/en/articles/9889414-why-am-i-being-asked-to-verify-my-login' }
const support = { title: 'OpenAI 帮助中心 · 如何联系支持团队', href: 'https://help.openai.com/en/articles/6614161-how-can-i-contact-support' }
const cancel = { title: 'OpenAI 帮助中心 · 取消 ChatGPT 订阅', href: 'https://help.openai.com/en/articles/7232927-canceling-your-chatgpt-subscription' }
const refund = { title: 'OpenAI 帮助中心 · 退款条件与申请步骤', href: 'https://help.openai.com/en/articles/7232895-how-do-i-request-a-refund-for-my-chatgpt-subscription' }
const receipts = { title: 'OpenAI 帮助中心 · 历史账单和应用商店收据', href: 'https://help.openai.com/zh-hans-cn/articles/12356340-finding-past-chatgpt-invoices' }
const memory = { title: 'OpenAI 帮助中心 · 查看和管理记忆', href: 'https://help.openai.com/en/articles/8590148-memory-in-chatgpt' }
const temporary = { title: 'OpenAI 帮助中心 · 临时聊天与个性化设置', href: 'https://help.openai.com/en/articles/8914046-temporary-chat-in-chatgpt' }

export const chatgptGuides: readonly PublicArticle[] = [
  {
    slug: 'chatgpt-2fa', category: 'login', title: 'ChatGPT 两步验证怎么开？用验证器设置 2FA',
    updated: '2027-01-01',
    keywords: '开启两步验证 两因素认证 双重验证 二步验证 MFA 谷歌验证器 Google Authenticator 扫码 动态码 备用方式',
    answer: '在 ChatGPT 打开「设置 → 安全与登录」，找到多重身份验证（MFA），选择验证器应用。用手机验证器扫页面上的二维码，再把应用生成的六位动态码填回 ChatGPT，完成绑定。',
    steps: { title: '开启步骤', items: ['电脑打开设置', '启用验证器', '手机扫码', '输入动态码'] },
    sections: [
      { title: '用电脑和手机怎么配合？', paragraphs: [
        '在电脑上登录要保护的 ChatGPT 账号，先到「设置 → 账户」核对邮箱。',
        { ...screenshots.menu, caption: '点左下角头像，选择带齿轮图标的「设置」。' },
        '再进 Security and login，选择 Authenticator app，把二维码留在电脑屏幕上。',
        { ...screenshots.methods, caption: '左侧选「账户安全与登录」，右侧打开「身份验证器应用」开关。' },
        '在手机上的 Google Authenticator 等验证器里添加账号，选择扫描二维码。找到刚添加的 OpenAI 条目，把当前的六位数填回电脑上的设置页。二维码和动态码都只供你本人使用。',
        { ...screenshots.bind, caption: '请扫自己页面上的二维码，填入手机生成的当前验证码。图里的码仅作界面示例。' },
      ] },
      { title: '怎么知道已经设置成功？', paragraphs: [
        '回到安全设置，确认验证器已启用。保留当前窗口，另开一个隐私窗口，用原来的方式登录同一账号。出现验证请求时，输入验证器当时显示的码。以后每次都取新码，不用记住今天这串数字。',
        '如果账号还提供通行密钥或手机推送等选项，可以再配一种换手机时也能用的方式。可选项因设备和账号而异。设了多种方式后，登录时可以按提示切换。',
      ] },
      { title: '开启后，旧电脑上的 ChatGPT 会退出吗？', paragraphs: [
        '已经登录的设备会保留会话。如果你在公用电脑上忘了退出，回到安全设置，打开「活跃会话」单独退出那台设备。怀疑有人在用你的账号时，还应检查登录方式并更改密码。',
      ] },
    ],
    nextHelp: 'chatgpt-authenticator-recovery',
    sources: [mfa, sessions],
  },
  {
    slug: 'chatgpt-authenticator-recovery', category: 'login', title: '换手机后 ChatGPT 验证器丢了，怎么找回账号？',
    updated: '2027-01-01',
    keywords: '2FA 丢失 MFA 找回 手机丢了 验证器没了 恢复登录 验证码在哪里 换机 旧手机 申诉',
    answer: '旧手机还在，先用旧验证器登录，再设置并测试新手机上的验证方式。旧手机已经不能用，就在登录页选「尝试其他方式」。所有已绑定的方式都失效时，可以请 OpenAI 核实能否一次性恢复。',
    steps: { title: '按顺序核对可用方式', items: ['旧设备或密码管理器', '已绑定的备用方式', '官方恢复资格'] },
    sections: [
      { title: '先看看验证码存在哪台设备', paragraphs: [
        '查一下自己仍能使用的手机、平板上的验证器和密码管理器。如果以前用苹果的「密码」保存过验证码，也去那里找找。条目可能叫 OpenAI，也可能用了账号邮箱或自己起的名字。',
      ] },
      { title: '按手里还剩的登录方式处理', paragraphs: [], checklist: {
        columns: ['还能用什么', '下一步'],
        rows: [
          ['旧手机上的动态码', '登录后打开「设置 → 安全与登录」，按提示管理验证器。在新设备上成功登录一次，再抹掉旧手机。'],
          ['另一种已启用的验证方式', '点 Try another method，选自己能用的通行密钥、推送等方式。登录后更新原来的验证设置。'],
          ['只有账号邮箱', '联系 OpenAI 支持，说明丢失了哪种验证方式、能否收取账号邮件，请对方核实一次性恢复资格。'],
          ['公司或学校的账号', '使用 Business、Enterprise 或 Edu 时，请工作区管理员参与并批准恢复请求。'],
        ],
      } },
      { title: '为什么能收邮件，仍过不了两步验证？', paragraphs: [
        '邮箱验证码不能常规替代已绑定的 MFA。只有符合条件并通过核验后，登录页才会提供一次性邮件恢复选项。这次机会用过后无法再用。恢复登录后，按提示设置自己能用的备用方式。',
        '如果之前加入了高级账号安全计划，丢失的是通行密钥或安全密钥，请按该计划的要求使用恢复密钥。不要把恢复密钥、动态码或绑定二维码发给别人。',
      ] },
    ],
    nextHelp: 'chatgpt-active-sessions',
    sources: [mfa, support],
  },
  {
    slug: 'chatgpt-active-sessions', category: 'login', title: 'ChatGPT 怎么查看登录设备，远程退出其他电脑？',
    updated: '2027-01-01',
    keywords: '退出所有设备 全部登出 强制下线 异地登录 账号被盗 活动会话 Active sessions Log out all',
    answer: '在「设置 → 安全与登录 → 活跃会话」找到要退出的电脑，点「退出」并确认。认不出是哪台时，可以退出所有会话。当前设备也会退出，其他设备最多可能需要 30 分钟才生效。',
    steps: { title: '查看设备', items: ['设置', '账户安全与登录', '活动会话', '选择设备'] },
    sections: [
      { title: '只想退出酒店电脑，怎么认出那一行？', paragraphs: [
        '先找到标有 Current session 的当前设备，再比对其他行的浏览器、设备类型和登录时间。例如你昨晚在酒店用过 Windows 上的 Chrome，就先找符合这两个条件的记录。位置只是大致范围，单凭城市名不能判断账号被盗。',
        { ...screenshots.methods, caption: '找画面中间偏下的「登录会话 → 活动会话」。上方红框标出的是另一个功能。' },
        '点目标行的 Log out 并确认。若出现 Log out and remove，确认后还会从受信任设备中移除它。当前会话那一行没有退出按钮，要退出本机可以用账号菜单。',
      ] },
      { title: '看到了陌生设备，该做什么？', paragraphs: [
        '用可信设备检查登录方式，使用密码登录的请及时改密。在活跃会话里选择 Log out all，确认退出所有设备。重新登录后检查验证设置。单独开启两步验证不会结束已有会话。',
      ] },
      { title: '为什么看不到某些登录记录？', paragraphs: [
        '这里列的是仍有效的会话，已退出的历史记录、第三方应用连接和 Codex CLI 登录都不在列表里。关联组织单点登录（SSO）的账号可能没有这个入口，可以联系组织管理员。',
      ] },
    ],
    sources: [sessions, mfa],
  },
  {
    slug: 'chatgpt-login', category: 'login', title: 'ChatGPT 登录不了，提示 Wrong authentication method 怎么办？',
    updated: '2027-01-01',
    keywords: '登录失败 登录方式错误 无法登录 登不上 Google登录 Apple登录 Microsoft Checking your browser 一直转圈 注册过',
    answer: '这个提示通常表示所选登录方式没有在该账号上启用。回到登录页，选注册时用的 Google、Apple、Microsoft 或邮箱入口，再确认选中了原来的账号。',
    sections: [
      { title: '明明收到了收据，为什么邮箱登录失败？', paragraphs: [
        '手机还能打开原来的对话时，先别退出。在账户设置里看登录邮箱，再和电脑上选中的账号核对。应用商店发收据的邮箱可能只用来付款。',
        '例如，在 iPhone 上用 Apple 注册时选了「隐藏邮件地址」，你能在私人邮箱收到转发邮件，但 ChatGPT 账号里可能显示苹果的中转地址。这时在电脑上点「使用 Apple 继续」，选原来的 Apple 账户。',
        { ...screenshots.signin, caption: '使用 Google 或 Apple 注册的人，登录时也要选相应入口。' },
      ] },
      { title: '从哪一步开始出错？', paragraphs: [], checklist: {
        columns: ['页面提示', '可以先试什么'],
        rows: [
          ['邮箱已经注册', '回到登录页，使用原有账号登录。再注册一个账号无法找回旧对话。'],
          ['自动选中了另一个 Google 账号', '开隐私窗口重新登录，出现账号选择页时核对完整邮箱。'],
          ['一直在检查浏览器', '用另一款浏览器测试。若只在公司网络反复验证，记录时间和提示，请 IT 同事检查。'],
          ['已要求输入验证码', '看提示说的是邮件、手机推送还是验证器。它们各有入口，反复重设密码解决不了收码问题。'],
        ],
      } },
      { title: '原来的登录方式也不行', paragraphs: [
        '向 OpenAI 支持说明所用登录方式、报错原文，以及手机和网页能否分别登录。需要找回付费账号时，准备购买日期、购买平台和收据编号即可。无需提供密码和验证码。',
      ] },
    ],
    nextHelp: 'chatgpt-login-code',
    sources: [login, verification, support],
  },
  {
    slug: 'chatgpt-login-code', category: 'login', title: 'ChatGPT 收不到邮箱验证码，或验证码一直无效怎么办？',
    updated: '2027-01-01',
    keywords: '收不到验证码 验证码收不到 邮件没收到 OTP 验证码错误 验证码过期 手机推送 登录确认',
    answer: '登录页写着「查看邮箱」时，核对收件地址、垃圾邮件和拦截名单，再申请一次新码，只用最新一封。页面要求验证器动态码时，打开之前绑定的验证器，等邮件也收不到这串码。',
    sections: [
      { title: '几封邮件一起到，填哪一封？', paragraphs: [
        '比如你先后点了三次重发，三封邮件可能挤在同一个邮件会话里。展开会话，按发送时间找最新一封，及时输入。如果已经提示尝试次数过多，等锁定解除后再申请新码。',
        { ...screenshots.otp, caption: '图中是注册时的邮件验证页。登录时如果也提示查收邮件，核对收件地址后再输入最新验证码。' },
      ] },
      { title: '收件箱和垃圾邮件里都没有', paragraphs: [
        '先确认你查的是 ChatGPT 账号邮箱。检查自动归档、过滤规则和发件人黑名单。如果登录页显示的是手机确认请求，请打开已登录的 ChatGPT 手机应用，核对请求后再确认。',
        '若页面提供改用邮件验证的选项，可以按提示切换。已开启两步验证的账号仍可能要求额外验证。一直收不到邮件时，可将出错时间和页面提示告诉 OpenAI 支持。',
      ] },
      { title: '没有登录，却收到验证码或确认通知', paragraphs: [
        '在手机上拒绝陌生登录请求，不把验证码转发给任何人。从自己常用的入口打开 ChatGPT，检查活跃会话和登录方式。使用密码的账号请及时更改密码。',
      ] },
    ],
    nextHelp: 'chatgpt-authenticator-recovery',
    sources: [verification, mfa, sessions],
  },
  {
    slug: 'chatgpt-cancel-subscription', category: 'billing', title: 'ChatGPT 怎么取消自动续费？网页、iPhone 和安卓分别在哪关？',
    updated: '2027-01-01',
    keywords: '怎么取消订阅 关闭自动续费 退订 停止扣费 取消会员 Plus Pro 苹果 Google Play 安卓 到期时间',
    answer: '看上次是谁收的款。官网订阅在 ChatGPT 网页版的「设置 → 账单」里取消，苹果内购和 Google Play 订阅分别回原商店取消。建议至少提前 24 小时操作，卸载应用不会停止续费。',
    sections: [
      { title: '换了手机，应该去哪里取消？', paragraphs: [
        '例如，原先在 iPhone 里通过苹果付款，现在改用安卓手机，续费仍由苹果管理。在 Google Play 找不到这笔订阅很正常。先查上次的电子收据，确认当时付款的账户。',
        { ...screenshots.billing, caption: '通过网页订阅的用户，先在设置中打开「账单」。手机内购请看下表。' },
      ], checklist: {
        columns: ['收据对应的渠道', '关闭续订的入口'],
        rows: [
          ['ChatGPT 网页个人订阅', '登录原账号，打开 Settings → Billing，找到 Cancel plan，选择取消并按提示确认。'],
          ['Apple App Store', '在 iPhone 或 iPad 打开系统设置，点自己的名字 → 订阅 → ChatGPT → 取消订阅，确认操作。'],
          ['Google Play', '用付款的 Google 账号打开 Play 商店的「订阅」，选 ChatGPT → 取消订阅，完成确认。'],
          ['自助购买的 Business', '由工作区所有者切换到对应工作区，进「工作区设置 → 账单 → 套餐」，查看终止日期和成员影响，再确认。'],
        ],
      } },
      { title: '已经取消，为什么还能用 Plus？', paragraphs: [
        '普通退订后，本期权益通常保留到计费周期结束。回原平台看是否还会续订，记下到期日。如果页面仍列着下一次扣款，检查有没有漏掉最后一步确认，或另一个平台还有订阅。',
      ] },
      { title: '进不了原来的 ChatGPT 账号怎么办？', paragraphs: [
        '应用商店订阅可以直接通过付款的商店账号管理。官网直接扣款且原邮箱已经停用时，请联系 OpenAI 支持，按要求核对账单。不要发送完整卡号。如果已经扣了下一期的钱，需要另外申请退款。',
      ] },
    ],
    nextHelp: 'chatgpt-refund',
    sources: [cancel, receipts, support],
  },
  {
    slug: 'chatgpt-refund', category: 'billing', title: 'ChatGPT Plus 或 Pro 刚扣款，怎么申请退款？',
    updated: '2027-01-01',
    keywords: '忘记取消 自动续费退款 误扣费 退款申请 退钱 退会员 苹果退款 安卓退款 Google Play requires_login',
    answer: '官网和 Google Play 购买的个人订阅，用被扣款的 ChatGPT 账号登录 OpenAI 帮助中心，通过聊天窗口申请。苹果内购向 Apple 申请。取消续费只管以后的扣款，能否退回这笔钱要另行审核。',
    steps: { title: '申请前先对照收据', items: ['官网或 Google Play → OpenAI 支持', '苹果内购 → Apple', '商城订单 → 原订单客服'] },
    sections: [
      { title: '先找到实际扣钱的那笔订单', paragraphs: [
        '把收据上的日期、金额、币种和订单号记下来。Google Play 如果同时出现零元记录和付费记录，请找原来的付费订单。单独一笔零元记录不能证明钱已经退回。',
      ] },
      { title: '按购买渠道提交申请', paragraphs: [
        '官网或 Google Play 订阅，打开 help.openai.com，核对登录账号，点右下角聊天图标。遇到 requires_login 或找不到订阅的提示，重新登录被扣款的账号，再打开聊天窗口。',
        '苹果内购，登录 reportaproblem.apple.com，选「请求退款」，填写原因，选中对应的 ChatGPT 订阅并提交。找不到交易时，先对照收据确认 Apple 账户。',
        '本站的商城订单，请在「我的订单」里打开原订单联系客服。商城订单号和应用商店的收据编号不能混用。',
      ] },
      { title: '忘记取消就能退吗？', paragraphs: [
        '不一定。按 OpenAI 的个人订阅退款说明，本期尚未使用、扣款后七天内联系支持的用户，可以请求酌情审核。使用情况、以往退款记录等都会影响结果。各地适用的退款规则可能不同，苹果内购按 Apple 的流程审核。',
        '申请时可以这样写，按实际情况填空。「我在［日期］通过［平台］支付了［金额和币种］，订单号是［编号］。申请退款的原因是［具体情况］，本期使用情况是［如实填写］。我了解退款后对应的订阅权益通常会结束，请帮我核对能否退款。」',
      ] },
    ],
    nextHelp: 'after-sales',
    sources: [refund, { title: 'Apple 支持 · 请求退还购买项目的款项', href: 'https://support.apple.com/zh-cn/118223' }, support],
  },
  {
    slug: 'chatgpt-unknown-charge', category: 'billing', title: '银行卡上有一笔陌生的 OpenAI 扣款，怎么查来源？',
    updated: '2027-01-01',
    keywords: 'ChatGPT 查账单 不明扣款 未授权扣款 盗刷 账单在哪看 历史发票 API 费用 收据 扣款记录',
    answer: '怀疑盗刷时，立即联系银行或发卡机构，并通过 OpenAI 官方欺诈活动表单报告。只是想不起买过什么，可以拿扣款日期、金额和币种，分别核对 ChatGPT 订阅收据和 API 购买记录。',
    sections: [
      { title: '个人账单里没记录，还能在哪儿找？', paragraphs: [
        '同一张卡可能给多个服务付过款。比如你既订阅了 Plus，又给开发项目买过 API 额度，这两笔钱需要分开查。',
        { ...screenshots.billing, caption: '从「账单」查看网页个人订阅的历史发票。' },
      ], checklist: {
        columns: ['可能的用途', '核对位置'],
        rows: [
          ['网页版个人会员', '在 ChatGPT「设置 → 账单」找到发票，点「查看全部」，逐笔比较付款日期和金额。'],
          ['手机内购', '用付款的 Apple 或 Google 账户查购买记录。应用商店的收据不会出现在网页版个人发票列表里。'],
          ['Business 工作区', '请所有者切换到对应工作区，在工作区设置里查账单和发票。'],
          ['API 额度', '进入实际被扣款的 API 组织，打开 Billing history，对照购买记录。'],
        ],
      } },
      { title: '查完还是对不上', paragraphs: [
        '确认其他获授权的持卡人有没有付过这笔钱。仍然无法识别的交易，请联系 OpenAI 支持。怀疑有人冒用时，及时联系银行，在下方官方报告说明中打开 Fraudulent Activity 表单。若已向银行提出争议，写明处理状态和是否已收到退款。',
        '发现账号也有异常时，尽快检查登录设备并保护账号。官方需要核实未经授权的交易，提交报告不代表退款已经获批。',
      ] },
    ],
    nextHelp: 'chatgpt-active-sessions',
    sources: [
      { title: 'OpenAI 帮助中心 · 报告可疑交易和欺诈活动表单入口', href: 'https://help.openai.com/en/articles/7242625-report-fraudulent-chatgpt-or-api-credit-purchase-charges' },
      receipts, support,
    ],
  },
  {
    slug: 'chatgpt-memory', category: 'usage', title: 'ChatGPT 记忆怎么删除？为什么删了聊天还记得？',
    updated: '2027-01-01',
    keywords: '记忆怎么关 关闭记忆 清除记忆 长期记忆 Memory 已保存的记忆 管理记忆 参考聊天记录 个性化',
    answer: '删掉聊天后，单独保存的记忆可能还在。打开「设置 → 个性化 → 记忆」，查找并删除对应内容。如果相同信息还写在其他对话、文件或自定义指令里，也要逐处检查。',
    steps: { title: '查找记忆来源', items: ['设置', '个性化', '记忆', '检查摘要或已保存条目'] },
    sections: [
      { title: '换了工作，回答里还提到老公司怎么办？', paragraphs: [
        '可以先问「关于我的工作，你记得哪些信息？」再打开 Memory，看看页面提供的是记忆摘要还是已保存的记忆列表。摘要只展示一部分信息，没看到公司名也值得查一下资料来源。',
        '如果只想更正职位，在记忆摘要里选中旧内容，写清变更。想删掉公司名称，就在记忆管理里删除对应条目，再查原来发过的简历、聊天和归档对话。文件仍需保留时，可以换成去掉公司名的版本。',
      ] },
      { title: '几个相似的开关分别影响什么？', paragraphs: [], checklist: {
        columns: ['你点的选项', '还会留下什么'],
        rows: [
          ['不再提及', '以后会减少提到这条信息，原始资料仍在。'],
          ['关闭参考聊天记录', '过去的聊天仍能打开，单独保存的记忆也会保留。'],
          ['关闭记忆', '聊天记录仍在。以后重新打开时，系统可能从保留的历史聊天中重新提取信息。'],
        ],
      } },
      { title: '怎样检查改动有没有生效？', paragraphs: [
        '另开一段普通对话，不在问题里带上旧公司名，请它根据已知信息写一句职业介绍。如果还出现旧称，检查当前项目说明和自定义指令。记忆更新可能有延迟，一次回答也无法证明所有来源都已删除。',
      ] },
    ],
    nextHelp: 'chatgpt-temporary-chat',
    sources: [memory],
  },
  {
    slug: 'chatgpt-temporary-chat', category: 'usage', title: 'ChatGPT 临时聊天怎么开？会留下记录或使用记忆吗？',
    updated: '2027-01-01',
    keywords: '临时对话 Temporary Chat 不保存聊天记录 隐私模式 无痕聊天 关闭训练 数据控制 个性化',
    answer: '新建空白对话，选择「临时聊天」，看到临时标记后再输入。保持临时状态时，对话不进历史记录，也不会新建或更新记忆。如果不想引用已有偏好，发第一条消息前还要看个性化选项。',
    steps: { title: '第一条消息发出前', items: ['新建空白对话', '选择临时聊天', '检查个性化选项', '确认临时标记'] },
    sections: [
      { title: '想看看陌生读者会怎样理解一封邮件', paragraphs: [
        '如果页面提供 Personalized 和 Unpersonalized，选后者再粘贴去掉姓名的草稿。可以问「只根据这封邮件，收件人要做什么，最晚哪天回复？没写清楚的地方请指出来。」',
        '选个性化时，临时聊天仍可使用已有记忆、自定义指令和插件。选非个性化时，本次对话会关掉这几项。发出第一条消息后，想换选项就重新开一段临时聊天。',
      ] },
      { title: '关掉窗口后还能找回来吗？', paragraphs: [
        '没有保存的临时聊天，离开后无法从历史列表重新打开。如果界面提供保存选项，保存后它会变成普通聊天，按账号的个性化和模型改进设置处理。需要留底的内容可以在离开前单独保存。',
      ] },
      { title: '想保留聊天，又不想用于模型训练', paragraphs: [
        '个人账号可以打开「设置 → 数据控制」，关掉 Improve the model for everyone，继续用普通聊天保留历史。临时聊天在保持临时状态期间不会用于改进模型，但出于安全目的，OpenAI 可能保留副本最多 30 天。通过外部服务发送的资料还受接收方的隐私规则约束。',
      ] },
    ],
    sources: [temporary, { title: 'OpenAI 帮助中心 · 数据控制和模型改进设置', href: 'https://help.openai.com/en/articles/7730893-data-controls-in-chatgpt' }],
  },
  {
    slug: 'chatgpt-projects', category: 'usage', title: 'ChatGPT 项目怎么用？把文件、指令和旧对话放进同一个项目',
    updated: '2027-01-01',
    keywords: 'Projects 新建项目 项目指令 移动聊天 项目记忆 仅限项目 上传文件 周报模板',
    answer: '在网页版侧栏找到「项目」，点旁边的加号新建项目。把会重复用到的文件放进项目，固定要求写进项目设置。旧对话可以从菜单里选「移至项目」，以后在项目里开新对话就能沿用这些资料。',
    steps: { title: '周报项目示例', items: ['添加模板和记录', '写入项目指令', '新建对话', '核对日期与出处'] },
    sections: [
      { title: '用每周都要写的周报试一次', paragraphs: [
        '建一个叫「产品周报」的项目，放入一份空白周报模板，再加一份去掉个人信息的本周记录。文件名里写上日期，便于区分新旧版本。',
        '点项目右上角的「… → 项目设置」，把这段话填入指令栏。「沿用周报模板的栏目。每项进展标明来源文件和日期。只把本周记录里明确写了已完成的事项列入成果。缺少负责人或时间的任务放进待确认清单。」',
        '在项目里新开对话，要求「根据本周记录写周报」。核对时挑一条上周完成、本周没提的任务，看看有没有被误写成本周成果。下周更新记录，再开一段对话即可。',
      ] },
      { title: '已有对话怎么移进来？', paragraphs: [
        '打开旧对话菜单，点 Move to project，选择「产品周报」。移入后会采用项目的指令和文件。用自定义 GPT 创建的聊天不能直接移入，可以在项目内新开对话，只带入必要的结论。',
      ] },
      { title: '怎样让不同项目的资料分开？', paragraphs: [
        '在项目设置的记忆选项里选「仅限项目」。项目内的聊天可以参考同一项目的其他对话，不引用项目外对话或个人已保存记忆。项目指令优先于全局自定义指令。共享项目前，先逐一检查成员能看到的文件和对话。',
      ] },
    ],
    nextHelp: 'chatgpt-memory',
    sources: [{ title: 'OpenAI 帮助中心 · 项目设置、文件与共享', href: 'https://help.openai.com/en/articles/10169521-projects-in-chatgpt' }, memory],
  },
  {
    slug: 'chatgpt-network-error', category: 'usage', title: 'ChatGPT 一直转圈、回答中断或提示 Network error 怎么办？',
    updated: '2027-01-01',
    keywords: 'Something went wrong A network error occurred 网络错误 无法生成 一直思考 卡住了 没反应 网页打不开 生成失败 websocket',
    answer: '先保留还没发出的文字，查看 OpenAI 服务状态。只有一段长对话卡住时，新开对话测试一句短问题。所有对话都报错，再用隐私窗口和另一台设备对照，判断问题出在对话、浏览器还是网络。',
    steps: { title: '逐步缩小问题范围', items: ['查看服务状态', '新对话试短问题', '用隐私窗口对照', '换设备或网络'] },
    sections: [
      { title: '哪一步能重现问题？', paragraphs: [
        '每次只换一个条件，用同一句不含个人资料的问题测试，例如「把 90 分钟换算成小时」。这样更容易看出哪一步起了作用。',
      ], checklist: {
        columns: ['看到的情况', '下一步'],
        rows: [
          ['一直停在生成中', '等 30 到 60 秒仍无变化时，点停止生成，再试一次重新生成。'],
          ['短问题正常，原对话一直卡住', '保留最新草稿和已经确定的结论，带到新对话继续。只附这次要用的文件。'],
          ['普通窗口报错，隐私窗口正常', '检查浏览器扩展和站点缓存。清理站点数据前，确认自己能重新登录。'],
          ['同一网络多台设备都报错', '查看服务状态，再用其他可用网络测试。若只在单位网络遇到问题，记录报错交给 IT 同事。'],
        ],
      } },
      { title: '要从长对话接着写，怎么交代进度？', paragraphs: [
        '例如「我们在改一份活动通知。时间和地点已定，下面是最新稿。这次只改报名说明，保留原有日期和费用。缺资料的地方先问我。」把稿件附在后面，再对照原文检查数字。',
      ] },
      { title: '换设备也失败，需要记录什么？', paragraphs: [
        '记下出错时间和时区、使用的模型、错误原文，以及新对话和旧对话的测试结果。通过 OpenAI 帮助中心联系支持，截图只保留必要提示，先遮掉私人内容。',
      ] },
    ],
    nextHelp: 'chatgpt-login',
    sources: [
      { title: 'OpenAI 服务状态', href: 'https://status.openai.com/' },
      { title: 'OpenAI 帮助中心 · 常见报错与生成卡住', href: 'https://help.openai.com/en/articles/7996703-troubleshooting-chatgpt-error-messages' },
      support,
    ],
  },
]
