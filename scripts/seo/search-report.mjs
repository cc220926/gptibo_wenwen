// Usage: node scripts/seo/search-report.mjs <private production config.json> [days]
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
const [config, period = '28'] = process.argv.slice(2)
const days = Number(period)
if (!config || !Number.isInteger(days) || days < 1 || days > 90) throw new Error('Supply a private Wrangler JSON config and a period of 1–90 days')
const { account_id: account } = JSON.parse(readFileSync(config, 'utf8'))
if (!/^[a-f0-9]{32}$/.test(account)) throw new Error('Invalid account')
const { token } = JSON.parse(execFileSync('node_modules/.bin/wrangler', ['auth', 'token', '--json', '-c', config], { encoding: 'utf8' }))
if (!/^[A-Za-z0-9._~+/=-]+$/.test(token)) throw new Error('Wrangler login required')
const sql = `SELECT index1 AS site, blob1 AS source, blob2 AS landing,
  SUM(_sample_interval) AS requests FROM wenwen_search
  WHERE timestamp >= NOW() - INTERVAL '${days}' DAY
  GROUP BY site, source, landing ORDER BY requests DESC LIMIT 500 FORMAT JSON`
const response = execFileSync('curl', ['-q', '-fsS', '--max-time', '30', '--config', '-', '--data-binary', sql,
  'https://api.cloudflare.com/client/v4/accounts/' + account + '/analytics_engine/sql'], {
  input: 'header = "Authorization: Bearer ' + token + '"\n', encoding: 'utf8',
})
console.table(JSON.parse(response).data)
