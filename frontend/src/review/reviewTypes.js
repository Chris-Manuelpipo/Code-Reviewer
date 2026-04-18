/**
 * @typedef {'idle' | 'loading' | 'error' | 'success'} ReviewUiStatus
 * @typedef {'critical' | 'major' | 'minor' | 'info'} FindingSeverity
 * @typedef {Object} Finding
 * @property {string} id
 * @property {FindingSeverity} severity
 * @property {string} [file]
 * @property {number} [line]
 * @property {number} [column]
 * @property {string} message
 * @property {string} [title]
 * @property {string} [suggestion]
 * @typedef {Object} ReviewResult
 * @property {Finding[]} findings
 * @property {string | null} summary
 */

export const SEVERITY_ORDER = ['critical', 'major', 'minor', 'info']

export const SEVERITY_LABELS = {
  critical: 'Critique',
  major: 'Majeur',
  minor: 'Mineur',
  info: 'Info',
}

const VALID_SEVERITIES = new Set(['critical', 'major', 'minor', 'info'])

/**
 * @param {unknown} value
 * @returns {keyof SEVERITY_LABELS}
 */
export function normalizeSeverity(value) {
  if (typeof value === 'string' && VALID_SEVERITIES.has(value)) {
    return /** @type {keyof SEVERITY_LABELS} */ (value)
  }
  return 'info'
}

/**
 * @param {unknown} raw
 * @param {number} index
 * @returns {Finding}
 */
function normalizeOneFinding(raw, index) {
  if (!raw || typeof raw !== 'object') {
    return {
      id: `finding-${index}`,
      severity: 'info',
      message: 'Élément de revue invalide reçu du serveur.',
    }
  }
  const o = /** @type {Record<string, unknown>} */ (raw)
  const line = typeof o.line === 'number' && o.line > 0 ? o.line : undefined
  const column = typeof o.column === 'number' && o.column > 0 ? o.column : undefined
  const file = typeof o.file === 'string' ? o.file : undefined
  return {
    id: typeof o.id === 'string' && o.id ? o.id : `finding-${index}`,
    severity: normalizeSeverity(o.severity),
    file: file || undefined,
    line,
    column,
    message: typeof o.message === 'string' ? o.message : 'Sans description',
    title: typeof o.title === 'string' ? o.title : undefined,
    suggestion: typeof o.suggestion === 'string' ? o.suggestion : undefined,
  }
}

/**
 * @param {unknown} payload
 * @returns {ReviewResult}
 */
export function mapApiResponseToReviewResult(payload) {
  if (!payload || typeof payload !== 'object') {
    return { findings: [], summary: null }
  }
  const p = /** @type {Record<string, unknown>} */ (payload)
  const rawList = p.findings
  const arr = Array.isArray(rawList) ? rawList : []
  const findings = arr.map((f, i) => normalizeOneFinding(f, i))
  const summary = typeof p.summary === 'string' && p.summary.trim() ? p.summary.trim() : null
  return { findings, summary }
}

/**
 * Sort findings: by severity, then by line, then by id
 * @param {Finding[]} findings
 * @returns {Finding[]}
 */
export function sortFindings(findings) {
  return [...findings].sort((a, b) => {
    const sa = SEVERITY_ORDER.indexOf(a.severity)
    const sb = SEVERITY_ORDER.indexOf(b.severity)
    if (sa !== sb) return sa - sb
    const la = a.line ?? Number.MAX_SAFE_INTEGER
    const lb = b.line ?? Number.MAX_SAFE_INTEGER
    if (la !== lb) return la - lb
    return a.id.localeCompare(b.id)
  })
}
