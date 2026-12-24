# Notes: Autonomy Levels

Background for `spec-autonomy-levels.md`. The spec holds every rule. This file holds what it leaves out: what was cut,
what was tried and failed, the risks accepted, and what the sibling units still need.

## Conditions still in force

- **Task generation waits** until `review-orchestration-right-sizing` has landed and this spec has been checked against
  that code. One amendment is expected. The amended spec takes a complete review pass before any task is written, since
  the spec's own review ended without a clean complete pass. Until then, faults outside the text its last checks read
  are an accepted risk.
- **The person is asked before the record that supersedes ADR-016 is written.**
- **The always-on commit command lands before the first public release.** Part 1 may land ahead of it on that condition
  only.
- **The limits' signs are read at each inbox drain** once part 1 has landed (`cohort-approval-flow-refinement.md`, §
  Coordination). The sign for a lost wait cannot be counted today, since nothing records a `prepare` that answers for a
  look already pending.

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
