/**
 * Resilient fetch utility with retry, backoff, and error classification.
 */

export type ErrorType = 'network' | 'timeout' | 'server' | 'client' | 'aborted'

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly type: ErrorType,
    public readonly status?: number,
    public readonly retryable: boolean = false
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

interface RetryOptions {
  /** Maximum number of retry attempts (default: 3) */
  maxRetries?: number
  /** Base delay in ms for exponential backoff (default: 1000) */
  baseDelay?: number
  /** Maximum delay cap in ms (default: 10000) */
  maxDelay?: number
  /** Request timeout in ms (default: 25000) */
  timeout?: number
  /** Called on each retry attempt */
  onRetry?: (attempt: number, error: ApiError, delay: number) => void
}

const defaultOptions: Required<Omit<RetryOptions, 'onRetry'>> = {
  maxRetries: 3,
  baseDelay: 1000,
  maxDelay: 10000,
  timeout: 25000
}

function classifyError(error: unknown, status?: number): ApiError {
  if (error instanceof ApiError) return error

  if (error instanceof DOMException && error.name === 'AbortError') {
    return new ApiError('Request was cancelled', 'aborted', undefined, false)
  }

  if (error instanceof TypeError && error.message.includes('fetch')) {
    return new ApiError(
      'Unable to connect. Check your internet connection.',
      'network',
      undefined,
      true
    )
  }

  if (status !== undefined) {
    if (status >= 500) {
      return new ApiError(
        'The server is temporarily unavailable. Please try again.',
        'server',
        status,
        true
      )
    }
    if (status === 429) {
      return new ApiError(
        'Too many requests. Please wait a moment.',
        'server',
        status,
        true
      )
    }
    if (status === 408) {
      return new ApiError(
        'Request timed out. Please try again.',
        'timeout',
        status,
        true
      )
    }
    if (status >= 400) {
      return new ApiError(
        error instanceof Error ? error.message : 'Request failed',
        'client',
        status,
        false
      )
    }
  }

  if (error instanceof Error) {
    const msg = error.message.toLowerCase()
    if (msg.includes('timeout') || msg.includes('timed out')) {
      return new ApiError(
        'Request timed out. Please try again.',
        'timeout',
        undefined,
        true
      )
    }
  }

  return new ApiError(
    error instanceof Error ? error.message : 'An unexpected error occurred',
    'network',
    undefined,
    true
  )
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ApiError('Request was cancelled', 'aborted'))
      return
    }
    const timer = setTimeout(resolve, ms)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(new ApiError('Request was cancelled', 'aborted'))
      },
      { once: true }
    )
  })
}

export async function resilientFetch<T>(
  url: string,
  init: RequestInit,
  options: RetryOptions = {}
): Promise<T> {
  const { maxRetries, baseDelay, maxDelay, timeout } = {
    ...defaultOptions,
    ...options
  }
  const { onRetry } = options

  let lastError: ApiError | null = null

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // Create timeout controller that links to parent signal
    const controller = new AbortController()
    const parentSignal = init.signal

    if (parentSignal?.aborted) {
      throw new ApiError('Request was cancelled', 'aborted')
    }

    const abortOnParent = () => controller.abort()
    parentSignal?.addEventListener('abort', abortOnParent, { once: true })

    const timeoutId = setTimeout(() => controller.abort(), timeout)

    try {
      const response = await fetch(url, {
        ...init,
        signal: controller.signal
      })

      clearTimeout(timeoutId)
      parentSignal?.removeEventListener('abort', abortOnParent)

      if (!response.ok) {
        let errorMessage = 'Request failed'
        try {
          const data = await response.json()
          if (data && typeof data === 'object' && 'error' in data) {
            errorMessage = String(data.error)
          }
        } catch {
          // Ignore JSON parse errors
        }

        const error = classifyError(new Error(errorMessage), response.status)

        if (error.retryable && attempt < maxRetries) {
          lastError = error
          const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay)
          onRetry?.(attempt + 1, error, delay)
          await sleep(delay, parentSignal ?? undefined)
          continue
        }

        throw error
      }

      const data = await response.json()
      return data as T
    } catch (error) {
      clearTimeout(timeoutId)
      parentSignal?.removeEventListener('abort', abortOnParent)

      const apiError = classifyError(error)

      // Don't retry aborted requests
      if (apiError.type === 'aborted') {
        throw apiError
      }

      // Retry if retryable and attempts remaining
      if (apiError.retryable && attempt < maxRetries) {
        lastError = apiError
        const delay = Math.min(baseDelay * Math.pow(2, attempt), maxDelay)
        onRetry?.(attempt + 1, apiError, delay)
        await sleep(delay, parentSignal ?? undefined)
        continue
      }

      throw apiError
    }
  }

  // Should not reach here, but just in case
  throw lastError || new ApiError('Request failed after retries', 'network')
}

/**
 * Simplified POST helper with retry logic.
 */
export async function resilientPost<T>(
  url: string,
  body: unknown,
  signal: AbortSignal,
  options?: RetryOptions
): Promise<T> {
  return resilientFetch<T>(
    url,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal
    },
    options
  )
}
