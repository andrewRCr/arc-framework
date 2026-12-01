# Notes: Naming Conventions

## Design review

The draft's adversarial review loop: design review (`draft-readiness`), cap 2 at `Heavy`, fold verification on. Each
pass is recorded with `arc review adversarial record`; the record carries the full disposition set and accounts.

### Pass 1 — 2026-12-01

- **Evaluator:** headless Codex `gpt-6.2-astra` at `xhigh`, fresh context on a disposable clone at `c2d3569eb3`.
- **Result:** 1 critical, 9 major, 4 minor after source verification; the reviewer graded F2 and F3 critical and F11
  major. All fourteen fixed: seven new-design folds (F1, F3, F4, F6, F7, F8, F10) and seven local corrections.
- **Shared causes:** stored and machine-read names (F1, F3, F4, F6); hand-listed surfaces (F2, F5, F9, F11, F12,
  F14); prior meanings of the new terms (F2, F10).
- **Owner decisions:** option (a) — stored and machine-read names keep their spelling until the identifier rename, and
  `## Work Unit` renames behind a landing check; the re-lay landing step, with project-manager.ARC's read that the
  manual step stands and the code trigger is captured (`849c6482`).
- **Outside the draft:** the sequencing constraint in `cohort-doc-conventions.md`; inbound entry `c2bc1569` to
  `goal-aware-direction`; capture `277c8de7` for the three workflows with no install entry.
- **Author fold grounding:** one correction (the generic "work item" citation's section).
- **Stop reason:** none; the Owner approved pass 2 with the recommendations.
- **Kept files** (evaluator run folder): `draft-review-pass1-prompt.md`, `draft-review-pass1.md`,
  `draft-pass1-reviewed.md`, `draft-pass1-folded.md`.

### Pass 2 — 2026-12-01 (limit reached; loop ended as re-entered)

- **Evaluator:** as pass 1, with pass 1's findings and fixes as context.
- **Result:** 1 critical, 6 major, 2 minor, each confirmed at the reviewer's grade. Four of the seven material findings
  came from pass 1's new-design folds, three needing new design again, mostly at the landing: the sign the loop was
  designing rather than reviewing. The Owner accepted the re-entry offer for the landing locus.
- **Shaping decisions (Owner):** `## Work Unit` keeps its name with the other stored and parsed names, since every
  checkout's build writes the one shared personal inbox record (F1, F3); a layout identity in the projection settings
  re-lays every checkout through the existing reprojection, replacing the manual step and folding capture `849c6482`
  (F5); a folder's `README.md` takes no qualifier (F7). project-manager.ARC informed of the re-lay change.
- **Local corrections:** sessions update between sessions (F2); the manual update covers method-override values and
  moved methods' fields (F4); each segment carries its pinning tests (F6); the live status-file admission rule named
  (F8); the cohort summary (F9).
- **Proportionality:** re-run over the layout identity; proportionate.
- **Kept files:** `draft-review-pass2-prompt.md`, `draft-review-pass2.md`, `draft-pass2-reviewed.md`,
  `draft-pass2-folded.md`.
- **Next:** readiness again, then a fresh loop with a fresh cap, taking both passes' findings as context.
