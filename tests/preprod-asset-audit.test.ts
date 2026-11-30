import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

test('preproduction audit retains public images referenced by bundled markup and JSX', t => {
  const dir = mkdtempSync(join(tmpdir(), 'storefront-assets-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const candidate = join(dir, 'candidate'), baseline = join(dir, 'baseline'), rollback = join(dir, 'rollback')
  mkdirSync(join(candidate, 'gallery'), { recursive: true })
  mkdirSync(baseline)
  writeFileSync(join(baseline, 'index.html'), '<title>previous</title>')
  writeFileSync(join(candidate, 'index.html'), '<script src="/app.js"></script>')
  writeFileSync(join(candidate, 'app.js'), [
    'const markup = \'<img alt="" src="/gallery/card.jpg"><img src="https://external.example/photo.png">\'',
    'const attributes = {src:"/gallery/animation.webp"}',
  ].join('\n'))
  const cli = fileURLToPath(new URL('../scripts/preprod/asset-audit.mjs', import.meta.url))
  const run = (...args: string[]) => spawnSync(process.execPath, [cli,'--candidate',candidate,...args], { encoding: 'utf8' })
  const missing = run()
  assert.equal(missing.status, 1)
  assert.deepEqual(JSON.parse(missing.stdout).candidate.assets.filter((a: {missing?: boolean}) => a.missing)
    .map((a: {path: string}) => a.path), ['/gallery/animation.webp','/gallery/card.jpg'])
  for (const name of ['card.jpg','animation.webp']) writeFileSync(join(candidate,'gallery',name), name)
  const complete = run('--baseline',baseline,'--build-compatible',rollback)
  assert.equal(complete.status, 0, complete.stderr)
  assert.equal(readFileSync(join(rollback,'index.html'),'utf8'), '<title>previous</title>')
  for (const name of ['card.jpg','animation.webp']) assert.equal(readFileSync(join(rollback,'gallery',name),'utf8'), name)
})
