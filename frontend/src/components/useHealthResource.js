import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { API_BASE } from '../api/config'
import { clearSession, getToken } from '../auth/session'

export default function useHealthResource(path, refresh = 0) {
  const navigate = useNavigate()
  const [result, setResult] = useState(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    async function load() {
      try {
        const token = getToken()
        if (!token) throw Object.assign(new Error('Please sign in again.'), { status: 401 })
        const response = await fetch(`${API_BASE}${path}`, {
          headers: { Authorization: `Bearer ${token}` }, signal: controller.signal,
        })
        const data = await response.json().catch(() => null)
        if (!response.ok) throw Object.assign(new Error(data?.message || `Request failed (${response.status}).`), { status: response.status })
        if (!data || typeof data !== 'object') throw new Error('Invalid health data.')
        if (!controller.signal.aborted) setResult({ path, refresh, attempt, data })
      } catch (error) {
        if (controller.signal.aborted) return
        if (error.status === 401) { clearSession(); navigate('/login', { replace: true }); return }
        setResult({ path, refresh, attempt, error: error.message })
      }
    }
    void load()
    return () => controller.abort()
  }, [path, refresh, attempt, navigate])
  return {
    result: result?.path === path && result.refresh === refresh && result.attempt === attempt ? result : null,
    retry: () => setAttempt(value => value + 1),
  }
}
