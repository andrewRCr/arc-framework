# Draft: rule-overrides

- **Origin:** [internal]: minted at the 2026-12-02 inbox drain from `6632024a`, `483bd6b4`.
- **Purpose:** Let the person approve an explicit override of an ARC default above stated floors, and keep a hard
  invariant only where an override is not operationally feasible.

- **State:** fresh. The captured concerns below are its whole content; nothing is derived yet.
- **Class:** `[TBD]`.

---

## Concerns

### Let the person have an agent skip, suspend or bypass an element of ARC when the work needs it, above stated floors

Captured as `6632024a`.

- _Observation:_ The Owner (2026-12-01, 8:34 am CT): "ARC needs some more flexibility. it's grown too rigid; sometimes
  that's exactly what you want, but … we need to allow a user to have an agent skip, suspend, or otherwise bypass
  elements of ARC on an as-needed basis. things come up ARC can't predict, and a tool that helps you and your agents
  most of the time, but makes things harder and ties your hands other times, is one that you like but eventaully stop
  using". Bounded by "'weakening X makes the product worse wrt model alignment with intent'", where "the pending evals
  work would help … and it would obviously vary by model". The Owner relates it to right-sizing (review orchestration,
  and others not yet planned) as a different facet.
    - The doctrine already allows much of it. `DEV-RULES.ARC` § Rule Authority makes every rule a default unless marked
      invariant; an agent discharges a default by naming the fact that discharges it, and an invariant's holder "may
      still make the reserved decision, and their making it is the rule working rather than a waiver".
    - The mechanism and the practice do not, as found so far. `ARC_SKIP` (declared checks at hooks) and `--no-verify`
      are barred for agents as an invariant, with no route by which the person's decision reaches them. The review
      gate's ceiling override is one bounded override of the Owner's. No verb lets the person waive an enforced step,
      gate or check for one occurrence and leave a record of it, and workflows read as fixed procedure even where their
      steps are defaults.
    - `autonomy-levels` (cohort `approval-flow-refinement`) names the same gap for stops ("A person who judges one
      concern low-stakes … has no way to say so inside ARC; the only escape from the rigor is working outside an ARC
      session") and designs a typed, durable, scoped grant the CLI consults at work boundaries (its § The grant), but
      only for when the agent stops for the Owner; its Won't Do keeps the merge gate and the integration interlock. The
      delegation-rule capture ("Say how an execution relaxation may stand…") settles the same question for delegation
      alone.
    - The right-sizing units (`review-orchestration-right-sizing`, `retrospective-right-sizing`, `planning-lane-relief`)
      remove or reduce machinery by design; none gives the person a bypass at the moment of need.

- _Approach:_ a design question first. Which elements a person may waive (a workflow step, a check, a gate, a review
  pass, a whole workflow) and for what scope (one occurrence, a session, a unit); the floors no waiver crosses
  (candidates: merge authority, exact-head integration, secrets, irreversible data loss); how a waiver is recorded so
  ARC's records stay truthful and visible later (who granted it, what it skipped, why), consistent with § Rule
  Authority's self-attestation limb; whether it extends `autonomy-levels`' grant rather than adding a second mechanism;
  and how `workflow-eval-harness` calibrates, per model, which rigor earns its cost. Decide whether this is its own
  unit, a member of `approval-flow-refinement`, or part of a right-sizing program.

- _Sequencing:_ the Owner places it; one design-heavy session at a time, and `naming-conventions` holds the design slot
  now. Whatever its home, route an inbound pointer to `autonomy-levels`, whose grant is the nearest mechanism.

- _Captured during:_ the Owner's remark to `project-manager.ARC`, 2026-12-01 8:34 am CT.

### Direction for `6632024a`: strong defaults with explicit, approved overrides

Captured as `483bd6b4`.

- _Observation:_ The Owner (2026-12-01, 9:55 am CT), on ARC's per-Errand review stops making the house comment sweep
  costly: "that constraint is exactly the kind of thing ARC needs to be more flexible on - this hurts rather than
  hinders, in this case. we should adopt strong defaults with explicit overrides, that kind of model, scalability,
  rather than hard invariants - user/codeowner approving, of course. a lot of this 'this can only work this way' stuff I
  built into ARC was a product of where models were at the time, and it's just totally different now, and likely to keep
  going in that direction; we want the opionated/principled defaults to stay, but yeah - where operationally feasible,
  the whole process should be flexible as needed. a throughline that you use unless otherwise configured/overridden ad
  hoc, but never in the way if you want or need to deviate".

- _Approach:_ merge into `6632024a` when it is placed; this widens it from a waiver above fixed floors to a review of
  the invariants themselves.
    - State the principle as a product direction (`PROJECT-PRD` or an ADR): opinionated defaults are the throughline;
      configuration makes standing changes; an ad hoc override, approved by the user or code owner, serves the moment of
      need.
    - Inventory ARC's invariants (the 14 `[invariant]` marks in `DEV-RULES.ARC`, the CLI's hard refusals, the workflows'
      always-stops) and sort each into a default with an explicit override, or a floor kept only where an override is
      not operationally feasible, saying why.
    - Keep § Rule Authority's line that an override is the holder's decision, never the agent's own, and record each
      override where reviewers already look. Calibrate per model with `workflow-eval-harness` where it exists.

- _Sequencing:_ as `6632024a`. Until its design settles the model, new designs and Errands prefer a strong default with
  an explicit, approved override over a new hard invariant, and say why where they make something invariant; existing
  invariants stand until then.

- _Captured during:_ the Owner's remark to `project-manager.ARC`, 2026-12-01 9:55 am CT.

## Related

- `autonomy-levels` § The grant is the nearest existing mechanism; its inbound list holds a pointer entry.
