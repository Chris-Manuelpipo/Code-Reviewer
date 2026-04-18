import axios from 'axios'

const baseURL = import.meta.env.VITE_API_BASE_URL || ''

/**
 * Client HTTP partagé. `baseURL` est vide en mock pur ; le module review décide d’appeler l’API ou le mock.
 */
export const apiClient = axios.create({
  baseURL: baseURL || undefined,
  timeout: 120_000,
  headers: { 'Content-Type': 'application/json' },
  validateStatus: (s) => s < 500,
})

apiClient.interceptors.response.use(
  (r) => r,
  (err) => {
    if (axios.isCancel(err)) {
      return Promise.reject(err)
    }
    if (err.code === 'ERR_NETWORK' || !err.response) {
      return Promise.reject(new Error('Réseau indisponible ou CORS. Vérifiez l’URL du back.'))
    }
    return Promise.reject(err)
  },
)
