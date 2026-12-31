export const socialPlatforms = {
  threads: 'Threads', xhs: '小红书', x: 'X', wechat: '微信', wechat_channels: '视频号',
  douyin: '抖音', bilibili: '哔哩哔哩', zhihu: '知乎', weibo: '微博', telegram: 'Telegram',
  reddit: 'Reddit', facebook: 'Facebook', instagram: 'Instagram',
}
export type SocialPlatform = keyof typeof socialPlatforms
export type SocialTag = { platform: SocialPlatform; medium?: string; campaign?: string; content?: string }

// Identifiers only. Never forward a URL, arbitrary query string or post text.
function socialLabel(value: unknown) {
  return typeof value === 'string' && /^[a-zA-Z0-9\u4e00-\u9fff][a-zA-Z0-9_\u4e00-\u9fff-]{0,63}$/.test(value) ? value : undefined
}

export function socialTag(value: unknown): SocialTag | undefined {
  if (!value || typeof value !== 'object') return
  const { platform, medium, campaign, content } = value as SocialTag
  if (typeof platform !== 'string' || !Object.hasOwn(socialPlatforms, platform)) return
  return { platform, medium: socialLabel(medium), campaign: socialLabel(campaign), content: socialLabel(content) }
}
