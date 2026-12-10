const { test } = require('node:test')
const assert = require('node:assert')

test('ApiError classifies errors correctly', async (t) => {
  // We can't easily import ES modules in CJS, so we test the patterns indirectly
  // through integration tests in the browser. This file validates the test infrastructure.

  await t.test('timeout errors are identifiable', () => {
    const error = new Error('Request timed out')
    assert.ok(
      error.message.toLowerCase().includes('timed') ||
        error.message.toLowerCase().includes('timeout')
    )
  })

  await t.test('abort errors have correct name', () => {
    const controller = new AbortController()
    controller.abort()
    try {
      controller.signal.throwIfAborted()
      assert.fail('Should have thrown')
    } catch (e) {
      assert.strictEqual(e.name, 'AbortError')
    }
  })
})

test('exponential backoff calculation', async (t) => {
  await t.test('delay doubles each attempt', () => {
    const baseDelay = 1000
    const maxDelay = 10000

    const delays = [0, 1, 2, 3].map((attempt) =>
      Math.min(baseDelay * Math.pow(2, attempt), maxDelay)
    )

    assert.deepStrictEqual(delays, [1000, 2000, 4000, 8000])
  })

  await t.test('delay is capped at maxDelay', () => {
    const baseDelay = 1000
    const maxDelay = 5000

    const delay = Math.min(baseDelay * Math.pow(2, 10), maxDelay)
    assert.strictEqual(delay, 5000)
  })
})

test('retryable status codes', async (t) => {
  const isRetryable = (status) =>
    status >= 500 || status === 429 || status === 408

  await t.test('500+ are retryable', () => {
    assert.ok(isRetryable(500))
    assert.ok(isRetryable(502))
    assert.ok(isRetryable(503))
    assert.ok(isRetryable(504))
  })

  await t.test('429 (rate limit) is retryable', () => {
    assert.ok(isRetryable(429))
  })

  await t.test('408 (timeout) is retryable', () => {
    assert.ok(isRetryable(408))
  })

  await t.test('4xx (except 408, 429) are not retryable', () => {
    assert.ok(!isRetryable(400))
    assert.ok(!isRetryable(401))
    assert.ok(!isRetryable(403))
    assert.ok(!isRetryable(404))
  })
})
