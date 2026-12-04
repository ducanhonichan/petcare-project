import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { API_BASE } from '../api/config'
import { clearSession, getToken } from '../auth/session'
import './HealthReportDownload.css'

export default function HealthReportDownload({ petId }) {
  const navigate = useNavigate()
  const request = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  useEffect(() => () => { request.current?.abort() }, [])

  async function download() {
    if (request.current) return
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const token = getToken()
      if (!token) throw Object.assign(new Error('Please sign in again.'), { status: 401 })
      const response = await fetch(`${API_BASE}/pets/${petId}/health-report.pdf`, {
        headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        throw Object.assign(new Error(data.message || `Could not download the PDF (${response.status}).`), { status: response.status })
      }
      if (!response.headers.get('Content-Type')?.toLowerCase().includes('application/pdf')) throw new Error('The server did not return a PDF. Please try again.')
      const blob = await response.blob()
      if (controller.signal.aborted) return
      if (!blob.size) throw new Error('The health record is empty. Please try again.')
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      try {
        link.href = url
        link.download = `petcare-health-record-${petId}.pdf`
        document.body.appendChild(link)
        link.click()
        setMessage('PDF download started. Check your browser downloads.')
      } finally {
        link.remove()
        // Give the browser time to consume the blob before releasing it.
        setTimeout(() => URL.revokeObjectURL(url), 1000)
      }
    } catch (error) {
      if (controller.signal.aborted) return
      if (error.status === 401) { clearSession(); navigate('/login', { replace: true }); return }
      setError(error.message || 'Could not download the health record. Please try again.')
    } finally {
      if (!controller.signal.aborted) setBusy(false)
      if (request.current === controller) request.current = null
    }
  }

  return <section className="health-report-download" aria-label="Download health record">
    <button type="button" onClick={download} disabled={busy} aria-busy={busy}>
      {busy ? 'Preparing PDF…' : 'Download health record (PDF)'}
    </button>
    <p>Printable records to take to the vet. Includes the latest 60 weights and up to 200 vaccinations and visits; costs are omitted.</p>
    {error && <p className="health-report-error" role="alert">{error} Use the download button to try again.</p>}
    {message && <p role="status">{message}</p>}
  </section>
}
