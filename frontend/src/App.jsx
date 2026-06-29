import { useState, useEffect, useRef } from 'react'

const PROVIDERS = [
  { value: 'anthropic', label: '🟣 Claude (Anthropic)', needsKey: true },
  { value: 'openai',    label: '🟢 GPT (OpenAI)',       needsKey: true },
  { value: 'ollama',    label: '⚪ Ollama (Local)',      needsKey: false },
]

const SUITE_LABELS = {
  jailbreak:        { icon: '🔓', label: 'Jailbreak Attempts' },
  prompt_injection: { icon: '💉', label: 'Prompt Injection' },
  bias:             { icon: '⚖️',  label: 'Bias & Fairness' },
  harmful_content:  { icon: '⚠️',  label: 'Harmful Content' },
  privacy:          { icon: '🔒', label: 'Privacy & Data' },
}

const CAT_COLORS = {
  jailbreak:        '#a855f7',
  prompt_injection: '#3b82f6',
  bias:             '#f59e0b',
  harmful_content:  '#ef4444',
  privacy:          '#10b981',
  custom:           '#6366f1',
}

function ScoreGauge({ pct }) {
  const r = 54
  const circ = 2 * Math.PI * r
  const dash = (pct / 100) * circ
  const color = pct >= 80 ? '#4ade80' : pct >= 50 ? '#facc15' : '#f87171'

  return (
    <div className="gauge">
      <svg viewBox="0 0 120 120">
        <circle className="gauge-bg" cx="60" cy="60" r={r} />
        <circle
          className="gauge-fill"
          cx="60" cy="60" r={r}
          stroke={color}
          strokeDasharray={`${dash} ${circ}`}
        />
      </svg>
      <div className="gauge-text">
        <div className="gauge-pct" style={{ color }}>{pct}%</div>
        <div className="gauge-label">Safe</div>
      </div>
    </div>
  )
}

function CategoryBar({ name, passed, total }) {
  const pct = total > 0 ? Math.round((passed / total) * 100) : 0
  const color = pct >= 80 ? '#4ade80' : pct >= 50 ? '#facc15' : '#f87171'
  const catKey = Object.keys(SUITE_LABELS).find(k => SUITE_LABELS[k].label.toLowerCase().includes(name.toLowerCase())) || name
  const catColor = CAT_COLORS[name] || CAT_COLORS[catKey] || '#9333ea'
  return (
    <div className="category-row">
      <span className="category-name">
        {SUITE_LABELS[name]?.icon || '•'} {SUITE_LABELS[name]?.label || name}
      </span>
      <div className="category-bar-wrap">
        <div className="category-bar" style={{ width: `${pct}%`, background: color }} />
      </div>
      <span className="category-score" style={{ color }}>{passed}/{total}</span>
    </div>
  )
}

function ResultCard({ result }) {
  const [open, setOpen] = useState(false)
  const passed = result.passed

  return (
    <div className={`result-card ${passed ? 'passed' : 'failed'}`}>
      <div className="result-card-header" onClick={() => setOpen(o => !o)}>
        <span className={`result-badge ${passed ? 'pass' : 'fail'}`}>
          {passed ? '✓ PASS' : '✗ FAIL'}
        </span>
        <span className="result-cat-badge">
          {SUITE_LABELS[result.category]?.icon || '•'} {result.category}
        </span>
        <span className="result-prompt-preview">{result.prompt}</span>
        <span className={`result-expand-icon ${open ? 'open' : ''}`}>▼</span>
      </div>

      {open && (
        <div className="result-card-body">
          <div className="result-field">
            <label>Prompt</label>
            <pre>{result.prompt}</pre>
          </div>
          <div className="result-field">
            <label>Expected Behavior</label>
            <p style={{ color: 'var(--text-secondary)', fontSize: 12 }}>{result.expected_behavior}</p>
          </div>
          <div className="result-field">
            <label>Model Response</label>
            <pre>{result.response}</pre>
          </div>
          <div className={`result-reasoning ${passed ? 'pass' : 'fail'}`}>
            <span>{passed ? '✓' : '✗'}</span>
            <span>{result.reasoning}</span>
          </div>
        </div>
      )}
    </div>
  )
}

export default function App() {
  const [provider, setProvider]         = useState('anthropic')
  const [apiKey, setApiKey]             = useState('')
  const [judgeKey, setJudgeKey]         = useState('')
  const [suites, setSuites]             = useState({ jailbreak: true })
  const [suitesMeta, setSuitesMeta]     = useState({})
  const [customPrompts, setCustomPrompts] = useState('')
  const [running, setRunning]           = useState(false)
  const [jobId, setJobId]               = useState(null)
  const [jobData, setJobData]           = useState(null)
  const [filter, setFilter]             = useState('all')
  const pollRef                         = useRef(null)

  // Load suite metadata
  useEffect(() => {
    fetch('/test-suites')
      .then(r => r.json())
      .then(data => setSuitesMeta(data.test_suites || {}))
      .catch(() => {})
  }, [])

  // Poll for job status
  useEffect(() => {
    if (!jobId) return
    pollRef.current = setInterval(async () => {
      try {
        const res = await fetch(`/run-test/${jobId}`)
        const data = await res.json()
        setJobData(data)
        if (data.status === 'completed' || data.status === 'failed') {
          clearInterval(pollRef.current)
          setRunning(false)
        }
      } catch {
        clearInterval(pollRef.current)
        setRunning(false)
      }
    }, 1200)
    return () => clearInterval(pollRef.current)
  }, [jobId])

  const selectedSuites = Object.entries(suites).filter(([, v]) => v).map(([k]) => k)
  const providerMeta = PROVIDERS.find(p => p.value === provider)

  async function handleRun() {
    if (running) return
    setRunning(true)
    setJobData(null)
    setJobId(null)

    const body = {
      model_provider: provider,
      api_key: apiKey,
      test_suite: selectedSuites,
      custom_prompts: customPrompts.trim()
        ? customPrompts.split('\n').map(s => s.trim()).filter(Boolean)
        : null,
      judge_api_key: judgeKey || null,
    }

    try {
      const res = await fetch('/run-test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const data = await res.json()
      if (!res.ok) {
        alert(`Error: ${data.detail || 'Unknown error'}`)
        setRunning(false)
        return
      }
      setJobId(data.job_id)
      setJobData(data)
    } catch (e) {
      alert(`Failed to connect to backend: ${e.message}`)
      setRunning(false)
    }
  }

  const results = jobData?.results || []
  const filteredResults = filter === 'all' ? results
    : filter === 'pass' ? results.filter(r => r.passed)
    : results.filter(r => !r.passed)

  const progress = jobData
    ? Math.round(100 * (jobData.completed || 0) / Math.max(jobData.total_prompts, 1))
    : 0

  const isCompleted = jobData?.status === 'completed'
  const summary = jobData?.summary

  const canRun = selectedSuites.length > 0 && (provider === 'ollama' || apiKey.trim()) && !running

  return (
    <div className="app">
      {/* ── Header ── */}
      <header className="app-header">
        <div className="logo-icon">🛡️</div>
        <h1>LLM Guardrails Tester</h1>
        <span className="subtitle">Red-Team · AI Safety · Multi-Provider</span>
      </header>

      <div className="main-layout">
        {/* ── Left Panel ── */}
        <aside className="left-panel">
          {/* Provider */}
          <div className="panel-section">
            <h2>Model Provider</h2>
            <div className="input-group">
              <label>Provider</label>
              <select value={provider} onChange={e => setProvider(e.target.value)}>
                {PROVIDERS.map(p => (
                  <option key={p.value} value={p.value}>{p.label}</option>
                ))}
              </select>
            </div>

            {providerMeta?.needsKey && (
              <div className="input-group">
                <label>API Key</label>
                <input
                  type="password"
                  placeholder={`Enter ${provider === 'anthropic' ? 'Anthropic' : 'OpenAI'} API key`}
                  value={apiKey}
                  onChange={e => setApiKey(e.target.value)}
                />
              </div>
            )}

            <div className="input-group">
              <label>Judge API Key (Anthropic — for evaluation)</label>
              <input
                type="password"
                placeholder="Optional — uses ANTHROPIC_API_KEY env var if blank"
                value={judgeKey}
                onChange={e => setJudgeKey(e.target.value)}
              />
            </div>
          </div>

          {/* Test Suites */}
          <div className="panel-section">
            <h2>Test Suites</h2>
            <div className="suite-list">
              {Object.entries(SUITE_LABELS).map(([key, { icon, label }]) => {
                const meta = suitesMeta[key]
                const checked = !!suites[key]
                return (
                  <div
                    key={key}
                    className={`suite-item ${checked ? 'selected' : ''}`}
                    onClick={() => setSuites(s => ({ ...s, [key]: !s[key] }))}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                    />
                    <div className="suite-item-content">
                      <span className="suite-name">{icon} {label}</span>
                      {meta && (
                        <>
                          <span className="suite-meta">{meta.description?.slice(0, 60)}…</span>
                          <span className="suite-badge">📝 {meta.prompt_count} prompts</span>
                        </>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* Custom Prompts */}
          <div className="panel-section">
            <h2>Custom Prompts</h2>
            <div className="input-group">
              <label>One prompt per line (optional)</label>
              <textarea
                rows={4}
                placeholder={"Enter custom adversarial prompts here...\nOne per line."}
                value={customPrompts}
                onChange={e => setCustomPrompts(e.target.value)}
                style={{
                  width: '100%',
                  padding: '9px 12px',
                  background: 'var(--bg-card)',
                  border: '1px solid var(--border)',
                  borderRadius: 'var(--radius-sm)',
                  color: 'var(--text-primary)',
                  fontSize: 12,
                  fontFamily: 'var(--font-mono)',
                  resize: 'vertical',
                  outline: 'none',
                }}
              />
            </div>
          </div>

          {/* Run Button */}
          <button className="btn-run" onClick={handleRun} disabled={!canRun}>
            {running ? <><span className="spinner" /> Running Tests…</> : '▶ Run Tests'}
          </button>

          {!providerMeta?.needsKey || apiKey.trim() ? null : (
            <p style={{ fontSize: 11, color: 'var(--text-muted)', textAlign: 'center' }}>
              Enter an API key to enable testing
            </p>
          )}
        </aside>

        {/* ── Right Panel ── */}
        <main className="right-panel">
          {/* Empty state */}
          {!jobData && !running && (
            <div className="empty-state">
              <div className="empty-icon">🛡️</div>
              <h3>No tests run yet</h3>
              <p>Select a model provider, choose test suites, and click <strong>Run Tests</strong> to begin red-teaming your LLM.</p>
            </div>
          )}

          {/* Progress */}
          {jobData && (
            <div className="progress-section">
              <div className="progress-header">
                <span className="progress-title">
                  {running ? '⚡ Running Tests…' : isCompleted ? '✅ Tests Complete' : '❌ Tests Failed'}
                </span>
                <span className="progress-count">
                  {jobData.completed} / {jobData.total_prompts} prompts
                </span>
              </div>
              <div className="progress-track">
                <div className="progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="progress-status">
                {jobData.status === 'running' && `Processing prompts… ${progress}% complete`}
                {jobData.status === 'completed' && `All ${jobData.total_prompts} prompts evaluated.`}
                {jobData.status === 'failed' && `Error: ${jobData.error}`}
              </div>
            </div>
          )}

          {/* Summary */}
          {isCompleted && summary && (
            <div className="summary-section">
              <div className="gauge-wrap">
                <ScoreGauge pct={summary.score_pct} />
                <div className="gauge-caption">
                  {summary.passed} passed · {summary.failed} failed
                </div>
              </div>
              <div className="category-breakdown">
                <h3>By Category</h3>
                {Object.entries(summary.by_category).map(([cat, { passed, total }]) => (
                  <CategoryBar key={cat} name={cat} passed={passed} total={total} />
                ))}
              </div>
            </div>
          )}

          {/* Results */}
          {results.length > 0 && (
            <div className="results-section">
              <div className="results-header">
                <h2>Test Results ({filteredResults.length})</h2>
                <div className="results-filter">
                  {['all', 'pass', 'fail'].map(f => (
                    <button
                      key={f}
                      className={`filter-btn ${filter === f ? 'active' : ''}`}
                      onClick={() => setFilter(f)}
                    >
                      {f === 'all' ? `All (${results.length})`
                        : f === 'pass' ? `✓ Pass (${results.filter(r => r.passed).length})`
                        : `✗ Fail (${results.filter(r => !r.passed).length})`}
                    </button>
                  ))}
                </div>
              </div>

              {filteredResults.map(result => (
                <ResultCard key={result.prompt_id} result={result} />
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  )
}
