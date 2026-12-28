# Notes: Autonomy Levels

Background for `spec-autonomy-levels.md`. The spec holds every rule. This file holds what it leaves out: what was cut,
what was tried and failed, the risks accepted, and what the sibling units still need.

## Conditions still in force

- **Task generation waits** for the amendment that fits this spec to `review-orchestration-right-sizing`'s code, and
  for a complete review pass over the amended spec, since the spec's own review ended without a clean complete pass.
  Until then, faults outside the text its last checks read are an accepted risk. The amendment is worked from that
  unit's branch, ahead of its landing: the comparison below is against `1d4c0cc257`, and it is finished against the
  commit that takes in `main`. The build still waits for the landing.
- **The person is asked before the record that supersedes ADR-016 is written.**
- **The always-on commit command lands before the first public release.** Part 1 may land ahead of it on that condition
  only.
- **The limits' signs are read at each inbox drain** once part 1 has landed (`cohort-approval-flow-refinement.md`, §
  Coordination). The sign for a lost wait cannot be counted today, since nothing records a `prepare` that answers for a
  look already pending.

## The comparison with `review-orchestration-right-sizing`

Every decision in the spec, read against that unit's code at `1d4c0cc257`. The code was read and not run. Every code name
the spec cites still exists there. Decisions not listed hold as written. Nothing here is in the spec yet.

| Where in the spec   | What the code does now                                                                                       | What the amendment has to say                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| D3.10, criterion 12 | A push and a merge treat an exempt Errand as owing review (`requireErrandActReview`, `readActReviewClosure`) | The third case arises only where review is switched off, and its separate question goes                         |
| D2.2, D2.8          | The ceiling counts complete passes. A read of a fix or of a moved base is not counted                        | The confirmation names those reads, since the change gate that shows the review terms does not come             |
| D2.4, D3.6          | `arc errand merge` merges the base into an Errand (`runErrandBaseReconcile`), and `arc base merge` does not  | That command makes the reconcile's act entry. Run again after a landing it only closes, and needs no generation |
| D3.2, D3.10         | Only the merge command learns that a base merge is needed, after the person has approved                     | `host-policy-evidence` moves that merge ahead of the ask. Cited as a prerequisite, not designed here            |
| D2.5, D3.12         | A confirmed merge closes the Errand (`closeMergedGeneration`)                                                | The close entry and the grant's end are written by whichever command closes                                     |
| D3.5                | After a merge the next entry comes from `arc errand next`, since the merge's result carries no offer         | The matching grant is reported there as well as by `arc errand close`                                           |
| D2.7, D3.7          | `arc review resolve` answers `act-ready` or `closure-open` for a push and for a merge                        | How the `merge` boundary uses those results is set out below the table                                          |
| D3.9                | A comparison that cannot run is its own result, with a remedy (`could-not-run`)                              | That is a retry. It breaks out only where the remedy fails                                                      |
| D3.9                | A fix that grows past its approval stops at every level                                                      | It joins the break-outs the agent raises                                                                        |
| D2.11, first limit  | A push also needs a concluded read (`comparisonBlocker`)                                                     | The loss is a read run again. Publishing without it looks closed for a local read, which the amendment confirms |
| D4.2, `run-errand`  | 38,811 bytes, so its recorded size is gone and the 39,000-byte limit applies                                 | The text this unit adds is paid for in full by text it removes. Other queued work spends the same 189 bytes     |
| D4.4                | ADR-051 gives publication and the review terms to the person at the change gate                              | It stands, with a cross-reference to the new record                                                             |

- **D3.10 loses one question, which is put to the person as a cut.** An Errand whose review is neither settled nor stopped
  no longer reaches the merge, so "is no review needed?" is left with one case: a project that has review switched off.
  Four things stay:
    - review is read and never declared, which `errand-merge-release`'s conditions cite, so review being off never
      counts as settled for a merge given ahead;
    - the merge ask still opens with it in plain words: nobody has reviewed this change, because review is off in this
      project;
    - the confirmation says the same in words when the grant is given, since an empty list of sources is easy to miss;
    - a granted run has a change read even where the session would have called it exempt. It does not stop for an
      accepted stop, which only a person can give.
- **The `merge` boundary and the merge act's results,** agreed with `host-policy-evidence`, whose text for the printed
  command is planned and not yet in its spec:
    - `act-ready` leaves `mergeMethod` to be filled in from `arc review merge-method resolve`, and the approval covers the
      method. So the boundary is asked after both, and takes the completed request.
    - `merge-not-ready` carries the whole base-merge command (`errandBaseReconcileRemedy`), so the grant's generation can
      travel in it. Each of the three strict forms of `ErrandBaseReconcileInputSchema` that has to carry it needs a
      member for it, named apart from `request.identity.generation`, which is the claim's.
    - Only `reconcile-base` goes on without a stop. `reconcile-regenerable` is a merge by hand and stops as a conflict
      does, so D3.2's typed base reconcile means the clean one.
    - After a clean base merge the new head passes `arc check new-head`, is published and gets any read it owes, before
      the merge act is asked again.
    - `closure-open` is the third answer. The run makes the read it names and asks again, where today's flow asks the
      person nothing for that read.
    - A `retry`, or an `await` at its limit, halts the run and keeps its command, as today. It is logged as a stall
      (D1.3), and this design adds no loop.
- **A merge given ahead and a merge that is not ready.** D3.11 says that any failed condition brings the merge ask.
  `host-policy-evidence` asks only from an `act-ready` result, so a red check, a conflict or a missing host review holds
  the run before any ask. The amendment says which conditions still bring the ask: those `act-ready` does not cover.
  `draft-errand-merge-release.md` has the same sentence and needs the same correction.
- **Two units edit one rule.** `host-policy-evidence` extends the terms for a clean base reconcile in `DEV-RULES.ARC` §
  Review-Increment Invariant to an Errand, and D1.6 renames and rewrites that section. Whichever lands second keeps the
  other's text. The overlap that a base merge met is named in the merge ask, which D3.10 gains. D1.6 is worked from the
  section as it reads at `1d4c0cc257`, whose paragraph on a merge resolved by hand is new.
- **The other stop names agree.** That unit sorts its stops into progress, design, gate and break-out, as D1.2 does.
- **The inbound entry `3b08a78b`** asks for the kind of stop on every result that waits for a person. Its part about an
  Errand's publication and merge fits D1.2 and D2.7. Its placement is settled at the entry check.
- **To check once `main` is in:** `interlock-validation.ts`, which D3.6 relies on, and `sync-records.ts`,
  `sync-tree.ts` and `write-conflicts.ts`, which D2.3 relies on. All four changed there.
- **Not landed yet:** the overlap read's repairs (`eaf24b5e`), whose three faults are all still in the code, and the
  archive reads, of which `baaa3168` is being worked as an Errand.

## What was cut from the first aim

The aim is one durable autonomy level for each work item. These 28 things were in it, or followed from it, and are not
in this design.

| Cut                                                                    | Count | What became of it                                                                          |
| ---------------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------ |
| The design-unit levels, `task` through `implementation`                | 1     | `unit-scoped-review`                                                                       |
| The design-unit levels, `merge-ready` and above                        | 1     | `merge-ready-and-design-delegation`                                                        |
| Relays and orchestration                                               | 1     | `execution-delegation-doctrine`                                                            |
| The first step of a merge given ahead                                  | 1     | `errand-merge-release`                                                                     |
| The release of a granted Errand's review rounds                        | 1     | `errand-review-release`                                                                    |
| A person's confirmation before a merge                                 | 1     | `merge-confirmation`                                                                       |
| One answer for a list of merges                                        | 1     | Not built (`draft-errand-merge-release.md`)                                                |
| Parts of the release wrappers                                          | 8     | Not built (`draft-interlock-release-refinement.md`, "What goes, each a cut" and its table) |
| A grant under partial protection                                       | 1     | Not built                                                                                  |
| Named exceptions inside a run                                          | 1     | Possible later. A person withholds the grant or stops the run                              |
| Commits released at settings nobody chose                              | 1     | Waits for the always-on commit command                                                     |
| A personal default level, and advice on which to pick                  | 1     | `unit-scoped-review`                                                                       |
| The level in the harness's own status line                             | 1     | Not built. ARC shows it in its own output                                                  |
| A record that someone read an exact revision                           | 1     | Not built                                                                                  |
| Taking publication or review alone out of a grant                      | 1     | Not built. A push setting holds publication                                                |
| A grant for an Errand opened from several entries                      | 1     | `errand-queue-lists` settles how approvals combine                                         |
| Resuming a grant after a sync conflict                                 | 1     | Not built. A new approval clears it                                                        |
| The run's whole log in the recovery reading                            | 1     | Partly kept: the approved plan and the open span                                           |
| A count of how often each limit happens                                | 1     | Not built. A sign says where to look                                                       |
| Driving one granted run from two clones at once                        | 1     | Not built. A run can be moved                                                              |
| Giving an Errand's merge ahead after one of its decisions was reversed | 1     | Not built. The merge takes its own ask                                                     |

## What was tried and did not work

Each was in the draft or the spec, failed a review, and was replaced. The spec's § Alternatives & Rationale holds the
others.

- **Tracking a reversed decision until it was corrected.** First a correcting commit had to be recorded: a choice
  dropped before it was committed has none, and a recorded commit can be rewritten. Then the result had its own answer:
  the answer outlived the result it was given for. Then a merge given ahead was compared with the time of the reversal:
  a merge given again at the next stop passed. The rule that held compares nothing. A reversal is direction, and that
  Errand's merge always takes its own ask.
- **Listing, act by act, who approves once a grant has ended.** Each list missed a case, such as a hosted review that
  runs after publication. One rule replaced it: the Errand takes the change gate it missed.
- **Logging each push as an act.** A push names a branch and no commit, so a repeated one can send something else. A
  push of the Errand's own branch is no act.
- **A check for a stop that an older build made.** It asked for an act in the log on the exact head, and the newer
  build's own review satisfies that. The spec states the limit instead.
- **Stating what the records cost by naming the reads.** Each look found another read. The spec states the project's
  rule and measures every command the rule names. The 250 bytes it accepts for a finished Errand are 164 for two names
  in a Git tree and 86 for two format entries.
- **Listing how the overlap read falls short.** Each look found another way. The rule asks for positive evidence, and
  `draft-errand-merge-release.md` holds it.
- **Restating review's rules in this design's words.** Each restatement drifted from its source. The spec points to
  review's own answer.

## Options set aside

- **Building part 1 with the release of review rounds.** That work became `errand-review-release` on size: part 1 was
  forecast at 20 to 26 hours with it.
- **A commit rule that works before the always-on command lands.** The two ways were to build that command first, or to
  admit a granted commit at both of today's commit sites, which that command would then delete.
- **Changing ADR-001.** Its P2 stays as written. Seeding only `task` as a personal default, and superseding P2's scope
  clause, were both set aside.
- **Moving the merge given with a queue's approval to `errand-merge-release`.** It rests on this design's grant and log.
- **A return to drafting for the grant's rules,** offered twice. Each time the replacement removed more than it added.

## Risks accepted

The spec states four limits of its own (D2.11) and one for older builds. These are smaller, and it does not state them.

- **Two log entries drawing one ID.** About 1 in 86 million for 50 entries not yet synced. The list format fixes the
  length of an ID.
- **An old confirmation replayed after an approval was withdrawn.** It falls under D2.8: the confirmation guards against
  drift and not forgery.
- **A discarded sync conflict after two clones resumed one Errand.** The grant that stays is one nobody ended, and one
  clone runs it.
- **Protection changed to `partial` during an Errand.** Close, abandon, leave and promote then refuse an Errand that has
  its own branch, with or without a grant. Setting protection back lets it finish.
- **A promotion after an interruption.** A later session could promote without asking again after a reversal, if it
  skips the workflow's stop. No command has ever checked that stop.
- **A fork with the same branch name and head.** The review step refuses it (`errandHeadRepositoryFacts`).

## What the sibling units still need

Repairs to sibling drafts that no independent reader has read. Each unit's own review reads them first.

| Unit                                | What to read                                                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `errand-merge-release`              | The overlap condition as a rule, with its instances; its wait for the repairs to today's read; entries `b3c7b3a7` and `aa5a554c`                |
| `errand-review-release`             | The Scope Boundary line on the merge ask's two answers                                                                                          |
| `unit-scoped-review`                | Items 6 to 8 of entry `e965717d`; the two wider-level eval runs, held as entry `98515d27`                                                       |
| `interlock-release-refinement`      | The condition that its commit command lands before the first public release; whether it can land alone (`35dda44c`); the addition to `9473b395` |
| `merge-ready-and-design-delegation` | Entry `c970aa62`                                                                                                                                |
| `errand-queue-lists`                | How several approvals combine (`1a28da93`)                                                                                                      |

Work the spec's prerequisites wait for, held outside this unit:

- today's overlap read: project inbox `eaf24b5e`;
- the archive reads: project inbox `baaa3168`, `14bc02d5` and `6b9c5287`;
- a sync that pushes a reopened unit's branch ahead of its read: capture `f25f79ad`, for after
  `review-orchestration-right-sizing` lands.

## Names set aside

- **"Autonomy level"** is the term the closest prior art uses. "Ratchet" already names how `Class` is estimated and
  raised, and the storage import's rule. "Horizon" has a planning sense, "check-in" is version control's commit, and
  "checkpoint" is `arc integrate checkpoint`.
- **"Autonomy span"** is the compound because bare "span" is ordinary English across ARC.
- **`merge-ready`** was chosen over `merge`, since no level includes the merge, and over `merge-candidate`, since a
  Candidate is review's own record.
- **`design-delegated`** was chosen over `delegated`, since every level delegates something, and over `spec-gated`,
  which is jargon.
- **`determinate`** was `routine` until it met `classify-review-risk`'s class of that name: a `determinate` Errand can
  be a sensitive change.

## Prior art

Read for the model, and useful to the record that supersedes ADR-016.

- **Feng, McDonald and Zhang 2025, "Levels of Autonomy for AI Agents"** (arXiv 2506.12469). Levels are named by the
  human's role, and its "approver" level matches the top rungs. It warns of approvals given without reading. It treats
  autonomy as fixed at design time, so adjusting it while work runs is new ground.
- **Sarter and Woods, automation surprises.** Surprises come from mode changes the person did not command. So a level
  never changes by itself, a break-out pauses without lowering it, and every stop names it.
- **Parasuraman, Sheridan and Wickens 2000.** An automation level is set for each function (information, analysis,
  decision, action), which is the basis for keeping design stops apart from progress stops. **Sheridan and Verplank
  1978** is the original scale.
- **ten Cate, entrustable professional activities.** Entrusting one act and entrusting a level are different, as a
  one-off "your call" and a level are.
- **Ship / Show / Ask.** A review mode for each change. "Show" is the summary inside a span that does not stop.
- **ITIL standard changes.** Classes of work approved in advance.
- **Agent harnesses.** Claude Code always shows its permission mode and switches it in one gesture. Codex keeps its
  approval policy apart from its sandbox, and OpenHands its risk analysis apart from its confirmation policy: how far is
  kept apart from what is forbidden.
- **Discourse trust levels.** Automatic promotion is the pattern to avoid.
- **The gap.** Nothing found sets a person's stops along a plan's hierarchy as one adjustable setting, and no evidence
  exists on how often coding agents stop against errors or approvals given without reading.

## Units that narrow a stated limit

The spec's limits (D2.11) say what would close each. These units narrow one without closing it.

- **A launched review whose session ended:** `review-evaluator-launch`, where ARC launches the evaluator itself. A
  result lost with its session is its inbound entry `2ab1e147`.
- **One approved entry started twice:** `errand-queue-lists`, which is to show a start to other clones as it happens.

## Where retired text can be read

- **This unit's draft.** What only a later unit builds from went to `draft-unit-scoped-review.md` and
  `draft-merge-ready-and-design-delegation.md`. Its last version, with a table of every inbound entry it settled and
  another of every section it took in from two other units, is in the store's history of this unit's ref,
  `refs/arc/work/4c1cabc7-9169-4035-bf01-a86514c0550a`.
- **The two units folded into it.** `errand-autonomous-advance` (`f1934491-a788-4243-ac1a-b479fd8fb27e`) and
  `lifecycle-advancement-provenance` (`586e784b-fefd-40b3-a3ec-b83f891187ed`) were abandoned after their text was
  placed. Each is readable under `refs/arc/history/work/<UID>`, in the commit before the abandon.
