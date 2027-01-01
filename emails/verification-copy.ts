import { emailBrand } from './brand.ts'

export const verificationCopy = {
  'admin-login': {
    subject: '__RECHARGE_BRAND_NAME__ · 管理后台登录验证码',
    label: '管理后台',
    title: '验证管理员登录',
    description: '请在管理后台输入下方邮箱验证码，并填写管理员用户名和验证器中的 2FA 验证码。三项验证通过后才能登录。',
    link: emailBrand.admin,
    linkLabel: '返回管理后台',
  },
  'partner-welcome': {
    subject: '__RECHARGE_BRAND_NAME__ · 欢迎加入，你的代理工作台已准备好',
    label: '代理工作台',
    title: '你的代理账号已开通',
    description: '欢迎加入 __RECHARGE_BRAND_NAME__。你的专属推广链接已生成，工作台也已准备就绪。登录后，即可设置商品售价、分享推广链接，管理订单与收益。',
    link: emailBrand.workspace,
    linkLabel: '登录代理工作台',
  },
  'partner-login': {
    subject: '__RECHARGE_BRAND_NAME__ · 代理登录验证码',
    label: '代理工作台',
    title: '登录你的工作台',
    description: '请在登录页面输入下方验证码，继续管理商品、订单与收益。',
    link: emailBrand.workspace,
    linkLabel: '返回代理工作台',
  },
  'order-recovery': {
    subject: '__RECHARGE_BRAND_NAME__ · 订单找回验证码',
    label: '订单服务',
    title: '找回你的订单',
    description: '请在订单找回页面输入下方验证码，查看此邮箱关联的订单与服务进度。',
    link: emailBrand.orders,
    linkLabel: '返回我的订单',
  },
} as const

export type VerificationKind = keyof typeof verificationCopy
