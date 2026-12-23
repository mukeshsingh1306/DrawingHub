import { useEffect, useState } from 'react'
import { getHealth, type HealthResponse } from './api'
import './App.css'

function App() {
  const [health, setHealth] = useState<HealthResponse | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    getHealth()
      .then(setHealth)
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : 'Unable to reach DrawApi')
      })
  }, [])

  return (
    <main>
      <section className="panel">
        <p className="eyebrow">DrawHub</p>
        <h1>DrawWeb</h1>
        <p>React client for the DrawApi Azure Functions application.</p>

        {health && (
          <div className={`status ${health.status}`}>
            <strong>{health.status}</strong>
            <span>{health.database}</span>
          </div>
        )}

        {error && <p className="error">{error}</p>}
        {!health && !error && <p>Checking DrawApi...</p>}
      </section>
    </main>
  )
}

export default App
