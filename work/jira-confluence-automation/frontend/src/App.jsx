
import { useState } from 'react'
import './App.css'

const screens = ['Preview', 'Confirmation', 'Operation Status']

function App() {
  const [activeScreen, setActiveScreen] = useState('Preview')
  const [issueId, setIssueId] = useState('')

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <div className="brand-icon">J</div>
          <div>
            <h1>Jira / Confluence Automation</h1>
            <p>Local Learning Prototype</p>
          </div>
        </div>
        <span className="mock-label">MOCK ENVIRONMENT</span>
      </header>

      <nav className="navigation" aria-label="Main navigation">
        {screens.map((screen) => (
          <button
            key={screen}
            className={activeScreen === screen ? 'nav-button active' : 'nav-button'}
            onClick={() => setActiveScreen(screen)}
            type="button"
          >
            {screen}
          </button>
        ))}
      </nav>

      <main className="main-content">
        {activeScreen === 'Preview' && (
          <section>
            <div className="page-heading">
              <h2>Issue Preview</h2>
              <p>Review synthetic issue information before proceeding.</p>
            </div>

            <div className="panel">
              <label htmlFor="issueId">Jira Issue ID</label>
              <div className="input-row">
                <input
                  id="issueId"
                  type="text"
                  placeholder="Example: DEMO-101"
                  value={issueId}
                  onChange={(event) => setIssueId(event.target.value)}
                />
                <button type="button" disabled={!issueId.trim()}>
                  Preview
                </button>
              </div>
              <p className="helper-text">
                Preview functionality will be implemented in a later task.
              </p>
            </div>

            <div className="placeholder-grid">
              <div className="placeholder-card">
                <h3>Preview Details</h3>
                <p>Issue title and description will appear here.</p>
                <span className="status pending">Awaiting preview</span>
              </div>
              <div className="placeholder-card">
                <h3>Loading Placeholder</h3>
                <p>Loading state will be displayed when preview is implemented.</p>
              </div>
            </div>

            <div className="notice error-notice">
              <strong>Error placeholder</strong>
              <p>Preview errors will be displayed here when API integration is implemented.</p>
            </div>
          </section>
        )}

        {activeScreen === 'Confirmation' && (
          <section>
            <div className="page-heading">
              <h2>Confirm Operation</h2>
              <p>Review the details before confirming an operation.</p>
            </div>

            <div className="panel">
              <h3>Confirmation Summary</h3>
              <p>Reviewed issue: Not available</p>
              <p>Mock destination: Not configured</p>
              <div className="action-row">
                <button type="button" disabled>
                  Confirm
                </button>
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => setActiveScreen('Preview')}
                >
                  Cancel
                </button>
              </div>
              <p className="helper-text">
                Confirmation is a screen placeholder only. No page will be created.
              </p>
            </div>
          </section>
        )}

        {activeScreen === 'Operation Status' && (
          <section>
            <div className="page-heading">
              <h2>Operation Status</h2>
              <p>View the possible states of a simulated operation.</p>
            </div>

            <div className="status-list">
              {['Pending', 'Succeeded', 'Failed', 'Uncertain'].map((status) => (
                <div className="status-card" key={status}>
                  <span>{status}</span>
                  <span className={`status ${status.toLowerCase()}`}>
                    {status}
                  </span>
                </div>
              ))}
            </div>

            <div className="notice">
              <strong>Status information</strong>
              <p>
                These are illustrative status placeholders. No operation lookup
                or backend request is performed.
              </p>
            </div>
          </section>
        )}
      </main>

      <footer>
        Jira / Confluence Automation Learning Prototype · Local mock environment
      </footer>
    </div>
  )
}

export default App
