import { SEVERITY_LABELS } from '../../review/reviewTypes.js'
import './ReviewPanel.css'

/**
 * @param {Object} props
 * @param {import('../../review/reviewTypes.js').ReviewUiStatus} props.status
 * @param {import('../../review/reviewTypes.js').ReviewResult | null} props.result
 * @param {string | null} props.error
 * @param {string | null} props.activeFindingId
 * @param {(id: string) => void} props.onSelectFinding
 * @param {import('../../review/reviewTypes.js').FindingSeverity | 'all'} [props.severityFilter]
 */

const ALL = 'all'

export function ReviewPanel({
  status,
  result,
  error,
  activeFindingId,
  onSelectFinding,
  severityFilter = ALL,
}) {
  const message =
    status === 'loading'
      ? 'Analyse en cours…'
      : status === 'error' && error
        ? error
        : null

  return (
    <aside
      className="review-panel"
      role="complementary"
      aria-label="Résultats de la revue"
    >
      <div className="review-panel__head">
        <h2 className="review-panel__title">Retours</h2>
      </div>
      <div
        role="status"
        aria-live="polite"
        aria-atomic="true"
        className="review-panel__status"
        id="review-status"
      >
        {message}
      </div>
      {status === 'error' && error && (
        <p className="review-panel__error" role="alert">
          {error}
        </p>
      )}

      {status === 'success' && result?.summary && (
        <div className="review-panel__summary">
          <h3 className="review-panel__sub">Résumé</h3>
          <p>{result.summary}</p>
        </div>
      )}

      {status === 'success' && result && result.findings.length === 0 && (
        <p className="review-panel__empty">Aucun problème identifié.</p>
      )}

      {status === 'success' && result && result.findings.length > 0 && (
        <ol className="review-panel__list" aria-label="Liste des retours">
          {result.findings
            .filter(
              (f) =>
                severityFilter === ALL || f.severity === severityFilter,
            )
            .map((f) => (
              <li key={f.id}>
                <button
                  type="button"
                  className={
                    'review-finding' +
                    (f.id === activeFindingId
                      ? ' review-finding--active'
                      : '')
                  }
                  onClick={() => onSelectFinding(f.id)}
                >
                  <div className="review-finding__row">
                    <span
                      className={
                        'review-finding__badge review-finding__badge--' +
                        f.severity
                      }
                    >
                      {SEVERITY_LABELS[f.severity]}
                    </span>
                    {f.line != null && (
                      <span className="review-finding__line">L{f.line}</span>
                    )}
                  </div>
                  {f.title && <div className="review-finding__title">{f.title}</div>}
                  <div className="review-finding__message">{f.message}</div>
                  {f.suggestion && (
                    <pre className="review-finding__suggestion" aria-label="Suggestion de code">
                      {f.suggestion}
                    </pre>
                  )}
                </button>
              </li>
            ))}
        </ol>
      )}

      {status === 'idle' && (
        <p className="review-panel__empty">
          Lancer une revue pour afficher des suggestions ici.
        </p>
      )}
    </aside>
  )
}
