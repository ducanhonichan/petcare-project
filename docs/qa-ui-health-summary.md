# Health summary and weight trend UI checks

Validated locally with a fixture API, 2026-12-04. No production records changed.

- Weight page shows NOTICE, WARNING, GROWING, STABLE and NOT_ENOUGH_DATA.
- FAR_APART explains the 60-day window. Empty summary shows missing-record hints.
- STABLE with a rounded display value of 10% stays STABLE: no client reclassification.
- API errors and retry checked independently of the weight history.
- Refreshing weight history refreshes the trend; successful mutations use the same refresh.
- Pet View loads the summary on demand, including attention, next vaccine due,
  latest weight, last visit and follow-up. It always shows the API disclaimer.
- Summary errors and retry checked. Loading requests are cancelled on unmount;
  changing pet ID cannot display the previous pet's summary.
- Summary and weight page checked at 375 px without horizontal page overflow.
- ESLint and production build pass. Existing large-bundle warning remains.

After merge/deploy: repeat on an online demo pet. The banner is an informational
hint, not a diagnosis; GROWING does not confirm good health.
