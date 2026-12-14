## Inbound

### `[ ]` **Model provider-aware required-check attempt authority**
- _Shapes:_ `Direction: the required-check read, which gains provider identity and attempt ordering`
- _Created:_ `2026-12-08`
- _Id:_ `1d2e3836`
- _Routed from:_ 92fd41c5-b9d9-48ae-95d1-395b6aeb93e2 § Inbound

- _Observation:_ GitHub rulesets identify a required check by context plus `integration_id`, but ARC's current
  observation boundary projects host rows immediately to `{ name, state }`. During PR #561 reruns, an older failed
  `merge-ok` and a newer running replacement were therefore indistinguishable attempts, and failure-dominant
  aggregation selected the stale result. Check runs and legacy statuses also expose different provenance and
  ordering fields, so name-only local recency would invent authority the host has not supplied.

- _Interim extraction:_ `hosted-review-ci-failure-surfacing` conservatively keeps conflicting duplicate rows
  pending until GitHub's rollup converges; it does not claim which attempt is latest or collapse distinct providers.

- _Approach:_ carry provider/integration identity and host-supported attempt ordering through the check observation
  boundary, define fail-closed treatment for missing or incomparable provenance, and select the latest authoritative
  attempt without combining evidence across heads. Coordinate the model with aggregate review status and the
  hosted-pending diagnostic path rather than adding a second check-state authority.

- _Captured during:_ `hosted-review-ci-failure-surfacing` boundary recon, 2026-09-07.

### `[ ]` **Follow the host: a clean change to the base keeps the merge approval when the host doesn't require an up-to-date branch**
- _Shapes:_ `the merge and reconcile decisions this unit makes read the host's branch rules`
- _Created:_ `2026-12-14`
- _Id:_ `2a344c2b`

- _Observation:_ on 2026-12-14 a session asked the Owner for a fresh merge approval for the same head because `main`
  moved during the merge. `main`'s ruleset (`main-protection`) does not require an up-to-date branch
  (`strict_required_status_checks_policy: false`), and `strategy-integration.md` binds authorization to the exact head
  and target, not a base OID. Disjoint base movement already keeps the approval there; overlapping movement still enters
  a reconcile, a new head and a fresh approval, which is stricter than the host's own rule. Which path the session took
  is being established with it.
- _Approach:_ the Owner's direction (2026-12-14, 10:48 am CT, "yes"): when the host's authoritative branch rules do not
  require an up-to-date branch, any base movement that Git merges cleanly, overlapping or not, keeps the exact-head
  merge approval, and no reconcile or re-ask follows; only a conflict, a changed head, or a host rule that requires
  currency stops. Read that rule from the branch's protection and rulesets (this unit's branch-rules read), and treat a
  transient unknown mergeability right after base movement as a wait, not a reason to re-ask. A wider audit of where
  ARC is stricter than the repository's configuration is running; its findings may add entries.
- _Captured during:_ `project-manager.ARC`, the Owner's question about merge re-approval, 2026-12-14.

### `[ ]` **A clean overlapping base move keeps the merge approval once its reconcile and checks pass (replaces `2a344c2b`'s approach)**
- _Shapes:_ `how merge and reconcile decisions treat base movement the host does not require`
- _Created:_ `2026-12-14`
- _Id:_ `0fdbe3aa`

- _Observation:_ the case that prompted `2a344c2b` was overlapping movement: `slug-reuse-admission` (#1525) shared four
  substantive paths with `main`'s new commits, so `run-errand` Step 6 reconciled and asked again, as
  `strategy-integration.md` and `strategy-concurrent-work.md` ("overlapping or unknown movement reconciles") direct. The
  reconcile also runs checks on the combined tree, which catches a break between the two changes before it lands.
- _Approach:_ the Owner chose option B (2026-12-14, 11:44 am CT, "B - as recommended"), over following the host fully
  (no reconcile) and over today's rule. Keep the typed base reconcile and its checks on the combined head, but carry the
  exact-head merge approval across it when the reconcile is clean (no hand resolution) and the new head's checks pass;
  only a conflict, a failed check, a host rule that requires currency, or a change to the branch's own content stops
  and re-asks. Where the host does not require an up-to-date branch, disjoint movement keeps the approval as now. This
  replaces `2a344c2b`'s "no reconcile" approach; that entry's observation stands.
- _Captured during:_ `project-manager.ARC`, the Owner's answer on merge re-approval, 2026-12-14.

