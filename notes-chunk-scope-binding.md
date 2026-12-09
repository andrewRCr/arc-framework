# Notes: chunk-scope-binding

## Planning review

### Design review

#### Pass 1 of 2 (2026-12-09), ended as re-entered

- **Artifact:** `draft-chunk-scope-binding.md` as the reviewer read it, sha256
  `0e7863162d70dcfb7ead2be7361c87bd5c9ef940e00a5102d72f18a9da0eb687` (449 lines), before the Stored formats section.
- **Look:** one fresh whole-target reviewer, headless Codex on the registry's review route, on a push-disabled
  disposable clone detached at 6ba21605e7, given the draft, its meta, the inbound list as it stood before the planning
  pass, the neighbouring units' records and the two briefs, and no author reasoning. It reported loading no personal
  or session files. 964 s.
- **Rubric:** `assess-draft-readiness`, `assess-design-proportionality`, `design-audit` and `source-grounding` at
  artifact scope; digest `sha256:0f81b73fe523b4f576e8f20cae077869342d4d06216fd9b94c4688fd2e243264`, the four method
  files in that order at 6ba21605e7. The grading bar was the project's review bar for designs and specs.
- **Look files,** in the unit's scratch folder under `adversarial-review/`: prompt
  `9dc0ea6b2ba2499868b223d558e1e81d89e2d4c9233905e73db00501782d4b80.md`, with two paths on the authoring machine
  withheld; prompt `0e984f642a9ca50062162dea62324070ad0a2d93295eaf3cb0f24e0fec4fd63d.md`, the exact prompt, stored by
  automatic write-back before the paths were withheld; report
  `4c86107fcfa9f93c351f63497e485bc05091024c69bb1df4fc21e1098c270a63.md`.
- **Result:** not ready. 28 findings (5 critical, 17 major, 6 minor). Verified at source: 26 hold, F20 does not, F21
  is overtaken. Recorded with `arc review adversarial record` (`draft-readiness` pass 1, stop reason `re-entered`).
- **Held up:** one logical pass with one attested aggregate; the identity diagnosis; one root per prepared review with
  no cap; whole-file chunks; the guard kept apart from deadline checks; the partition outside retry terms; the success
  signal.
- **Settlement (the Owner, 8:13 am CT, "agreed"):** return to shaping over six causes, then a fresh loop with these
  findings as context. A guard for arc-framework goes to an Errand; `project-manager.ARC` routed it as personal
  § Errand `f11f9f52`. A follow-up entry for the guard's code went to `review-request-contracts` as `8f59c7c2`. The
  unit stays one work unit at about 9,000–10,500 changed lines. The stored brief has its machine paths withheld.

| Cause                                     | Findings            | Direction taken into shaping                                                                                                     |
| ----------------------------------------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| A read's identity, replacement, retention | F1, F3, F6, F7, F13 | Read ids; cascade over found reads; repartition keeps unchanged chunks; kept copies; disclosures pass to attest as written       |
| Where the series proof lives              | F2, F8, F9          | A receipt member on both arms; series keyed by owner and operation; every chunked receipt publication requires the series        |
| What coverage is over                     | F4, F14, F17, F19   | The range the review reads; `next` returns the inventory; structured composition; either landing order; a chunked Errand refused |
| Closure and seams                         | F10, F12, F15       | Seams as a tree; the guard says what it covered; the guard's code is a limit                                                     |
| Finding assignment                        | F5, F11, F21        | Group is the raising scope; intake reconciles statuses and child findings                                                        |
| The aggregate's packet                    | F16, F18, F22       | An index read on demand; writer per section; the relay and attention limits                                                      |

- **Others:** F23 folds into the planned ADR. F20 rejected: attest checks `confirmTarget` before appending and refuses
  with `receiptRecorded: false`, so no redo goes uncounted. F21 rejected as overtaken: right-sizing's D2.5 carries it
  as inbound `86f00399`. F24–F28: their claims are cut, not corrected.
