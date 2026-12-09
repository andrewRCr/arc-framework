# Draft: dependency-update-review-path

- **Origin:** [internal]. Minted 2026-12-09 at `ci-cross-platform-hardening`'s inbound pass, from its entry `783150ee`
  (the updater half of that unit's former supply-chain pinning facet).
- **Purpose:** Decide whether and how ARC gives app-authored dependency-update pull requests a review and merge path,
  and how its records account for them.

- **State:** fresh. The routed entry `783150ee` in this unit's inbound list is its whole content; nothing is derived
  yet.
- **Class:** `[TBD]`.

---

## Problem / Motivation

Every workflow in this repository pins its actions to full commit SHAs. Dependabot keeps them current: it opens a
monthly grouped pull request for the GitHub Actions updates (`.github/dependabot.yml`, with a seven-day cooldown; #1215,
merged 2026-11-01, was one). These are app-authored pull requests. `main-protection` requires only a pull
request and `ci-ok`, so such a pull request can merge in the host UI once CI passes, outside ARC's review and records.
Hosted Codex refuses review requests on app-authored pull requests (reported by CineXplorer's session, 2026-10-30).

## Open design question

Whether ARC gives these pull requests the planning lane, an exempt class, or leaves them to the host UI alone, and how
its records account for each.

## Scope boundary (Won't Do)

Nothing yet. `ci-cross-platform-hardening` routed this here and keeps no part of it; the pins themselves have landed.
