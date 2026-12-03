# Inbound

## Inbound

### `[ ]` **Post-integration / post-merge extension fire-point**
- _Created:_ `2026-06-01`
- _Id:_ `38842098`

- _Routed from:_ `BACKLOG-INBOX`, work-routing-discipline retirement pass (2026-06-01). Folded here as the
  closest existing home — this WU already scopes optional post-merge aggregation fire-points; the owning WU
  decides at iteration whether deploy-governance fire-points belong here or spin out.
- _Concern:_ ARC's interlock model terminates at the integration-interlock — merge requires explicit human
  approval, but downstream production deployment is out of scope. Teams wanting ARC-style governance over deploy
  approvals (configurable autonomy, structured-prompt approvals, audit-trail consistency) have no discoverable
  hook today. Proposed: a new `post-integration` (or `post-merge`) extension fire-point — opt-in per project,
  declarative `.actions`, no scope creep into deploy-system specifics. Define fire-point semantics (merge commit
  vs. PR-merge event vs. manual post-merge invocation); a reference pattern for wiring deploy approvals via the
  structured-prompt model; decide whether a `deploy-interlock` belongs in the autonomy vocabulary (likely not —
  it implies ARC owns the deploy-floor decision; extensions are the loose coupling that keeps ARC out of
  deploy-system specifics).
- _Out of scope:_ deploy-system specifics, observability contracts, rollback semantics — adopters wire their own.
- _Scope-creep risk:_ data migrations, schema rollouts, feature-flag toggles all want similar hooks. Treat as one
  of several possible `post-*` points, not a deploy-specific addition.

### `[ ]` **Say in DEV-RULES that the early npm publish is not a release**
- _Created:_ `2026-09-19`
- _Id:_ `f9baa199`

- _Routed from:_ `USER-INBOX § Errand`, housekeep drain (2026-09-19).

- _Observation:_ `DEV-RULES.PROJECT.md:115-118` asserts "ARC is currently pre-public-release," but
  `@arc-framework/cli` has been on the public npm registry since 2026-03-10 (`0.0.0`, then `0.1.0` on
  2026-04-03) and shows ~22 downloads a month. Nothing was announced, documented, or intended for use, so the
  posture is accurate in substance; the registry traffic is mirror and scanner noise that any public name
  attracts.

- _Why it needs saying:_ two hosted reviewers in a row raised adopter-upgrade compatibility against this errand
  on the strength of the published artifact — CodeRabbit indirectly, then codex-pr as a blocking Major finding
  demanding a migration reader the rule forbids. Each cost a verification round, and the second had to be
  rejected against the rule. A reviewer working from the repository cannot distinguish a reserved name from a
  released product, and will keep reaching the same wrong conclusion.

- _Approach:_ one clause in the compatibility posture stating that an unannounced pre-release artifact on a
  public registry does not constitute release, and that the posture ends at the first announced release rather
  than at first publish. It is a disclosure of existing intent, not a change of policy.

- _Reach the reviewer, not only the rule:_ `DEV-RULES.PROJECT` is not in any channel a hosted reviewer reads. It
  reaches one only when a diff happens to touch it, which is why both reviewers here missed it. Carry a concise
  companion clause inside the `arc:review-guidance` block, which `review-activity-contracts` records as the sole
  channel by which an ARC rubric reaches a hosted reviewer. The block is duplicated by hand — AGENTS.md lines
  29-59 and the `.coderabbit.yaml` `path_instructions` copy — so the clause lands in both until
  `lint:arc:review-guidance` enforces the pairing.

- _Evidence for the placement:_ the codex finding cited `AGENTS.md#L44-L46` and closed on "the review rubric's
  compatibility and repository-contract dimensions" — exactly the two rubric lines it had been given. The rubric
  dimension fired correctly; what was missing was the posture that scopes it. Attaching the clause to that
  dimension is therefore targeted rather than decorative.

- _Scope it as the rule scopes it:_ cover only unpublished project-owned contracts and development-only persisted
  state, cite `DEV-RULES.PROJECT` as the authority rather than restating the rule, and carry the same retirement
  trigger. A blanket "pre-release, compatibility does not apply" would suppress legitimate findings — the
  external-seam enforcement test and the CLI's own command surface remain live obligations.

- _Captured during:_ the `noop-json-flag-retirement` errand, PR #652, 2026-09-19; placement decided with the Owner
  the same day.

### `[ ]` **Rebase release event proposals on the retired hook mechanism**
- _Shapes:_ `inbound "Post-integration / post-merge extension fire-point"; § What ARC needs internally, its optional`
- _Created:_ `2026-10-15`
- _Id:_ `5af8d1b3`

- _Routed from:_ `USER-INBOX § Work Unit` (`WU_Target: release-lifecycle`), housekeep drain (2026-10-15).

  aggregation fire-points.

- _Observation:_ The proposed post-integration/post-merge and pre-tag/post-release extension points assume a mechanism
  retirement removes.

- _Approach:_ Keep the release aggregation and governance questions, but decide the event/interface through the
  replacement’s actual contract; do not plan declarative .actions or promise an existing extension hook.

- _Captured during:_ `retire-extension-points` draft close, 2026-10-13.

### `[ ]` **Give changelog entries keyed at landing a re-key step at the first release that ships them**
- _Shapes:_ `What ARC needs internally (irrespective of release model)`
- _Created:_ `2026-12-03`
- _Id:_ `50977fd6`
- _Routed from:_ personal (andrew) § Work Unit

- _Observation:_ A change that adds an `arc update` notice keys its entry in
  `packages/arc-framework/changelog/versions.json` by the version `package.json` names when it lands.
  `filterChangelogRange` shows only entries keyed after a project's installed version, so an entry keyed to a version
  already published never reaches projects upgrading from it. `cutover-notes-removal`'s spec (D5) has "the first
  release that ships this change" re-key its entry, but no release procedure or verb does that.
  `cutover-tracked-state-removal`'s notice has the same exposure.

- _Approach:_ Add the re-key to the release procedure, or key new entries to an unreleased placeholder that the release
  resolves.

- _Captured during:_ `cutover-notes-removal` task generation, the task-list review's first pass.

