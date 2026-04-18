import { SEVERITY_LABELS } from './reviewTypes.js'

/**
 * @param {import('./reviewTypes.js').ReviewResult} result
 * @returns {string}
 */
export function exportFindingsAsJson(result) {
  return JSON.stringify(
    { summary: result.summary, findings: result.findings },
    null,
    2,
  )
}

/**
 * @param {import('./reviewTypes.js').ReviewResult} result
 * @returns {string}
 */
export function exportFindingsAsMarkdown(result) {
  const lines = []
  if (result.summary) {
    lines.push('## Résumé', '', result.summary, '')
  }
  lines.push('## Retours', '')
  for (const f of result.findings) {
    const sev = SEVERITY_LABELS[f.severity] || f.severity
    const loc =
      f.line != null
        ? `L${f.line}${f.file ? ` — \`${f.file}\`` : ''}`
        : f.file
          ? `\`${f.file}\``
          : ''
    lines.push(`### ${f.title || f.id} ${loc ? `(${loc})` : ''}`, `**${sev}**`, '', f.message, '')
    if (f.suggestion) {
      lines.push('```', f.suggestion, '```', '')
    }
  }
  return lines.join('\n')
}

/**
 * @param {string} filename
 * @param {string} body
 * @param {string} mime
 */
export function downloadTextFile(filename, body, mime) {
  const blob = new Blob([body], { type: mime })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = filename
  a.click()
  URL.revokeObjectURL(a.href)
}
