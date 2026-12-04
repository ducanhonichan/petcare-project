# UI upgrade brief (T41)

Goal: make PetCare look and feel modern (motion, more images) without making it slow, and show
the new health features (`docs/health-api.md`). The team's reported Lighthouse baseline
on the Dashboard is Performance 93, Accessibility 93, Best Practices 96, SEO 82.
This PR does not include the measurement artifact. Remeasure on the deployed page
and save the report, URL, date and desktop settings before accepting the upgrade.
The target is Performance 90 or more.

No social network in this round. Only the visual upgrade and the health features.

## What we found in the current UI

- The Home page is only a title and a bullet list. It is the first page the teacher sees.
- Styles are plain CSS (`src/App.css`, about 1000 lines). No animation or UI library is installed.
- The existing pet hero image is `src/assets/hero.png`; React/Vite starter SVGs also exist.
- Pages: Home, Pets, Weights, Vet visits, Vaccinations, Dashboard, Profile, Admin, Login, Register.

## Rules

1. **Motion with CSS only** (transitions and `@keyframes`). No new library is needed.
   Wrap motion in `@media (prefers-reduced-motion: no-preference)` so people who turn animation off are respected.
2. Animate only `transform` and `opacity` (cheap). Durations 150 to 400 ms, one easing curve everywhere
   (for example `cubic-bezier(0.2, 0.8, 0.2, 1)`).
3. **Images:** WebP or optimized JPG, each under about 150 KB, with `width`, `height`, `alt` and
   `loading="lazy"` (except the hero image). Put them in `frontend/public/images/` (or `src/assets`).
4. **Image rights:** use only free-licence images (for example Unsplash or Pexels, or our own SVG
   illustrations). Save the author and link in `frontend/public/images/CREDITS.md`. Do not take
   photos from random websites.
5. Keep colour contrast readable (Accessibility score) and keep keyboard focus visible.
6. Do not change API paths, request bodies or route names. This round is visual plus the small
   additions listed under "Health features".

## Changes, in priority order

### 1. Home page (biggest impact)
- Hero section: big headline, one sentence, two buttons (Log in / Register or Go to Dashboard),
  one large pet photo or illustration on the side.
- Three or four feature cards with an icon or small image: Health records, Weight chart,
  Vaccination reminders, Vet follow-ups. Cards lift slightly on hover (`translateY(-4px)` + shadow).
- Fade-and-slide-in when the section scrolls into view (use `IntersectionObserver`, add a class once).
- A short "How it works" strip: Add your pet, Record health, Get reminded, Print the record.

### 2. Navigation and page transitions
- Sticky navbar with a soft shadow after scrolling, active link underline that slides.
- Simple fade between pages (a CSS class on the route container).

### 3. Pets and Dashboard
- Pet cards with the pet photo on top (use `PetAvatar`), hover lift, soft entrance (stagger 50 ms per card).
- Dashboard stat cards: numbers count up once on load (a small `useEffect` counter, 600 ms).
- Empty states with a friendly illustration instead of plain text (`StateDisplay`).
- Skeleton loading (grey shimmering boxes) instead of "Loading...".

### 4. Health features (new, small)
Details and response shapes are in `docs/health-api.md`.
- **Vet visits page:** "Next visit" date input and a "Follow-up" line on each visit card.
- **Weight page:** trend banner from `GET /pets/:petId/weight-trend` (green stable, yellow notice, red warning).
- **Pet card or detail:** health summary (`/health-summary`): coloured dot, the `attention` list, next vaccine due.
- **"Download health record" button** that saves the PDF with `fetch` + blob (the endpoint needs the token header).
- Optional: "Vet follow-ups" card on the Dashboard from `GET /reminders/follow-ups`.

### 5. Small touches
- Buttons: pressed state (`scale(0.98)`), loading spinner on submit.
- Toasts for success and errors instead of alerts.
- A consistent set of icons (inline SVG; no icon font).

## Suggested split of work

| Part | Who |
|---|---|
| Home page, animations, images, page polish | Frontend (Đức Anh), using this brief |
| Health features screens | Frontend (Đức Anh), using `docs/health-api.md` |
| API, database and tests | Done in PR T38, T39 and T40 |

## Acceptance checklist

- [ ] `npm run lint` and `npm run build` pass
- [ ] Lighthouse (desktop, Dashboard) Performance is 90 or more
- [ ] Works at 375 px width (no horizontal scroll)
- [ ] Animations are off when the system asks for reduced motion
- [ ] Every image has `alt`, size attributes, and a line in `CREDITS.md`
- [ ] Saving a visit without a follow-up still works; a follow-up before the visit date shows the API message
- [ ] The PDF downloads with the Bearer token and Vietnamese names look right
