import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { normalizeUrl } from '../src/utils/normalizeUrl.js'
import { checkPhishTank } from '../src/services/providers/phishTankService.js'

const originalFetch = globalThis.fetch
const originalApiUrl = process.env.PHISHTANK_API_URL
const originalApiKey = process.env.PHISHTANK_API_KEY

afterEach(() => {
  globalThis.fetch = originalFetch
  if (originalApiUrl === undefined) delete process.env.PHISHTANK_API_URL
  else process.env.PHISHTANK_API_URL = originalApiUrl
  if (originalApiKey === undefined) delete process.env.PHISHTANK_API_KEY
  else process.env.PHISHTANK_API_KEY = originalApiKey
})

function configureProvider(fetchMock, apiKey) {
  process.env.PHISHTANK_API_URL = 'https://checkurl.phishtank.com/checkurl/'
  if (apiKey === undefined) delete process.env.PHISHTANK_API_KEY
  else process.env.PHISHTANK_API_KEY = apiKey
  globalThis.fetch = fetchMock
}

function providerResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  }
}

test('normalizes HTTP URLs and adds HTTPS when no protocol is supplied', () => {
  assert.deepEqual(normalizeUrl(' example.test/path?q=1 '), {
    original: 'example.test/path?q=1',
    normalizedUrl: 'https://example.test/path?q=1'
  })
  assert.equal(normalizeUrl('http://example.test').normalizedUrl, 'http://example.test/')
})

test('rejects unsupported, invalid, credentialed, and overlong URLs', () => {
  for (const value of [
    'ftp://example.test/file',
    'https://',
    'https://user:pass@example.test/',
    `https://example.test/${'a'.repeat(2048)}`
  ]) {
    assert.throws(() => normalizeUrl(value), (error) => error.statusCode === 400)
  }
})

test('sends an encoded request and maps a verified phishing result', async () => {
  let request
  configureProvider(async (url, options) => {
    request = { url, options }
    return providerResponse({
      meta: { status: 'success' },
      results: {
        url: 'https://example.test/',
        in_database: true,
        phish_id: 123,
        phish_detail_page: 'https://www.phishtank.com/phish_detail.php?phish_id=123',
        verified: 'y',
        valid: 'y'
      }
    })
  }, 'test-app-key')

  const result = await checkPhishTank('https://example.test/')
  const body = new URLSearchParams(request.options.body)
  assert.equal(String(request.url), 'https://checkurl.phishtank.com/checkurl/')
  assert.equal(request.options.method, 'POST')
  assert.equal(request.options.headers['Content-Type'], 'application/x-www-form-urlencoded')
  // assert.equal(request.options.headers['User-Agent'], 'CyberSense/1.0 (URL Security Checker)')
  assert.equal(request.options.headers['User-Agent'], 'phishtank/cybersense')
  assert.equal(body.get('url'), 'https://example.test/')
  assert.equal(body.get('format'), 'json')
  assert.equal(body.get('app_key'), 'test-app-key')
  assert.equal(result.provider_status, 'MALICIOUS')
  assert.equal(result.detected, true)
  assert.equal(result.phish_id, '123')
  assert.equal(result.raw_response.app_key, undefined)
})

test('does not require an API key and does not label unlisted URLs safe', async () => {
  let requestBody
  configureProvider(async (url, options) => {
    requestBody = new URLSearchParams(options.body)
    return providerResponse({
      meta: { status: 'success' },
      results: { url: 'https://example.test/', in_database: false }
    })
  })

  const result = await checkPhishTank('https://example.test/')
  assert.equal(requestBody.has('app_key'), false)
  assert.equal(result.provider_status, 'NOT_LISTED')
  assert.equal(result.detected, false)
  assert.equal(result.verified, null)
  assert.equal(result.valid, null)
})

test('maps verified but invalid reports to inconclusive', async () => {
  configureProvider(async () => providerResponse({
    meta: { status: 'success' },
    results: {
      in_database: true,
      verified: 'y',
      valid: 'n'
    }
  }))

  const result = await checkPhishTank('https://example.test/')

  assert.equal(result.provider_status, 'INCONCLUSIVE')
  assert.equal(result.detected, false)
})

test('maps unverified reports to pending review', async () => {
  configureProvider(async () => providerResponse({
    meta: { status: 'success' },
    results: {
      in_database: true,
      verified: 'n',
      valid: 'y'
    }
  }))

  const result = await checkPhishTank('https://example.test/')

  assert.equal(result.provider_status, 'PENDING_REVIEW')
  assert.equal(result.detected, false)
})

test('reports rate limits, bad credentials, timeouts, and malformed responses', async (t) => {
  await t.test('HTTP 509', async () => {
    configureProvider(async () => providerResponse({}, 509))
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => error.statusCode === 503)
  })
  await t.test('bad API credentials', async () => {
    configureProvider(async () => providerResponse({}, 401), 'invalid-key')
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => (
      error.statusCode === 502 && !error.message.includes('invalid-key')
    ))
  })
  await t.test('credentials rejected in provider metadata', async () => {
    configureProvider(async () => providerResponse({
      meta: { status: 'error', message: 'Invalid app_key: secret-value' }
    }), 'secret-value')
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => (
      error.statusCode === 502 && !error.message.includes('secret-value')
    ))
  })
  await t.test('timeout', async () => {
    configureProvider(async () => {
      throw Object.assign(new Error('timeout'), { name: 'TimeoutError' })
    })
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => error.statusCode === 504)
  })
  await t.test('invalid JSON', async () => {
    configureProvider(async () => ({
      ok: true,
      status: 200,
      json: async () => { throw new SyntaxError('invalid JSON') }
    }))
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => error.statusCode === 502)
  })
  await t.test('missing provider result', async () => {
    configureProvider(async () => providerResponse({ meta: { status: 'success' } }))
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => error.statusCode === 502)
  })
  await t.test('non-PhishTank endpoint cannot receive the API key', async () => {
    process.env.PHISHTANK_API_URL = 'https://attacker.example/check'
    process.env.PHISHTANK_API_KEY = 'secret-value'
    let requestSent = false
    globalThis.fetch = async () => {
      requestSent = true
      return providerResponse({})
    }
    await assert.rejects(checkPhishTank('https://example.test/'), (error) => error.statusCode === 500)
    assert.equal(requestSent, false)
  })
})
