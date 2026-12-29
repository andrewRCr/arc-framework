# Notes: Goal-Aware Direction

## Planning review: first loop, ended as re-entered

**Draft review, pass 1 of 2.** Rubric: draft readiness (divergence), design proportionality, design audit and source
grounding, with `## For the spec` as context only. Reviewed version: `draft-goal-aware-direction.md`, sha256
`a215626d0c39ef29c689f7e3e0ae4296ed6821c382dc62e3eff6faa4dc67a8bd`. The runner was independent and loaded no session
files. It reported 24 findings, 5 critical, 15 major and 4 minor, verified at source as 1, 16 and 7. All 24 were
approved as fixes.

| Finding                                                                                              | Reported | Verified | Action                 | Account                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------- | -------- | -------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1: A single unresolved Work name puts an unbounded lineage scan on project status                   | critical | major    | fix (local correction) | The block reads nothing more for a unit's name; a name the listing lacks is flagged with no lookup (§ What ARC shows, Cost).                        |
| F2: Linked checkouts skip the paused-work read that the session cost model assumes                   | major    | major    | fix (local correction) | Cost statement corrected: a unit's checkout reads only the document, and the list between units uses the primary checkout's existing read.          |
| F3: Saving a stale projected order can read every past version of the document                       | critical | major    | fix (local correction) | Cost stated; the store fix that bounds it is the Errand `stale-save-base-search`, a prerequisite of landing (§ Scope boundary, Dependencies).       |
| F4: Leaving Work identity to the spec can retarget an entry to a different generation                | critical | major    | fix (new design)       | Names are kept as typed with no UID, matched by current name, with the reuse limit stated (§ What `Work` means).                                    |
| F5: Personal entries have no defined lifecycle when somebody else lands or renames their work        | critical | major    | fix (new design)       | A personal document changes only by its owner's acts, and housekeeping clears the rest; cut-table row added (§ The personal document).              |
| F6: Mixed work has no determinate state, priority, distance or session eligibility                   | critical | critical | fix (new design)       | New section § What `Work` means: one line of state for each name, running when any name is, removal when the last name ships.                       |
| F7: Naming a cohort does not define membership credit or the event that completes an entry           | major    | major    | fix (new design)       | A cohort name shows its open members and counts as shipped when the cohort closes (§ What `Work` means).                                            |
| F8: The promised replacement flag cannot be derived for every split or abandonment                   | major    | major    | fix (new design)       | A split adds or replaces names in its own batch; one flag covers a name that matches nothing (§ Keeping it true).                                   |
| F9: A successful landing removal can be undone silently by the next save or sync                     | major    | minor    | fix (local correction) | Flag text corrected: a merge can bring back an entry another copy edited (§ Keeping it true).                                                       |
| F10: Fractional ranks can silently lose a requested placement even when different entries moved      | major    | major    | fix (new design)       | Ranks keep every move; a merge that finds moves on both sides marks the order unconfirmed (§ Unknowns and Assumptions, § Keeping it true).          |
| F11: The inherited removal search cannot supply the promised text and reason for both editing routes | major    | major    | fix (local correction) | Removal search and reader claims corrected; a hand deletion has no kind or reason; cut-table row added (§ How an entry leaves).                     |
| F12: The first direction write has no mixed-build recovery decision                                  | major    | major    | fix (new design)       | New section § Where the documents are stored, placed so an older build neither stops nor warns.                                                     |
| F13: Merge and archive give different delivery dates and retry behavior                              | major    | major    | fix (local correction) | "Lands" is the unit becoming `Shipped` at the archive step; a refused removal never stops the archive (§ What `Work` means, § How an entry leaves). |
| F14: The project view has no authoritative task in its stated read budget                            | major    | major    | fix (local correction) | The task in hand is kept, with one task-list read for each building unit counted (§ What ARC shows, Cost).                                          |
| F15: One unit can have several places and competing reasons at session start                         | major    | major    | fix (new design)       | Session start shows the first entry naming the unit and counts the others; the personal document gets its own line.                                 |
| F16: Dropping a nonempty outcome leaves the fate of its work undecided                               | major    | major    | fix (new design)       | Removing an outcome by command moves its work to the last list; a hand edit stands as written (§ How an entry leaves).                              |
| F17: The review and session selection policies lack ADR dispositions                                 | major    | minor    | fix (local correction) | Both decisions added to § Decisions and their ADRs.                                                                                                 |
| F18: The history reader has no rule for attributing a change across branches                         | major    | major    | fix (local correction) | The reader prints each version's date, recorded author and change, and guesses no mover (§ How an entry leaves).                                    |
| F19: The draft gives no behavior for an unreadable or conflicted order                               | major    | major    | fix (local correction) | A conflicted entry and an unreadable document each have stated behavior, and neither stops anything (§ What ARC shows).                             |
| F20: The contributor account conflates the active reader, projection and permission to manage a plan | major    | minor    | fix (local correction) | The wrong detail about projection is cut; guidance, not permission, keeps a contributor's session off the document (§ Who may change it).           |
| F21: The fixed thirty-day review interval has no override rationale                                  | minor    | minor    | fix (local correction) | The 30 days stays fixed, with the reason given (§ Keeping it true).                                                                                 |
| F22: The boundary says D5 records exclusions even though D5 defers them                              | minor    | minor    | fix (local correction) | Exclusions are stated as `work-item-relations`'s open question (§ Boundary, § Decisions and their ADRs).                                            |
| F23: The personal publication claim omits the code that selects what is pushed                       | minor    | minor    | fix (local correction) | `publishableRef` named as what publishes the personal document (§ The personal document).                                                           |
| F24: Five phases support only one of the four size comparisons                                       | minor    | minor    | fix (local correction) | The size claim is cut back to the phase mark (§ Boundary fit).                                                                                      |

**Decided with the set.** The fix check runs once the fixes are grounded, and pass 2 follows when it converges. No
return to shaping. The charter's third success signal now names the project document, since a personal document is
cleared only by its owner's acts (F5). Every finding's origin is the original draft.

**Kept files,** under the unit's `adversarial-review/` scratch folder, each named by the sha256 of its content: the
pass's prompt as sent, `17b3b67840b5178d51d449d97133211a0291fc42bd61f9d828dff7511299d0f8.md`, and its report,
`1220cbde8c0b8cafa2ae780d6fa4f7974f9d862c771131fd931b8765decccc89.md`; the fix check's prompt as sent,
`a27f3f07cbf6888d1c826421ad9cad26117df6ebf6d8d87f23961b0407d61bbc.md`, and its report,
`9a6ca9b797eaa1d150a87eb7d79d819b8375ccd71ee4668ca4a7b04f30bf4dc2.md`.

**Grounding corrections after the fixes landed.** An older build is said to report an unknown path in a listed ref as a
malformed record, where the fix first said on every command. The personal document is shown to its owner at session
start and in housekeeping. The store fix is named as the Errand `stale-save-base-search`, which was opened from the
capture (project inbox entry `e2ed1249`) the same evening.

**Fix check, round 1 since pass 1.** The runner was independent, headless on a disposable clone, and given both versions
of the draft, the pass's report as returned, and an account of each approved action without the author's reasons.
Versions: before, sha256 `a215626d0c39ef29c689f7e3e0ae4296ed6821c382dc62e3eff6faa4dc67a8bd`; after,
`43e7f6eb677702b19826e4bc395a8d816550d261d1f4b4a926166332941c6df6`. It reported 16 findings, 4 critical, 10 major and 2
minor, verified at source as 11 major and 5 minor. Fifteen were approved as fixes and one as a deferral.

| Finding                                                                                     | Reported | Verified | Action                  | Account                                                                                                                                                                                                                             |
| ------------------------------------------------------------------------------------------- | -------- | -------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| R1-F1: The stale-save prerequisite leaves a full-history path on save and refresh           | critical | major    | defer                   | Sent to the Errand `stale-save-base-search`: its bound must also cover a base that is very old or gone, and keep the edit. The draft's text stands.                                                                                 |
| R1-F2: A cohort name sends project status through archive lookup                            | critical | major    | fix (new design)        | Closed by cutting cohort names (R1-F12): the block reads no cohort record.                                                                                                                                                          |
| R1-F3: Older builds can line-merge and publish personal direction                           | critical | major    | fix (local correction)  | The limit is stated: an older build that syncs two changed copies merges the personal document by lines. "Leaves both documents intact" is narrowed to the project document.                                                        |
| R1-F4: The history reader can assign branch differences to the wrong actor                  | major    | minor    | fix (local correction)  | Each version is compared with the version it was made from; how a merge is compared goes under For the spec.                                                                                                                        |
| R1-F5: Concurrent rank repair can move an anchor neither person moved                       | major    | minor    | fix (new design)        | A merge that finds both sides changed the order, of entries or of outcomes, marks it unconfirmed. The promise that every move keeps its place is cut.                                                                               |
| R1-F6: Archive removal provenance can publish personal entry details on shared refs         | major    | major    | fix (new design)        | Each change ARC makes is a write of its own, to that document's ref alone, after the act, so nothing about a personal entry reaches a shared ref.                                                                                   |
| R1-F7: An extraction by someone else can silently retire unfinished work in a personal plan | major    | major    | fix (new design)        | A unit that was split leaves doubt, so an entry naming it is not removed as delivered. What housekeeping does with it is settled in shaping. This changes pass 1's F5 answer that housekeeping removes such entries without asking. |
| R1-F8: Split substitution omits work transferred to existing design units                   | major    | major    | fix (new design)        | An entry whose unit was split is never removed while any of that work is open. Whether ARC adds every unit the work went to, or flags the entry, is settled in shaping.                                                             |
| R1-F9: Refused cleanup has no defined boundary between archive and retry                    | major    | major    | fix (new design)        | The removal is a write of its own after the archive. Refused or failed, the archive stands, nothing retries, and the entry is flagged as all shipped.                                                                               |
| R1-F10: A readable direction record can carry a conflict with no entry ID                   | major    | major    | fix (new design)        | While the document holds an unsettled conflict of any kind, ARC shows the order as it reads, says so, and no landing removes anything.                                                                                              |
| R1-F11: An ambiguous current name has no safe result for delivery                           | major    | minor    | fix (new design)        | A name that fits more than one unit is flagged like one that fits none, and nothing is removed on it.                                                                                                                               |
| R1-F12: Cohort coverage is undefined for session-start selection                            | major    | major    | fix (new design), a cut | `Work` names design units only: row 21 of the cut table. Whether an entry may name a cohort goes to `next-work-recommender` (its inbound entry `fca2f91f`).                                                                         |
| R1-F13: Restoring a deleted heading can lose the outcome's authored fields                  | major    | major    | fix (new design)        | When one copy removed an outcome and another added work under it, the work is kept and the order marked unconfirmed. The restored-heading sentence is cut. Entries above the first heading serve no outcome.                        |
| R1-F14: The automatic done reason can exceed the inherited removal limit                    | minor    | minor    | fix (local correction)  | The draft stops saying the removal's reason joins the names; what the reason holds goes under For the spec.                                                                                                                         |
| R1-F15: The confirmation command and the ADR describe different confirmation boundaries     | minor    | minor    | fix (local correction)  | The ADR line reads: confirmed by a person, asked at housekeeping or by its command, never at session start. The 30 days stays fixed.                                                                                                |
| R1-F16: Competing archives add a full direction-history walk to sync                        | critical | major    | fix (local correction)  | The cost is stated with its bound, project inbox entry `cbbf243b`. It is not a prerequisite: the added walk on `sync` is accepted until that fix lands.                                                                             |

**Decided with the round's set.** The loop ends here as re-entered, and the stage returns to shaping on one question:
when ARC changes a direction document by itself, and what it does when it cannot be sure. Nine of the round's findings
and seven of pass 1's (F5, F6, F8, F10, F13, F16, F19) each patched one case of that unstated rule. Shaping starts from
this: ARC changes a document only when the records leave no doubt, in a write of its own after the act, and otherwise
leaves the entry and flags it. What a split does to an entry is the open part. The purpose, the success signals, the
documents' shape, what ARC shows, the labels, who may change the order, where the documents are stored and the cut table
stay settled.

None of the round's fixes landed as a patch. The answers in the table direct the rewrite that follows shaping, which
states decisions and moves how the code carries them out under `## For the spec`: about half of the round's findings
were against passages that described mechanism. No second fix-check round ran, and pass 2 was not run. The pass is
recorded, with this round, as pass 1 of 2 with the stop reason re-entered. Both looks' 40 findings stay here until a
fresh loop's first pass has taken them as context.

**Settled in shaping, after the loop ended.** ARC changes a direction document by itself in three cases and no others:
it removes an entry when every unit it names has shipped, rewrites a name at a rename, and at a split adds every unit
the work went to, new or existing. A landing never waits on the document: a removal that cannot be made leaves the
landing standing and a flag. A rename or a split updates the document as part of the act and is refused with a remedy
when it cannot, which replaces the round's answer to R1-F6 and R1-F9 that every change is a separate write afterwards:
an update missed at an extraction could not be found later, since an extraction leaves no lineage record
(`prepareDecomposeLineage` runs only for a retirement). A personal document changes only by its owner's own acts, and
nothing about one of its entries is written anywhere shared. In doubt ARC changes nothing and flags it.

Two limits were accepted in place of more machinery. Someone else's extraction is not seen in a personal document, so
that entry leaves when the origin ships; this replaces the flag proposed for R1-F7, which could not be grounded, and a
reader of split history for housekeeping was set aside. An outcome that a merge brings back returns as its heading
alone, with the order marked unconfirmed (R1-F13). Also set aside: ARC changing nothing by itself, which gives up the
third success signal, and a flag at a split in place of the added names, which leaves the extraction case open.

R1-F1 after its deferral: the Errand `stale-save-base-search` bounds a stale save to how far the copy is behind, and is
accepted as the prerequisite as it stands. What it leaves is a stated limit in the draft: Git still lists every version,
and a base the store cannot find costs one full read with the edit kept. A cut-off was set aside, because it would stop
saves that merge today when their copy is further behind than the limit.

The re-entry read left the unit as it was: Heavy, and one unit. One correction to the record of pass 1: its note on
R1-F9 names `prepareCurrentWrites`, and the function that refuses a whole batch on a version conflict is
`prepareCapturedWrites`.
