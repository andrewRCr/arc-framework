# Draft: review-guidance-cut

- **Origin:** [internal] — extracted from `review-orchestration-right-sizing` on 2026-12-08, by the Owner's boundary
  decision recorded in that unit's draft.
- **Purpose:** Cut the review guidance that a command or another passage already states, and give the review doctrine
  one home.
- **State:** Draft — maturing (2026-12-08). The cut list is decided; the doctrine's home is open.
- **Created:** 2026-12-08

---

## Grooming Status

- **Readiness:** maturing.
- **Class:** `Light`, seeded at the extraction: the cut list is given and no design is authored before the work starts.
  This unit's own planning confirms it.
- **Resolved (2026-12-08):** the direction and the first list under The guidance cut.
- **Open:**
    - Whether the doctrine gets a new strategy chartered against `strategy-integration`, or `review-model` stays its
      home with the principle added there (`bb743704`, `b91d0368`).
    - Whether each duplicate's named home is right once the text is read side by side.
- **Next:** this unit's own draft-design pass.

## The guidance cut

Decided (the Owner, 2026-12-08): the review text that a command or another passage already states is cut, and the
review doctrine gets one home. The list below is the guidance audit's review slice, measured at `3803f2b580`.

- `d5bc5ad7`, first list (65 KB, cut once the design says so): `integrate-work-unit` § 10's checkpoint, merge and
  retry arms (10.0 KB; each result carries `remedy.text` and `remedy.argv`, and parsed results showed six of the 33
  pairs it names); the release-notes format rules (refused as `malformed-release-notes`); § 11's account of
  `arc teardown`; § 3's settled-review check (`review-settled` is in the workflow three times and in no source file);
  `review-triage` on what `arc review respond` copies, renders and binds (5.2 KB); `review-response`'s planner states
  (4.7 KB); `code-review-standard` and `code-review-frontline`, whose defaults the `standard-review/v1` contract
  renders. Duplicates to one home each: convergence and "a complete pass never replaces a fix check" (five places;
  `review-model` § Convergence and permission); severity and gating (three; `review-triage` § 2); chunked carrier mode
  (three); the pass caps (four, in no source constant); the successor-pass judgment (three). `review-model` § Review
  family is a 4.9 KB table of links every review method loads.
- `d5bc5ad7`, what stays as prose (78 KB): shared causes, successor passes, the re-inspection test and trend readings;
  the adversarial identity contract, exit-gate judgment, fold grounding and context provisioning; the rubrics;
  verifying and grading a finding; the risk call; what a pull request says; the criteria walk; alignment and
  completion notes.
- `bb743704`, `b91d0368`: no adopter-facing strategy owns review architecture. `review-coverage-cadence` shipped the
  pass model as the `review-model` method with one operation per review type (`planning-review`, `code-review`,
  `verification-review`), so a strategy, if minted, carries rationale and the throughline and points at those; it is
  chartered against `strategy-integration`. The principle to home: review applicability follows covered content, not
  head movement.

## Scope

- The first list under The guidance cut (65 KB) and its duplicates, in the package source with its project copy kept in
  step.

## Non-goals

- The 82 KB that needs CLI work first, and how much detail the remaining text carries (`1cfca760`): both stay with
  `review-orchestration-right-sizing`.
- The text listed as staying prose.
- Removing the frontline lane or its method, which is `local-review-default`'s.

## Coordination

- The throughline every member works against is in `draft-review-orchestration-right-sizing.md`;
  `cohort-review-right-sizing.md` names it and the seams between members.
- `local-review-default` also changes `code-review-frontline` and `code-review-standard`; whichever lands second
  re-reads its list against the other's change.
- `strategy-knowledge-evolution.md` applies to moving or re-homing agent-facing guidance.

---
