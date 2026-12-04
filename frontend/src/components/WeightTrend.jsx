import StateDisplay from './StateDisplay'
import useHealthResource from './useHealthResource'
import './health.css'

const states = {
  STABLE: { title: 'Stable', tone: 'stable' },
  GROWING: { title: 'Growing', tone: 'neutral' },
  NOT_ENOUGH_DATA: { title: 'More measurements needed', tone: 'neutral' },
}
const signed = value => `${value > 0 ? '+' : ''}${value}`

export function WeightTrendContent({ trend }) {
  const state = trend.status === 'CHANGED'
    ? { title: trend.severity === 'WARNING' ? 'Weight change · Warning' : 'Weight change · Notice', tone: trend.severity === 'WARNING' ? 'warning' : 'notice' }
    : states[trend.status]
  if (!state) return <p role="status">Weight trend is unavailable.</p>
  return <div className={`health-trend health-trend--${state.tone}`} role="status">
    <strong>{state.title}</strong>
    {trend.status === 'NOT_ENOUGH_DATA' ? <p>{trend.reason === 'FAR_APART'
      ? 'The latest two measurements are over 60 days apart. Record another weight to see a recent trend.'
      : 'Add another weight to see the trend. Two measurements within 60 days are needed.'}</p>
      : <p>{signed(trend.change_percent)}% ({signed(trend.change_kg)} kg) over {trend.gap_days} days.
        {trend.status === 'GROWING' && ' Weight gain in a pet under 12 months is shown as growth; this does not confirm good health.'}</p>}
    <small>This is only a hint. Talk to a vet if you are worried.</small>
  </div>
}

export default function WeightTrend({ petId, refresh = 0 }) {
  const { result, retry } = useHealthResource(`/pets/${petId}/weight-trend`, refresh)
  return <section className="health-panel" aria-label="Weight trend">
    {!result ? <StateDisplay type="loading" title="Loading weight trend…" />
      : result.error ? <StateDisplay type="error" title="Could not load weight trend" message={result.error} actionLabel="Try again" onAction={retry} />
        : <WeightTrendContent trend={result.data} />}
  </section>
}
