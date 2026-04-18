import { apiClient } from './client.js'
import { mapApiResponseToReviewResult } from '../review/reviewTypes.js'

/**
 * @typedef {Object} CreateReviewInput
 * @property {string} [code] — code d’un seul fichier
 * @property {string} [language] — ex. `javascript`, `python`
 * @property {{ focus?: 'security' | 'performance' | 'style' | 'tests' }} [options]
 * @property {Array<{ path: string, content: string }>} [files] — option multi-fichiers
 */

/**
 * POST /api/review
 * @param {CreateReviewInput} body
 * @param {import('axios').AxiosRequestConfig} [config]
 * @returns {Promise<import('../review/reviewTypes.js').ReviewResult>}
 */
export async function createReview(body, config) {
  const { data, status } = await apiClient.post('/api/review', body, config)
  if (status >= 400) {
    const m =
      data && typeof data === 'object' && (data.message || data.error)
        ? String(data.message || data.error)
        : `Requête refusée (${status})`
    throw new Error(m)
  }
  return mapApiResponseToReviewResult(data ?? {})
}

/**
 * @param {Error | import('axios').AxiosError} err
 * @returns {string}
 */
export function formatReviewError(err) {
  if (!err) return 'Erreur inconnue.'
  const e = err
  const any = /** @type {import('axios').AxiosError<{ message?: string, error?: string }>} */ (e)
  if (any.isAxiosError && any.response) {
    const s = any.response.status
    const m =
      (any.response.data && (any.response.data.message || any.response.data.error)) ||
      any.message
    if (s === 401 || s === 403) {
      return 'Authentification refusée. Vérifiez la session ou la clé côté serveur.'
    }
    if (s === 429) {
      return 'Trop de requêtes. Réessayez dans quelques instants.'
    }
    if (s === 502 || s === 503) {
      return 'Service temporairement indisponible.'
    }
    return String(m || `Erreur ${s}`)
  }
  if (e instanceof Error) return e.message
  return String(e)
}
