# Notes: Goal-Aware Direction

## Planning review, in progress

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

**Kept files,** under the unit's `adversarial-review/` scratch folder: the pass's prompt,
`f83a06bb4a328c2ff342020d5b34c695e177325726001f576d497feb09fa9964.md`, and its report,
`1220cbde8c0b8cafa2ae780d6fa4f7974f9d862c771131fd931b8765decccc89.md`.

**Grounding corrections after the fixes landed.** An older build is said to report an unknown path in a listed ref as a
malformed record, where the fix first said on every command. The personal document is shown to its owner at session
start and in housekeeping. The store fix is named as the Errand `stale-save-base-search`, which was opened from the
capture (project inbox entry `e2ed1249`) the same evening.

**Fix check, round 1 since pass 1.** Runner: headless, on a disposable clone, given both versions of the draft, the
pass's report as returned, and an account of each approved action without the author's reasons. Versions: before, sha256
`a215626d0c39ef29c689f7e3e0ae4296ed6821c382dc62e3eff6faa4dc67a8bd`; after,
`43e7f6eb677702b19826e4bc395a8d816550d261d1f4b4a926166332941c6df6`. Prompt kept as
`a6d664fdedfaad63ae6bfe09362c30a9bf93bd4b555f8e82ba7a090dd59275d5.md`. The notes were not supplied to the reviewer.
Result: pending.
