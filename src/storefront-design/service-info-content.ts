// These entries have a contact or external action only. They never mount a checkout.
export const services = {
  'gpt-plus': {
    name: 'ChatGPT Plus', accent: '成品号', plan: 'Plus 个人账号', unit: '1 个月',
    intro: '含 1 个月 Plus 订阅，适合需要独立账号的用户。',
    note: '这是一个新账号，原账号的聊天记录不会转入。需要保留原有对话时，请选择给自己的账号充值。',
    action: '联系客服', caption: '客服人工发货，购买前请先确认库存与交付时间。',
    steps: [['确认需求', '确认需要的是新账号，还是为已有账号开通会员。'], ['联系客服', '与客服确认售价、可用时间和交付方式。'], ['领取账号', '按客服说明登录并核对订阅，如有问题请保留沟通记录。']],
  },
  'codex-sms': {
    name: 'Codex', accent: '接码', plan: '美国短信接码', unit: '外站服务',
    intro: '本站暂时缺货。需要接收美国手机短信时，可以前往外站查看服务。',
    note: '价格、库存和适用范围以外站页面为准。外站订单的交付和售后都由对方负责。',
    action: '前往外站购买', caption: '外站订单不会出现在本站的「我的订单」中。',
    steps: [['查看库存', '前往外站确认支持的服务和号码地区。'], ['核对费用', '购买前阅读外站的计费、有效期和退款说明。'], ['查看结果', '在外站查询订单，遇到问题请联系外站客服。']],
  },
  'claude-api': {
    name: 'Claude', accent: 'API', plan: 'Claude API', unit: '人工咨询',
    intro: '为应用或开发工具接入 Claude，先和客服确认可用的模型与接入方式。',
    note: '请说明你使用的工具和预计用量，方便客服核对适合的方案。无需发送密码或 API 密钥。',
    action: '咨询接入方案', caption: '报价和服务范围以客服确认为准。',
    steps: [['说明用途', '告诉客服你使用的工具、所需模型和大致用量。'], ['核对方案', '确认接口兼容性、计费方式和可用额度。'], ['按约定接入', '按客服提供的说明配置工具，并确认调用结果。']],
  },
  'gemini-pro': {
    name: 'Gemini', accent: 'Pro', plan: 'Gemini Pro', unit: '人工办理',
    intro: '按月或按年开通 Gemini Pro，先和客服确认账号要求和办理周期。',
    note: '两种周期都由客服人工处理，请确认费用和交付方式后再付款。',
    action: '联系办理', caption: '办理时间和交付细节请在付款前与客服确认。',
    steps: [['选择周期', '根据使用时间选择月付或年付。'], ['核对要求', '联系客服，确认账号条件、费用和预计办理时间。'], ['确认交付', '办理完成后核对订阅状态和有效期。']],
  },
} as const

export type InfoId = keyof typeof services

export function infoFromHash(hash: string): InfoId | undefined {
  if (!hash.startsWith('#info-')) return
  const id = hash.slice(6)
  if (Object.hasOwn(services, id)) return id as InfoId
}
