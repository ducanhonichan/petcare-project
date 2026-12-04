import { Link } from 'react-router-dom'
import { useSessionUser } from '../auth/session'
import Icon from '../components/Icon'

const features = [
  { icon: 'heart', title: 'One home for every record', text: 'Keep profiles, veterinary visits and vaccination history together.', label: 'Meet your pets', color: 'mint' },
  { icon: 'chart', title: 'See the bigger picture', text: 'Turn weight measurements into a history you can follow over time.', label: 'Track their progress', color: 'peach' },
  { icon: 'calendar', title: 'Keep the next date in sight', text: 'See which vaccinations are overdue or coming up next.', label: 'Stay on top of care', color: 'lilac' },
]

export default function Home() {
  const user = useSessionUser()
  return <div className="home-page">
    <section className="home-hero" aria-labelledby="home-title">
      <div className="home-hero-copy">
        <p className="eyebrow"><span className="eyebrow-dot" /> A LITTLE CARE, EVERY DAY</p>
        <h1 id="home-title">Their health.<br />All together.</h1>
        <p className="home-lead">More happy moments. Less keeping track.<br className="desktop-break" /> Give your pets' health records a place to call home.</p>
        <div className="home-hero-actions">
          <Link className="pc-button pc-button--primary" to={user ? '/dashboard' : '/register'}>{user ? 'Go to Dashboard' : 'Start caring'}<Icon name="arrow" /></Link>
          <Link className="pc-button pc-button--text" to={user ? '/pets' : '/login'}>{user ? 'Meet your pets' : 'I already have an account'}<span aria-hidden="true">↗</span></Link>
        </div>
        <p className="home-trust"><Icon name="shield" /> Your pets. Your records. Your space.</p>
      </div>
      <div className="home-hero-visual">
        <img className="home-hero-image" src="/images/petcare-companions.webp" alt="A golden retriever puppy and an orange kitten sitting together" width="720" height="720" fetchPriority="high" />
        <div className="home-photo-caption"><span className="home-caption-icon"><Icon name="heart" /></span><div><strong>For the ones you love.</strong><span>A little more peace of mind.</span></div></div>
      </div>
    </section>
    <section className="home-features" aria-labelledby="home-features-title">
      <div className="home-section-heading"><div><p className="eyebrow">CARE, WITHOUT THE CLUTTER</p><h2 id="home-features-title">Small habits. Healthier records.</h2></div><p>Everything you need to keep their story together.</p></div>
      <div className="home-feature-grid">{features.map(feature => <Link to={user ? '/pets' : '/register'} className={`home-feature home-feature--${feature.color}`} key={feature.title}>
        <span className="home-feature-icon"><Icon name={feature.icon} /></span><h3>{feature.title}</h3><p>{feature.text}</p><span className="home-feature-link">{feature.label}<Icon name="arrow" /></span>
      </Link>)}</div>
    </section>
    <section className="home-steps" aria-labelledby="home-steps-title">
      <div><p className="eyebrow">ROOM FOR EVERY PAW</p><h2 id="home-steps-title">Better organized.<br />From the very first pet.</h2><p>A simple routine for the care you already give.</p></div>
      <ol className="home-step-list">
        {[['01', 'Make them a profile', 'Add a name, a photo and the details that make them unique.'], ['02', 'Build their health story', 'Record weights, veterinary visits and vaccinations as they happen.'], ['03', 'Know what comes next', 'Check your dashboard for upcoming and overdue vaccination dates.']].map(([number, title, text]) => <li key={number}><span>{number}</span><div><h3>{title}</h3><p>{text}</p></div></li>)}
      </ol>
    </section>
    <section className="home-invitation"><Icon name="paw" /><h2>A good day to care a little closer.</h2><Link className="pc-button pc-button--light" to={user ? '/pets' : '/register'}>{user ? 'View my pets' : 'Create your free account'}<Icon name="arrow" /></Link></section>
  </div>
}
