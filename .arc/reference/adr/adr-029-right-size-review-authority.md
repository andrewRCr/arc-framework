# ADR-029: Right-Size Review Authority

## Status

Accepted (2026-07-24).

## Context

[ADR-028] chose an App-owned evidence gate that would deterministically reconstruct review evidence, qualification,
findings, and closure into merge truth. Implementation exposed a proportionality problem: proving every review
judgment mechanically required a resident controller, receipt ledger, provider-specific reconstruction, repair
machinery, and operational rollout substantially larger than the review behavior it protected.

Some review decisions are inherently contextual. Whether an exact later-head delta preserves prior coverage, needs a
focused supplement, or warrants a complete pass depends on interaction risk and the substance of the change. Making
those decisions machine-provable does not remove judgment; it adds proxy rules and evidence churn around judgment
that an operating agent can usually make directly. Defaulting uncertain mechanics to a human permission turn would
also add friction without improving authority when the choice is bounded by existing permissions and budgets.

The repository still needs deterministic execution, reliable source ordering, exact-head invalidation, and a
deliberate merge lock. It does not need advisory review output to become autonomous merge truth.

## Decision

We will divide review authority by the kind of decision being made.

1. The CLI owns deterministic mechanics: immutable target and guidance bindings, source ordering, one-source-per-pass
   dispatch, bounded await, safe availability fallback, result normalization, thread settlement, pass accounting,
   lifecycle readiness, and exact-head lock/unlock operations.
2. The operating agent owns bounded applicability and review-strength judgment. It may select targeted verification,
   focused supplementation, or complete review within existing authority and budgets, proceeds without a permission
   stop when confident, and discloses the choice. Material uncertainty, new authority, or exceptional cost surfaces
   to the human.
3. The human retains mutation and commitment authority: finding-driven fixes, durable deferrals, external settlement,
   exceptional pass-ceiling overrides, final disposition, and integration.
4. `arc-cleared` is a thin lifecycle lock for the exact current candidate. A push re-locks the reviewed head, and the
   pinned default-branch workflow unlocks only a lifecycle-ready exact head after the final human interlock. The
   status is not proof of provider evidence and grants no autonomous merge authority.
5. No resident review controller, dedicated GitHub App, evidence ledger, eligibility oracle, or fix-carry proof model
   is part of this architecture. Review remains visible through the final pull-request disclosure record.

## Consequences

**Amendment (2026-08-04):** [ADR-031] displaces Decision #4's mechanism. `arc-cleared` — the required status,
its default-branch producer, and its push re-lock — is retired in favor of the host's native draft state. The
lock's purpose, its exact-current-candidate scope, and its refusal to claim provider-evidence or autonomous merge
authority are unchanged, but its **coverage narrows**, deliberately and as priced in ADR-031: draft does not
re-lock on push, team flow releases at the review handoff rather than the final interlock, and the errand
grooming lane releases before arming auto-merge because auto-merge cannot be armed on a locked pull request. Solo
flow alone still runs to merge authorization. What the narrowing trades for is zero host-side setup and no
producer machinery, against a residual the exact-head invariant and explicit merge authorization already bind.
The authority division — Decisions #1–3 and #5 — stands as written, and Decision #1's assignment of exact-head
lock/unlock operations to the CLI is what the replacement verbs implement.

### Positive

- Review mechanics remain deterministic and testable without forcing contextual judgment into proxy evidence rules.
- Confident bounded decisions do not consume a human permission turn, while their rationale and effect remain visible.
- The merge guard has one narrow purpose and fails closed on head movement without claiming stronger review truth.
- Provider adapters can evolve or fail over without changing the authority model.

### Negative

- Review applicability is not mechanically reproducible from a ledger; reviewers must evaluate the disclosed
  judgment against the actual delta.
- Agent quality matters at the judgment boundary, so material uncertainty must be surfaced rather than hidden behind
  a nominally deterministic verdict.
- The thin guard enforces lifecycle sequencing only; repository policy must not describe it as evidence-grade review
  enforcement.

### Risks

- An operating agent could under-scope a follow-up review. Exact-head invalidation, explicit disclosure, targeted
  verification, and the final human integration interlock make the decision inspectable without pretending to prove
  it mechanically.
- Teams that require evidence-grade regulated review need a separate system with that explicit operating and audit
  commitment; this architecture does not silently approximate one.

**Amendment (2026-12-01):** The August 4 amendment's grooming auto-merge path retired when planning and inbox
changes moved into the store. `arc review planning-grooming resolve`, implemented by
`resolvePlanningGroomingReviewCommand` in `scripts/review-gate/policy/planning-grooming-command.ts`, requires an exact
Git change set of eligible planning artifacts. Grooming updates those records in the store. A full-protection Errand
uses the reviewed merge path. `arc errand merge` uses `mergeErrand` in `scripts/integration/errand-merge.ts` to release
the configured draft lock for the approved target and merge that head directly, under [ADR-031].

**Amendment (2026-12-24):** [ADR-051] changes how this division is exercised for a design unit delivered as one pull
request and for an Errand. A stack member, one deliverable of an ordered delivery, keeps the decision as written until
it moves onto that record's rules.

- **Decision #2, displaced in part.** The agent no longer judges whether an earlier review covers a moved head, or picks
  among targeted verification, a focused supplement and a complete pass there. The CLI compares what would land with
  what was reviewed, and the review carries or the difference is read. The agent still judges what no comparison can,
  such as whether a finding holds and what to recommend for it.
- **Decision #3, exercised differently.** Finding-driven fixes and pass-ceiling overrides stay the human's. In a design
  unit delivered as one pull request, the author's own check is a review of unfinished work, so its in-scope fixes need
  no approval round. A finding the session would not fix still goes to the human, and an Errand's author check keeps its
  approval round. A review lane ends by itself once its bar is met, under review terms the human was shown; an unmet bar
  at the last allowed pass still goes to the human.
- **A base merge resolved by hand.** After a design unit's review has settled, and with complete admission evidence from
  the host, the agent commits the resolution without asking first, unless more than one resolution is defensible and
  they differ in something a user, a test or another unit would see. It names each alternative it set aside and why that
  one is strictly worse, and discloses both at the next stop. On an Errand, before that settlement, or without that
  evidence, the resolution goes to the human before its commit. The merge is then read before its push where the
  comparison calls for a read and a local reader can run. Where none can, it is pushed and read by a hosted pass on the
  pull request, or covered by a stop the human accepts.
- **Decision #5, displaced in part.** It ruled out a fix-carry proof model. The comparison is one: a fix the base
  already holds, or a head whose landing content is unchanged, carries by proof and needs no read. There is still no
  resident controller, dedicated App, evidence ledger or eligibility oracle, and no verdict is stored.
- **Why this meets an earlier concern.** The ordered-delivery design left a difference it could not prove equivalent to
  the human's explicit choice to treat it as covered, because no agent should be asked to claim that arbitrary changes
  are equivalent. Reading every unproved difference meets the same concern: no one makes that claim.

---

[ADR-028]: adr-028-compose-review-evidence-under-app-gate.md
[ADR-031]: adr-031-lock-merges-with-draft-state.md
[ADR-051]: adr-051-land-changes-through-one-head-bound-sequence.md
