## Description

### `[ ]` **Stamp a capture's Created date from the local calendar, not UTC**
- _Created:_ `2026-12-08`
- _Id:_ `b24319dc`

- _Observation:_ `arc route --to personal` stamps a capture's Created field from the UTC date, so captures filed in
  the evening in US Central read the next day (four captures filed 2026-12-07 after 6 pm CT read 2026-12-08). The
  reminder nudge ages from that field, and the Owner dates by the local calendar.

- _Approach:_ stamp the Created field from the local calendar date, with a test that pins a time zone and an evening
  UTC instant.

- _Captured during:_ the `shipped-publication-refresh` Errand (friction, Owner-approved capture).
