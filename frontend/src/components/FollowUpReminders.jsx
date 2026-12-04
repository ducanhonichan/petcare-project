import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { API_BASE } from '../api/config'
import { clearSession, getToken } from '../auth/session'
import StateDisplay from './StateDisplay'
import './FollowUpReminders.css'

const groups = [['overdue', 'Overdue'], ['due_soon', 'Due soon'], ['later', 'Later']]

export default function FollowUpReminders() {
  const navigate = useNavigate()
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const token = getToken()
        if (!token) throw Object.assign(new Error('Please sign in again.'), { status: 401 })
        const response = await fetch(`${API_BASE}/reminders/follow-ups`, {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        })
        const data = await response.json().catch(() => ({}))
        if (!response.ok) throw Object.assign(new Error(data.message || 'Could not load follow-ups.'), { status: response.status })
        if (!groups.every(([key]) => Array.isArray(data[key]))) throw new Error('Invalid follow-up data.')
        if (!controller.signal.aborted) setResult({ data })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) { clearSession(); navigate('/login', { replace: true }); return }
        setResult({ error: error.message })
      }
    }
    void load()
    return () => controller.abort()
  }, [attempt, navigate])

  return <section className="dashboard-section follow-ups" aria-labelledby="follow-ups-title">
    <h2 id="follow-ups-title">Vet Follow-ups</h2>
    <p>Only the latest visit for each pet counts. A newer visit completes the previous follow-up.</p>
    {!result ? <StateDisplay type="loading" title="Loading follow-ups…" />
      : result.error ? <StateDisplay type="error" title="Could not load follow-ups" message={result.error}
        actionLabel="Try again" onAction={() => { setResult(null); setAttempt(value => value + 1) }} />
        : groups.every(([key]) => result.data[key].length === 0) ? <StateDisplay title="No follow-ups planned" message="Add a follow-up date when recording a veterinary visit." />
          : <div className="follow-up-groups">{groups.map(([key, label]) => <section className={`follow-up-group follow-up-group--${key}`} key={key}>
            <h3>{label} <span>({result.data[key].length})</span></h3>
            {result.data[key].length === 0 ? <p>None</p> : <ul>{result.data[key].map(item => <li key={item.visit_id}>
              <Link to={`/pets/${item.pet_id}/visits`}><strong>{item.pet_name}</strong><time dateTime={item.next_visit_date}>{item.next_visit_date}</time><span>{item.clinic || 'Veterinary follow-up'}</span></Link>
            </li>)}</ul>}
          </section>)}</div>}
  </section>
}
