import { useCallback, useEffect, useRef } from 'react'
import Editor from '@monaco-editor/react'

const DEFAULT_HEIGHT = 'min(70vh, 640px)'

/**
 * @param {Object} props
 * @param {string} props.value
 * @param {(v: string) => void} props.onChange
 * @param {string} props.language
 * @param {import('../../review/reviewTypes.js').Finding[]} props.findings
 * @param {string | null} props.activeFindingId
 * @param {'light' | 'vs-dark'} [props.theme]
 */
export function CodeEditor({ value, onChange, language, findings, activeFindingId, theme = 'vs-dark' }) {
  const monacoRef = useRef(/** @type {import('monaco-editor').Monaco | null} */ (null))
  const editorRef = useRef(/** @type {import('monaco-editor').editor.IStandaloneCodeEditor | null} */ (null))
  const findingsRef = useRef(findings)
  findingsRef.current = findings

  const updateMarkers = useCallback(() => {
    const monaco = monacoRef.current
    const editor = editorRef.current
    if (!monaco || !editor) return
    const model = editor.getModel()
    if (!model) return
    const list = findingsRef.current
    const markers = list
      .filter((f) => f.line != null)
      .map((f) => {
        const line = f.line ?? 1
        const maxCol = model.getLineMaxColumn(line)
        return {
          severity: severityToMonaco(monaco, f.severity),
          startLineNumber: line,
          startColumn: 1,
          endLineNumber: line,
          endColumn: maxCol,
          message: f.message,
        }
      })
    monaco.editor.setModelMarkers(model, 'ai-reviewer', markers)
  }, [])

  useEffect(() => {
    updateMarkers()
  }, [findings, updateMarkers])

  const handleMount = useCallback(
    (editor, monaco) => {
      editorRef.current = editor
      monacoRef.current = monaco
      updateMarkers()
    },
    [updateMarkers],
  )

  useEffect(() => {
    const id = requestAnimationFrame(() => updateMarkers())
    return () => cancelAnimationFrame(id)
  }, [value, updateMarkers])

  const activeLine = activeFindingId
    ? findings.find((f) => f.id === activeFindingId)?.line
    : null

  useEffect(() => {
    const ed = editorRef.current
    if (!ed || activeLine == null) return
    const line = Math.max(1, activeLine)
    ed.revealLineInCenter(line)
    ed.setPosition({ lineNumber: line, column: 1 })
    ed.focus()
  }, [activeLine, activeFindingId])

  return (
    <div className="review-code-editor" role="region" aria-label="Éditeur de code">
      <Editor
        height={DEFAULT_HEIGHT}
        language={language}
        value={value}
        theme={theme}
        onChange={(v) => onChange(v ?? '')}
        onMount={handleMount}
        options={{
          fontSize: 14,
          minimap: { enabled: true },
          scrollBeyondLastLine: false,
          wordWrap: 'on',
          automaticLayout: true,
        }}
      />
    </div>
  )
}

/**
 * @param {import('monaco-editor').Monaco} monaco
 * @param {string} s
 */
function severityToMonaco(monaco, s) {
  const M = monaco.MarkerSeverity
  if (s === 'critical') return M.Error
  if (s === 'major') return M.Error
  if (s === 'minor') return M.Warning
  return M.Info
}
