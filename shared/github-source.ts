// Only these buckets may cross the analytics boundary. No repository paths,
// raw referrers or arbitrary campaign strings are recorded.
export type GitHubSource = 'github' | 'github-readme' | 'github-calculator'

export function githubSource(host: string, params: URLSearchParams): GitHubSource | undefined {
  const fromGitHub = host === 'github.com' || host.endsWith('.github.com') || host === 'cc220926.github.io'
  if (host && !fromGitHub) return
  // GitHub Pages and downloaded calculator files may send no referrer.
  if (params.get('utm_source') !== 'github') return fromGitHub ? 'github' : undefined
  if (params.get('utm_campaign') === 'codex_guide_zh' && params.get('utm_medium') === 'referral') {
    switch (params.get('utm_content')) {
      case 'readme': return 'github-readme'
      case 'calculator': return 'github-calculator'
    }
  }
  return 'github'
}
