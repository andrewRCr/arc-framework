# Inbound

## Inbound

### `[ ]` **Decide whether "a complete pass finds no critical or major finding" is a reachable bar for a large draft**
- _Created:_ `2026-12-08`
- _Id:_ `be708447`

- _Relates to:_ `16043aec` (the trend rule) and `28907845` (cut-backs cut text, not capability)

- _Decision:_ the Owner, 4:54 pm CT 2026-12-08 ("yes"), to put this question to this unit, after: "deferring/cutting
  helps *this* session avoid a problem but it doesn't help the *project*. my concern is the latter, always".

- _Observation:_ every large draft's complete passes on 2026-12-08 found many material findings, at every look:
  `review-orchestration-right-sizing` 23 then 28; `store-cross-call-sharing` 24 then 21; `review-evaluator-isolation`
  13 then 13; `local-review-default` 12, 7, 10, 9, then 11 at its spec. The drafts run 100–120 KB, and each look's
  fixes add text, so the subject grows as it is reviewed. `review-model` § Successor passes reads a high or flat
  series as "the defects come from the change itself", and the bar is a complete pass with no critical or major
  finding. If that bar is out of reach for a draft this size, the only exit a session can see is a smaller subject,
  and on 2026-12-08 sessions repeatedly took it by cutting scope.

- _Question for the design:_ does the bar scale with what a draft decides, or should a draft's size be held down
  instead (decisions in the draft, evidence and history in notes, detail in the spec), so that the bar stays reachable
  without cutting scope? What does a high, flat series read as when most findings are new detail in new text rather
  than a wrong decision? Engage the capture-recapture reasoning the method already cites before changing it.

- _Captured during:_ `project-manager.ARC`, 2026-12-08.

