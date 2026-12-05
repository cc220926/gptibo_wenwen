import assert from 'node:assert/strict'
import test from 'node:test'
import redirect from '../worker/www-redirect.ts'

test('www redirects HTTP and HTTPS GETs and HEADs to the primary HTTPS origin', () => {
  for (const method of ['GET', 'HEAD']) {
    for (const [input, target] of [
      ['https://www.gptpay1688.com/', 'https://gptpay1688.com/'],
      ['http://www.gptpay1688.com:8080/product/chatgpt?ref=a%2Bb&level=1&level=2',
        'https://gptpay1688.com/product/chatgpt?ref=a%2Bb&level=1&level=2'],
      ['https://www.gptpay1688.com//example.net/%E8%AE%A2%E5%8D%95?x=%2F',
        'https://gptpay1688.com//example.net/%E8%AE%A2%E5%8D%95?x=%2F'],
    ]) {
      const response = redirect.fetch(new Request(input, { method }))
      assert.equal(response.status, 301)
      assert.equal(response.headers.get('Location'), target)
    }
  }
})

test('the redirect rejects writes and only handles the exact www hostname', () => {
  const write = redirect.fetch(new Request('https://www.gptpay1688.com/api/orders', { method: 'POST' }))
  assert.equal(write.status, 405)
  assert.equal(write.headers.get('Allow'), 'GET, HEAD')
  assert.equal(write.headers.get('Location'), null)

  for (const host of ['gptpay1688.com', 'other.gptpay1688.com', 'www.gptpay1688.com.example.net']) {
    const response = redirect.fetch(new Request('https://' + host + '/'))
    assert.equal(response.status, 404)
    assert.equal(response.headers.get('Location'), null)
  }
})
