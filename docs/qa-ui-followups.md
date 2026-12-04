# Vet follow-up UI checks

Validated locally with a fixture API, 2026-12-04. No production records changed.

- Blank follow-up saves as `null`; an equal date and a later date save and appear in history.
- A date before the visit date is blocked by the input minimum and a submit guard.
- Changing the visit date updates the follow-up minimum.
- A server 400 message remains visible and the entered dates are preserved; retry succeeds.
- Dashboard renders Overdue / Due soon / Later groups and links to the pet's visits.
- Empty follow-ups, API error and retry states checked.
- Form and Dashboard checked at 375 px without horizontal page overflow.
- ESLint and production build pass. Existing large-bundle warning remains.

After merge/deploy: repeat with a dedicated online test pet. Adding a newer visit
completes the previous follow-up under R8. The optional column must already exist
on the target database, as described in `health-api.md`.
