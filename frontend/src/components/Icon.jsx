const paths = {
  paw: <><path d="M8 14c-2 2-3 3-2 5 1 2 4 0 6 0s5 2 6 0c1-2 0-3-2-5s-6-2-8 0Z" /><ellipse cx="5.5" cy="9" rx="2" ry="2.7" /><ellipse cx="10" cy="5.5" rx="2" ry="2.7" /><ellipse cx="15" cy="5.5" rx="2" ry="2.7" /><ellipse cx="19" cy="9" rx="2" ry="2.7" /></>,
  heart: <path d="m12 20-8-8C-2 5 7 0 12 7c5-7 14-2 8 5Z" />,
  chart: <><path d="M4 4v16h16" /><path d="m7 14 4-4 4 2 5-6" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="3" /><path d="M7 3v4m10-4v4M3 11h18m-13 5 3 3 5-5" /></>,
  arrow: <path d="M4 12h16m-6-6 6 6-6 6" />,
  shield: <><path d="m12 3 8 3v6c0 5-8 9-8 9s-8-4-8-9V6Z" /><path d="m8 12 3 3 5-6" /></>,
}

export default function Icon({ name, className = '' }) {
  return <svg className={`pc-icon ${className}`} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.paw}</svg>
}
