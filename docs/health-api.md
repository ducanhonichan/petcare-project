# Health features: guide for the frontend (T38, T39, T40)

Four additions for the health side of PetCare. All endpoints need
`Authorization: Bearer <token>`. Full shapes are in Swagger (`/api-docs`,
tags **Health**, **Vet visits** and **Reminders**). `API_BASE` in `src/api/config.js`
already ends with `/api`, so the paths below are written without it.

## Database (once)

Check the target schema and run `database/003_vet_followup.sql` once on the database (TiDB Cloud).
Skip it if `vet_visits.next_visit_date` already exists. The script selects `petcare_db`;
adapt that schema name if needed. Run it before deploying the T38-or-newer backend.
It adds one optional column,
`vet_visits.next_visit_date`. Existing rows and the old API keep working. Then redeploy the
backend (Render). The configured build must install dependencies from the updated
lockfile (`npm ci`, or `npm install`), including `pdfkit`. This guide does not add
frontend controls by itself; the screens below are implementation work still to do.

## 1. Follow-up (re-check) date on a vet visit (T38)

- `POST /pets/:petId/visits` accepts an optional `next_visit_date` (`YYYY-MM-DD`).
  It must be a real date on or after `visit_date`. `null` or `""` means no follow-up.
- `GET /pets/:petId/visits` returns `next_visit_date` on every visit (or `null`).
- `GET /reminders/follow-ups?days=30` groups follow-ups of all pets as
  `overdue`, `due_soon`, `later` with `summary` counts, the same shape as `/reminders/upcoming`.
  Only the **latest visit of each pet** counts: after a newer visit the old follow-up is done.
- The morning email now also lists due-soon follow-ups (same email as vaccinations).

Frontend work:
- `src/pages/VetVisits.jsx`: add a "Next visit" date input (`min` = the visit date) and show
  "Follow-up: 2026-12-20" on each visit card when it is not null.
- Optional: a "Vet follow-ups" card next to the vaccination reminders on the Dashboard.

## 2. Weight change alert (T39)

`GET /pets/:petId/weight-trend?threshold=10`

| `status` | Meaning | Suggested UI |
|---|---|---|
| `NOT_ENOUGH_DATA` | Fewer than 2 records, or the last two are more than 60 days apart (`reason`: `NO_RECORDS`, `ONE_RECORD`, `FAR_APART`) | No badge, hint "Add another weight to see the trend" |
| `STABLE` | Change below the threshold | Small green "Stable" |
| `CHANGED` | Change of at least `threshold` percent. `severity` is `NOTICE` or `WARNING` (twice the threshold) | Yellow (NOTICE) or red (WARNING) banner on the weight chart page with `change_percent`, `change_kg`, `gap_days` |
| `GROWING` | Young pet (under 12 months) that gained weight | Neutral "Growing" |

Always show the line: "This is only a hint. Talk to a vet if you are worried."
`direction` is `UP`, `DOWN` or `NONE`.
Classification uses the unrounded percentage; `change_percent` is rounded for
display only. Do not recompute status from the rounded value in the frontend.
`GROWING` is a project heuristic, not confirmation that an animal is healthy.

## 3. Health summary of one pet (T39)

`GET /pets/:petId/health-summary` is built for a pet detail page, one call:

- `pet` (with `age_months`), `weight.latest` and `weight.trend`
- `vaccinations.summary` (counts), `vaccinations.next_due`, `vaccinations.items`
- `vet.last_visit`, `vet.follow_up`
- `attention`: list sorted from most urgent. Each item has `type`, `severity` (`HIGH`, `MEDIUM`, `LOW`),
  `message` (English, ready to show) and `date`. `needs_attention` is true when the list is not empty.
- `disclaimer`: show it in small text under the card.

Suggested UI: a card per pet on `/pets` with a coloured dot (red if any HIGH, yellow if MEDIUM or LOW,
green when `needs_attention` is false), or a new "Health" tab on the pet. Map `type` to an icon.

## 4. Printable health record, PDF (T40)

`GET /pets/:petId/health-report.pdf`

The endpoint needs the token header, so `<a href>` will **not** work. Download it with `fetch`:

```js
const response = await fetch(`${API_BASE}/pets/${petId}/health-report.pdf`, {
  headers: { Authorization: `Bearer ${token}` },
})
if (!response.ok) throw new Error((await response.json()).message)
const url = URL.createObjectURL(await response.blob())
const link = document.createElement('a')
link.href = url
link.download = `petcare-${petId}.pdf`
document.body.appendChild(link)
link.click()
link.remove()
setTimeout(() => URL.revokeObjectURL(url), 1000)
```

Put a "Download health record" button on the pet card or on the summary. Show a spinner while it
loads (about a second). The PDF has the attention list, weight history (latest 60), vaccinations and
vet visits (up to 200 rows). Costs are not printed.

## Rules behind it (for the report)

| Rule | Meaning |
|---|---|
| R8 | A follow-up counts only for the latest visit of a pet; it cannot be before the visit date |
| R9 | The weight alert compares the two latest records, only when at most 60 days apart; default threshold 10 percent; no alert for weight gain under 12 months |

## 5-minute smoke test (after the SQL and the redeploy)

1. Swagger → login with an online demo account → Authorize. Use a dedicated test
   pet: creating a newer visit closes the previous follow-up under R8.
2. `POST /api/pets/{petId}/visits` with `visit_date` today and `next_visit_date` in 3 days → 201.
   Send `next_visit_date` before `visit_date` → 400.
3. `GET /api/reminders/follow-ups` → that visit is in `due_soon`.
4. `GET /api/pets/{petId}/weight-trend` → a status (needs two weight records).
5. `GET /api/pets/{petId}/health-summary` → `attention` lists the follow-up.
6. Open `/api/pets/{petId}/health-report.pdf` with the Authorize token (Swagger "Try it out" →
   Download file) and check that Vietnamese names show correctly.
