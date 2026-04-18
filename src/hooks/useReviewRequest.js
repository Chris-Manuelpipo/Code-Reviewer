import { useCallback, useRef, useState } from 'react'
import { createReview, formatReviewError } from '../api/review.js'
import { getMockReviewResult } from '../mocks/review-mock.js'
import { sortFindings } from '../review/reviewTypes.js'

/**
 * @returns {boolean}
 */
export function shouldUseMock() {
  const m = import.meta.env.VITE_USE_MOCK
  if (m === 'true') return true
  if (m === 'false') return false
  return !import.meta.env.VITE_API_BASE_URL
}

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException('Aborted', 'AbortError'))
      return
    }
    const t = setTimeout(resolve, ms)
    const onAbort = () => {
      clearTimeout(t)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}

/**
 * @typedef {Object} RunReviewParams
 * @property {string} code
 * @property {string} language
 * @property {{ focus?: 'security' | 'performance' | 'style' | 'tests' }} [options]
 */

/**
 * @returns {readonly [{
 *  status: import('../review/reviewTypes.js').ReviewUiStatus,
 *  result: import('../review/reviewTypes.js').ReviewResult | null,
 *  error: string | null,
 *  isMock: boolean,
 *  runReview: (p: RunReviewParams) => Promise<void>,
 *  reset: () => void,
 *  cancel: () => void,
 * }]}
 */
export function useReviewRequest() {
  const [status, setStatus] = useState(/** @type {import('../review/reviewTypes.js').ReviewUiStatus} */ ('idle'))
  const [result, setResult] = useState(/** @type {import('../review/reviewTypes.js').ReviewResult | null} */ (null))
  const [error, setError] = useState(/** @type {string | null} */ (null))
  const controllerRef = useRef(/** @type {AbortController | null} */ (null))
  const mock = shouldUseMock()

  const cancel = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
  }, [])

  const reset = useCallback(() => {
    cancel()
    setStatus('idle')
    setResult(null)
    setError(null)
  }, [cancel])

  const runReview = useCallback(
    /**
     * @param {RunReviewParams} p
     */
    async (p) => {
      cancel()
      const c = new AbortController()
      controllerRef.current = c
      setStatus('loading')
      setError(null)
      setResult(null)
      const { code, language, options } = p
      const signal = c.signal

      try {
        if (shouldUseMock()) {
          await sleep(500, signal)
          const r = getMockReviewResult()
          setResult({ ...r, findings: sortFindings(r.findings) })
        } else {
          const r = await createReview(
            { code, language, options },
            { signal },
          )
          setResult({ ...r, findings: sortFindings(r.findings) })
        }
        if (!signal.aborted) setStatus('success')
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') {
          setStatus('idle')
          return
        }
        setError(formatReviewError(/** @type {Error} */ (e)))
        setStatus('error')
      } finally {
        if (controllerRef.current === c) {
          controllerRef.current = null
        }
      }
    },
    [cancel],
  )

  return [
    { status, result, error, isMock: mock, runReview, reset, cancel },
  ]
}
