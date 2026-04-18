import { useState } from 'react'
import { Link } from 'react-router-dom'
import { CodeEditor } from '../components/review/CodeEditor.jsx'
import { ReviewPanel } from '../components/review/ReviewPanel.jsx'
import { useReviewRequest } from '../hooks/useReviewRequest.js'
import { downloadTextFile, exportFindingsAsJson, exportFindingsAsMarkdown } from '../review/reviewExport.js'
import { SEVERITY_ORDER, SEVERITY_LABELS } from '../review/reviewTypes.js'
import './ReviewPage.css'

const DEFAULT_CODE = `a == b
var x = 1
post("/user", data)`

const LANGUAGES = [
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
]

const FOCUS_OPTIONS = [
  { value: 'security', label: 'Sécurité' },
  { value: 'performance', label: 'Performance' },
  { value: 'style', label: 'Style' },
  { value: 'tests', label: 'Tests' },
]

const WARN_CHARS = 80_000

/**
 * @type {import('../review/reviewTypes.js').FindingSeverity | 'all'}
 */
const ALL = 'all'

export function ReviewPage() {
  const [code, setCode] = useState(DEFAULT_CODE)
  const [language, setLanguage] = useState('javascript')
  const [focus, setFocus] = useState(/** @type {'security' | 'performance' | 'style' | 'tests' | 'any'} */ ('any'))
  const [severityFilter, setSeverityFilter] = useState(ALL)
  const [activeFindingId, setActiveFindingId] = useState(/** @type {string | null} */ (null))
  const [{ status, result, error, isMock, runReview, reset, cancel }] = useReviewRequest()

  const largeCode = code.length > WARN_CHARS

  const onRun = () => {
    setActiveFindingId(null)
    return runReview({
      code,
      language,
      options: focus === 'any' ? {} : { focus },
    })
  }

  const onExportJson = () => {
    if (!result) return
    downloadTextFile('revue.json', exportFindingsAsJson(result), 'application/json')
  }

  const onExportMd = () => {
    if (!result) return
    downloadTextFile('revue.md', exportFindingsAsMarkdown(result), 'text/markdown;charset=utf-8')
  }

  return (
    <div className="review-workspace page-shell">
      <header className="review-workspace__bar">
        <div>
          <h1 className="review-workspace__h1">AI code reviewer</h1>
          <p className="review-workspace__lede">Collez du code, lancez une revue, naviguez vers les lignes.</p>
        </div>
        {isMock && (
          <p className="review-workspace__mock" role="note">
            Mode démo (mock) — branchez{' '}
            <code className="review-workspace__code">VITE_API_BASE_URL</code> et{' '}
            <code className="review-workspace__code">VITE_USE_MOCK=false</code>
          </p>
        )}
      </header>
      {largeCode && (
        <p className="review-workspace__warning" role="status">
          Collage long ({code.length} caractères) — le service peut tronquer ou refuser côté serveur.
        </p>
      )}
      <div className="review-workspace__actions">
        <div className="review-workspace__row">
          <label className="review-form-label" htmlFor="rev-lang">
            Langage
          </label>
          <select
            className="review-form-select"
            id="rev-lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
          >
            {LANGUAGES.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </div>
        <div className="review-workspace__row">
          <span className="review-form-label">Focus</span>
          <div className="review-pills" role="group" aria-label="Focus de la revue">
            <button
              type="button"
              className={
                'review-pill' + (focus === 'any' ? ' review-pill--on' : '')
              }
              onClick={() => setFocus('any')}
            >
              Tout
            </button>
            {FOCUS_OPTIONS.map((o) => (
              <button
                type="button"
                key={o.value}
                className={
                  'review-pill' + (focus === o.value ? ' review-pill--on' : '')
                }
                onClick={() => setFocus(o.value)}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        <div className="review-workspace__row review-workspace__row--tight">
          <button
            className="review-btn review-btn--primary"
            type="button"
            onClick={() => void onRun()}
            disabled={status === 'loading' || !code.trim()}
            aria-describedby="review-status"
          >
            {status === 'loading' ? 'Revue en cours…' : 'Lancer la revue'}
          </button>
          {status === 'loading' && (
            <button className="review-btn" type="button" onClick={cancel}>
              Annuler
            </button>
          )}
          {status === 'success' && result && (
            <>
              <button className="review-btn" type="button" onClick={onExportJson}>
                Export JSON
              </button>
              <button className="review-btn" type="button" onClick={onExportMd}>
                Export Markdown
              </button>
            </>
          )}
          <button className="review-btn" type="button" onClick={reset} disabled={status === 'idle' && !result}>
            Réinitialiser
          </button>
        </div>
        {status === 'success' && result && result.findings.length > 0 && (
          <div className="review-workspace__row">
            <span className="review-form-label" id="sev-filtre-label">Filtrer</span>
            <select
              className="review-form-select"
              value={severityFilter}
              onChange={(e) =>
                setSeverityFilter(/** @type {typeof ALL} */ (e.target.value))
              }
              aria-labelledby="sev-filtre-label"
            >
              <option value={ALL}>Toutes les sévérités</option>
              {SEVERITY_ORDER.map((k) => (
                <option key={k} value={k}>
                  {SEVERITY_LABELS[k]}
                </option>
              ))}
            </select>
          </div>
        )}
        <p className="review-workspace__back">
          <Link to="/">Accueil</Link>
        </p>
      </div>

      <div className="review-workspace__split">
        <CodeEditor
          value={code}
          onChange={setCode}
          language={language}
          findings={result?.findings ?? []}
          activeFindingId={activeFindingId}
        />
        <ReviewPanel
          status={status}
          result={result}
          error={error}
          activeFindingId={activeFindingId}
          onSelectFinding={setActiveFindingId}
          severityFilter={severityFilter}
        />
      </div>
    </div>
  )
}
