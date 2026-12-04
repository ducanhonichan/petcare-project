import { Link } from 'react-router-dom'
import StateDisplay from './StateDisplay'
import useHealthResource from './useHealthResource'
import { WeightTrendContent } from './WeightTrend'
import './health.css'

export default function PetHealthSummary({ petId }) {
  const { result, retry } = useHealthResource(`/pets/${petId}/health-summary`)
  const data = result?.data
  const valid = data && Array.isArray(data.attention) && data.weight && data.vaccinations?.summary && data.vet
  const urgent = valid && data.attention.some(item => item.severity === 'HIGH')
  const tone = urgent ? 'warning' : data?.needs_attention ? 'notice' : 'stable'
  return <section className="health-panel health-summary" aria-labelledby={`health-title-${petId}`}>
    <h3 id={`health-title-${petId}`}>Health Summary</h3>
    {!result ? <StateDisplay type="loading" title="Loading health summary…" />
      : result.error || !valid ? <StateDisplay type="error" title="Could not load health summary" message={result.error || 'Invalid health summary.'} actionLabel="Try again" onAction={retry} />
        : <>
          <span className={`health-badge health-badge--${tone}`}>{data.needs_attention ? 'Needs attention' : 'No reminders flagged'}</span>
          {data.attention.length > 0 && <ul className="health-attention">{data.attention.map((item, index) => <li key={`${item.type}-${item.date}-${index}`}>
            <strong>{item.severity === 'HIGH' ? 'High priority' : item.severity === 'MEDIUM' ? 'Upcoming' : 'Notice'}</strong><span>{item.message}</span>
          </li>)}</ul>}
          <dl className="health-facts">
            <div><dt>Latest weight</dt><dd>{data.weight.latest ? `${data.weight.latest.weight_kg} kg · ${data.weight.latest.measured_date}` : 'No weight recorded'}</dd></div>
            <div><dt>Vaccinations</dt><dd>{data.vaccinations.summary.overdue} overdue · {data.vaccinations.summary.due_soon} due soon</dd></div>
            <div><dt>Next vaccine due</dt><dd>{data.vaccinations.next_due ? `${data.vaccinations.next_due.vaccine_name} · ${data.vaccinations.next_due.next_due_date}` : 'No date recorded'}</dd></div>
            <div><dt>Last vet visit</dt><dd>{data.vet.last_visit ? `${data.vet.last_visit.visit_date} · ${data.vet.last_visit.clinic || 'Veterinary clinic'}` : 'No visit recorded'}</dd></div>
            <div><dt>Follow-up</dt><dd>{data.vet.follow_up ? `${data.vet.follow_up.next_visit_date} · ${data.vet.follow_up.status.replaceAll('_', ' ')}` : 'No follow-up planned'}</dd></div>
          </dl>
          {data.weight.trend && <WeightTrendContent trend={data.weight.trend} />}
          <div className="health-links"><Link to={`/pets/${petId}/weights`}>Weight history →</Link><Link to={`/pets/${petId}/visits`}>Vet visits →</Link><Link to={`/pets/${petId}/vaccinations`}>Vaccinations →</Link></div>
          <p className="health-disclaimer">{data.disclaimer || 'For information only. PetCare does not diagnose. Talk to a veterinarian if you are worried about your pet.'}</p>
          <button className="health-refresh" type="button" onClick={retry}>Refresh summary</button>
        </>}
  </section>
}
