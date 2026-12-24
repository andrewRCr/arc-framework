# Notes: Shared-Inbox Model

## Planning review history

### Draft, pass 1 of 2 (2026-12-22)

- **Reviewed:** `draft-shared-inbox-model.md` at
  `6cbda533723a6777f465d7f52da1d9bfd26128728f9dd4d42ebda49487c6ced8`, by an independent reviewer in a disposable clone.
- **Rubric:** draft readiness, proportionality, design audit and source grounding.
- **Result:** 25 findings, verified as 2 critical, 17 major and 6 minor. 24 fixed, 1 rejected (F21, wording that changes
  nothing built).
- **Folded version:** `4f9428553ced620680d108c8dd77656ca2bfa6494e067adbe3302649cc002dff`. All findings originate in the
  original draft.

| Finding      | Grade    | Action and tag                                                                                    |
| ------------ | -------- | ------------------------------------------------------------------------------------------------- |
| F12          | critical | Fix, local: anything not listed as going ahead stops, in one ask                                  |
| F17          | critical | Fix, local: two homes across machines is a stated limit; `errand-queue-lists` widens its warning  |
| F2           | major    | Fix, new design: housekeeping deletes receipts older than 30 days; the lookup by entry is dropped |
| F3           | major    | Fix, new design: a `Captured by` field                                                            |
| F4, F23      | major    | Fix, local: stated limits for partial protection and older builds                                 |
| F5, F6, F22  | major    | Fix, local: each write observes every record its decision was read from                           |
| F7           | major    | Fix, local: review skips held entries; a returned entry shows why it was removed                  |
| F8, F13      | major    | Fix, local: how a wait is read; a `Decide` entry is never ready                                   |
| F9, F10      | major    | Fix, local: starting points for the review dates; overdue entries go first                        |
| F11          | major    | Fix, local: look up only the names that waits hold                                                |
| F14, F16     | major    | Fix, local: other `pm.mode` values; entries already on hold                                       |
| F15          | major    | Fix, local: what a removal lookup returns and searches                                            |
| F18          | major    | Fix, local: ADR-053 replaces the clause in ADR-042                                                |
| F1, F19, F20 | minor    | Fix, local                                                                                        |
| F24, F25     | minor    | Fix, local                                                                                        |
| F21          | minor    | Reject                                                                                            |

- **Corrections while folding:** the lookup by name also has to skip finished work, since today's reads the archive; an
  entry's ID is followed for the 30 days its move record lasts.
- **Entries added to other units:** `3427626d` (`nudge-offer-evaluation`) and `74520261` (`cutover-in-repo-removal`).
- **Next look approved:** a fix check of these changes, then pass 2.

#### Fix check, round 1 (2026-12-22)

- **Reviewed:** `6cbda533723a6777f465d7f52da1d9bfd26128728f9dd4d42ebda49487c6ced8` to
  `4f9428553ced620680d108c8dd77656ca2bfa6494e067adbe3302649cc002dff`. Runner independent.
- **Report:** `e20b0b9b4c06132e4bc78e7ff524dda16c6c9bdcb607863f7cd920043520f14f`; prompt
  `91196792e5a247b25c882ab14a03f8ce7c1a4df40d805471b9c5d0ed81feda31`.
- **Result:** 12 findings, verified as 7 major and 5 minor. All 12 fixed.

| Finding | Grade | Origin       | Action and tag                                                                                     |
| ------- | ----- | ------------ | -------------------------------------------------------------------------------------------------- |
| Q1      | major | F2's fix     | Fix, new design: each move deletes the older receipts, so the bound does not need housekeeping     |
| Q2      | minor | F2's fix     | Fix, local: a receipt stays while its entry is still in the inbox it left                          |
| Q3      | minor | F7's fix     | Fix, local: a return can recur; every recorded removal is compared, however old                    |
| Q4      | major | F6's fix     | Fix, local: the listing shows each clashing entry's two positions; a conflict is a queue repair    |
| Q5      | major | F8's fix     | Fix, local: a wait no longer follows an entry; one that has left is looked into at review          |
| Q6      | major | F17's fix    | Fix, local: `errand-queue-lists`' scope covers any two homes; two unstarted units are an exception |
| Q7      | major | F4's fix     | Fix, local: whichever side finds the other undoes its own write                                    |
| Q8      | minor | F12's fix    | Fix, local: triage reads the scope window again as it writes                                       |
| Q9      | major | F13's fix    | Fix, local: the next offer passes over a `Decide` entry; a person can still name one               |
| Q10     | major | F3, F9 fixes | Fix, local: the personal inbox admits the new fields                                               |
| Q11     | minor | PM wording   | Fix, local: the session-start offer is the main trigger, not the only one                          |
| Q12     | minor | F17's fix    | Fix, local: the guarantee covers one clone and its worktrees                                       |

- **Corrections while folding:** only an entry's latest receipt is kept; each group checks its own inbox; the first
  deletion's size is not stated; settling a queue conflict is a new stop, not one the drain has today.
- **Next look approved:** a second fix check of these repairs, then pass 2.

#### Fix check, round 2 (2026-12-22)

- **Reviewed:** `4f9428553ced620680d108c8dd77656ca2bfa6494e067adbe3302649cc002dff` to
  `712ae6d67db69e17d429d1593ee12505c68762f1d054993459c8fbfc6e20c266`. Runner independent.
- **Report:** `0a8bdd43cd9d682160453ec912ecf028c6cf5006bb5a367328ca2ac8613aaf83`; prompt
  `963844eed1f2c2ad66ddc31def37c98317e2c60e538cd32d2f5d6f084d342339`.
- **Result:** 11 findings, verified as 4 major and 7 minor. All 11 fixed, by cutting the passages back to their rules.

| Finding | Grade | Origin    | Action and tag                                                                                |
| ------- | ----- | --------- | --------------------------------------------------------------------------------------------- |
| R1      | major | Q7's fix  | Fix, local: the put-back is dropped; whichever side notices a crossing says so                |
| R2      | minor | Q2's fix  | Fix, local: a receipt stays while anything open depends on it                                 |
| R3      | major | Q5's fix  | Fix, local: each name on a wait is open, over or unknown; ready only when all are over        |
| R4      | minor | Q6's fix  | Fix, local: until the warning exists, a second home is found only by coming across it         |
| R5      | minor | Q4's fix  | Fix, local: the listing shows both versions of each clashing entry                            |
| R6      | minor | Q8's fix  | Fix, local: a unit leaving its window in the same moment is a stated limit                    |
| R7      | major | Q3's fix  | Fix, local: no standing notice; the reason shows when the entry comes up for triage or review |
| R8      | major | Q4's fix  | Fix, new design: a set refuses while a conflict is open, unless its request names it          |
| R9      | minor | Q9's fix  | Fix, local: a start from the queue's offer counts from the version it was offered             |
| R10     | minor | Q11's fix | Fix, local: the offer appears in the primary checkout, when captures wait                     |
| R11     | minor | F2, Q1    | Fix, local: the 30-day loss can come from a late sync on either side                          |

- **Trend:** sustained non-convergence, 9 → 5 → 4 causes. Four causes (how far the checks reach, how writes are checked,
  how waits are read, the entry fields) drew major findings in all three looks, mostly on text an earlier fix had added.
- **Stop reason:** re-entered. The loop ends here, and the passages return to shaping instead of a third fix check.
- **Next look approved:** one full pass of a fresh loop, in place of pass 2.

### Draft, loop 2, pass 1 of 2 (2026-12-22)

- **Reviewed:** `790de2c480d3a3fba4249c6cc420ca53219187eff864698402f0876733a944bc`. Runner independent.
- **Report:** `40552a3cf6e7213cebdbea5f2a2f9047b393d6ea320f2bdafd5b728aeee0a70b`; prompt
  `b7fbbcf76a8023f172bad0576238d715d1f114ea79c6fd2666c014d13fa3e3d0`.
- **Result:** 18 findings, verified as 8 major and 10 minor. 15 fixed, 3 rejected.

| Finding | Grade | Action and tag                                                                                            |
| ------- | ----- | --------------------------------------------------------------------------------------------------------- |
| F2      | major | Fix, new design: triage and review write through commands, never by saving the file                       |
| F5      | major | Fix, new design: the agent settles a clear choice between Errand and design unit; ADR-037 gets a pointer  |
| F18     | major | Fix, new design: a start under partial protection marks its entry; replaces the write-then-check protocol |
| F3      | major | Fix, local: only an Errand's owner takes an entry back out                                                |
| F4      | major | Fix, local: a receipt goes at 30 days once its entry is closed; all of an open entry's receipts stay      |
| F6      | major | Fix, local: a backticked name means waiting for its end; an earlier stage is plain text                   |
| F9      | major | Fix, local: the offer's holder check skips finished work too                                              |
| F14     | major | Fix, local, in `errand-queue-lists`: an abandon does not return an entry another open Errand holds        |
| F1      | minor | Fix, local: after a fold, a refused removal has triage ask which home stays                               |
| F10     | minor | Fix, local: an entry with no date is due at once                                                          |
| F11     | minor | Fix, local: the 30-day loss runs in both directions; the rule goes in the new ADR                         |
| F12     | minor | Fix, local: an older build's carry drops the new fields                                                   |
| F15     | minor | Fix, local: a name that fits more than one thing is unknown                                               |
| F16     | minor | Fix, local: entries stay usable after a change of `pm.mode`                                               |
| F17     | minor | Fix, local: four descriptions of today's behavior                                                         |
| F7, F8  | minor | Reject, left to the build: a start racing a queue change; a start whose queue place is in conflict        |
| F13     | minor | Reject: entries on another unit's list are how work is handed over                                        |

- **F18 changed before folding:** first proposed as a stated limit. Partial protection is ARC's shipped default and the
  project inbox is now the shared pool, so the limit would have been a team's normal experience.
- **Next look approved:** a fix check of these changes. If it finds only small corrections, the specification follows
  without a second full pass, after an advisory design review outside this record.

### Draft, loop 2, fix check 1 since pass 1 (2026-12-22)

- **Reviewed:** `c9527d898bd085be85353ab18ba19cbb0783f5fa00f6d9a5d16cc5313e742bed`, with `errand-queue-lists`' draft at
  `49d8c7abc99bc5ff10c77c6c77a20398d333402fb1d9371f6ebf85d3a26a6ea5`. Runner independent.
- **Report:** `72dd431407f1026e76ba6197976f9ebca51b85d90818ff02d4aabb8ca975318d`; prompt
  `7979d43c492df8d94e93da431fafbf0013e71f4a73e5711cb0e294951219dbbf`.
- **Result:** 10 findings, verified as 2 major and 8 minor. 7 fixed, 3 rejected. Material causes 5, then 2.

| Finding | Grade | Action and tag                                                                                   |
| ------- | ----- | ------------------------------------------------------------------------------------------------ |
| R2      | major | Fix, new design: a mark lapses after seven days; a close that keeps an edited entry clears it    |
| R6      | major | Fix, local: eight hex digits always mean an entry                                                |
| R1      | minor | Fix, new design: a fold moves the entry to the unit's list first; replaces pass 1's action on F1 |
| R3      | minor | Fix, local: two closes before a sync leave no sign; added to the stated limit                    |
| R4      | minor | Fix, local: nothing the offer checks reads finished work                                         |
| R9      | minor | Fix, local: a start whose queue changed reads the offer again; settles pass 1's F7               |
| R10     | minor | Fix, local: which receipts a reader reads                                                        |
| R5      | minor | Won't fix: hundreds of abandoned Errands on one entry keep all its receipts                      |
| R7      | minor | Won't fix: an abandon after a change of `pm.mode` returns the entry where it came from           |
| R8      | minor | Reject, left to the build: an Errand already open when a checkout updates has no mark            |

- **Trend:** discovering. Waits, base-branch starts and receipts each drew findings in at least three looks running, so
  each now has one general rule or an accepted limit.
- **Next look approved:** one fix check, after the advisory design review, covering these changes and any it leads to.

### Advisory design review (2026-12-22, outside the review record)

An independent reader judged the design as a whole and advised building it with changes. Its report is kept with the
other looks as `advisory-design-review-report.md`. What was taken, and why:

- **Moved to `errand-queue-lists`:** the mark a start leaves under partial protection, joined there by a start that
  publishes. A mark alone would reach a teammate only at the next sync, because a start does not sync
  today.
- **Default mode:** the project inbox serves every mode except an outside tracker. Hold was the only "not now"
  elsewhere.
- **Upkeep:** one review date instead of two and no periodic recheck; an entry nobody chose in 90 days is proposed for
  declining; past half the size cap the oldest come up early; review dates count from capture, not from one shared day.
- **Unstarted units:** an entry moves without a stop when nothing is lost by waiting; housekeeping reports the pile.
- **Build order:** safe writes first, inside one unit.
- **Declined:** three separate landings, since the boundary was settled and the first two share the same verbs; a
  count of how many people queued an entry, since a queue claims nothing; dropping the notice of someone else's
  decline, which matters more now that declining is the default; moving receipt cleanup out, since this design adds
  the receipts.

### Draft, loop 2, fix check 2 since pass 1 (2026-12-22)

- **Reviewed:** `5dfcec8dc703f34115084f99b37680e29953709f0695a617d21af31fed22f596`, with `errand-queue-lists`' draft at
  `e9b6c4ee0ef11dacddf038a30e602b3f5aef6f29478be0422c49b811e581c689`. Runner independent.
- **Report:** `bbfdeae95b0116bd62fe6857a3c7ffd94902b7d15fbb0667eabe6078e6422e14`; prompt
  `d1aed1e3e6c543467d0cd511b45322d8d653a5498afe222fcd7d95fcdd939040`.
- **Result:** 10 findings, verified as 3 major and 7 minor. 9 fixed, 1 rejected. Material causes 5, 2, then 2.

| Finding | Grade | Action and tag                                                                                                |
| ------- | ----- | ------------------------------------------------------------------------------------------------------------- |
| R9      | major | Fix, new design: queuing a project entry sets `Reviewed`, so a review elsewhere does not propose declining it |
| R4      | major | Fix, local, in `errand-queue-lists`: a close or abandon clears only its own Errand's mark                     |
| R8      | major | Fix, local: an early review takes the entries closest to their review date                                    |
| R1      | minor | Fix, local: a test case and the build order point at the partial-protection limit                             |
| R2      | minor | Fix, local: triage removes a new unit whose entry it could not move                                           |
| R5, R6  | minor | Fix, local, in `errand-queue-lists`: what stays open between two online starts; personal entries              |
| R7      | minor | Fix, local: an abandoned Errand still returns its entry after a change of `pm.mode`                           |
| R10     | minor | Fix, local: a start under full protection fetches today, after it has picked its entry                        |
| R3      | minor | Won't fix: a queue change in the instant a partial Errand opens starts one Errand in the old order            |

- **Trend:** discovering. What was left came mostly from text added the same day.
- **Stop reason:** the draft is accepted with these fixes and without a further look. Each is a sentence or less, and
  the specification gets its own independent review.

### Spec, pass 1 of 2 (2026-12-22)

- **Reviewed:** `spec-shared-inbox-model.md` at
  `f09b5f96124d48474096b1181ada19bf09906f32f65925a19bfe1b162e11af49`, by an independent reviewer in a disposable clone.
- **Rubric:** proportionality, design audit and spec review.
- **Report:** `912da1d2a37046ef55d856d2af1b73ba7303dc8f6d39b747a7ceb049ef994b9a`; prompt
  `9e19f536a69c73eb0b05c9acf818d16a64eb26d6c2633b010abb04b12238c0ef`.
- **Result:** 32 findings, verified as 1 critical, 17 major and 14 minor. 28 fixed, 4 rejected. All originate in the
  original spec.
- **Folded version:** `0aeb3bee91b859cf1d08a0a53bf719780672fa54e186a8595a92d43db4f39c9b`.

| Finding          | Grade    | Action and tag                                                                                             |
| ---------------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| F13              | critical | Fix, local: anything not listed as going ahead stops for the person                                        |
| F1, F6, F19, F23 | mixed    | Fix: one rule for every write replaces the case-by-case text (F23 new design; F19 minor)                   |
| F2, F5, F31      | major    | Fix, local: a start works out the offer again; a partial start's checks are final; a failed one is undated |
| F4               | major    | Fix, new design: triage and review search two lists over 180 days for past removals                        |
| F7               | major    | Fix, local: a late edit may be carried into the Errand that holds the entry                                |
| F9               | major    | Fix, local: activation removes the entries a plan took in, in every mode                                   |
| F10, F25         | major    | Fix: the one-time edit covers every entry and writes its opening sentence (F25 new design)                 |
| F11              | major    | Fix, new design: the review read returns every due entry; each is asked about once in a run                |
| F21, F22         | major    | Fix, local: the view sets apart entries that cannot start; a wait keeps its backticks                      |
| F27              | major    | Fix, local: `run-errand.md` checks the entry against the code before the Errand opens                      |
| F29              | major    | Fix, local: the picker lists every personal Errand entry                                                   |
| F32              | major    | Fix, local: each refusal's remedy is tested through to success                                             |
| F3, F8, F14, F15 | minor    | Fix, local                                                                                                 |
| F17, F24, F26    | minor    | Fix, local                                                                                                 |
| F28, F30         | minor    | Fix, local                                                                                                 |
| F12              | minor    | Won't fix: hundreds of abandoned Errands on one entry keep all its receipts                                |
| F16              | minor    | Won't fix: a wait naming another person's untriaged entry reads as unknown                                 |
| F18              | minor    | Won't fix: a damaged marker is reported and does not stop a write                                          |
| F20              | minor    | Won't fix: two entries with the same random ID in both inboxes                                             |

- **Corrections while folding:** three commitments the draft held and the spec had lost (the outside tracker in the
  three-person example, that roadmap conventions stay with `arc-in-git`, where each rule of guidance goes); criterion 10
  covers the inbox flag, and the routing method's `hold` outcome keeps its name; a partial abandon dates the entry as it
  finds it, and a changed one is kept by a close; in a queue repair every member carries its version; adding an entry
  checks nothing new; the notice of others' declines covers the project inbox and open units' lists.
- **Trend:** how writes are checked drew serious findings in four of the draft's six looks and again here, so that part
  was rewritten as one rule instead of repaired case by case.
- **Next look approved:** pass 2, the last, without a separate fix check. ARC's method recommends a fix check after a
  material finding even when a pass follows; the full pass was chosen in its place because the fixes touch most
  sections.

### Spec, pass 2 of 2 (2026-12-22)

- **Reviewed:** `spec-shared-inbox-model.md` at
  `0aeb3bee91b859cf1d08a0a53bf719780672fa54e186a8595a92d43db4f39c9b`, by an independent reviewer in a disposable clone.
  A second reader on another model reviewed the same version, and its findings joined the set.
- **Rubric:** proportionality, design audit and spec review.
- **Reports:** `0b3ed242b9bc1e6e3b8c9bd4a695f0a00a12482b707a9c5b7a27272760f41f70` (counts), prompt
  `26607658197adc8ad0ded2cf42833bdcc1f9d12452582fcc85252608e30e608d`; second reader
  `4d4fc312495210c9b793fe34dfd7d30554e8fc4c231f8c54d8e870eb8f90490d`, prompt
  `70c46d16b5eae0a68e7c16c51e93e46668f3b54b2cd523bd67a3f81e4c5f37c7`.
- **Result:** 28 findings after merging four that both readers made, verified as 8 major and 20 minor. 26 fixed, 2
  rejected. F1 to F11 are the first reader's and F12 to F28 the second's.
- **Folded version:** `5f7f020ae40d9625a9fca2f6c5f555dc0b09402f3c670a2b8334da686ec13c6e`.

| Finding                 | Grade | Action and tag                                                                                          |
| ----------------------- | ----- | ------------------------------------------------------------------------------------------------------- |
| F1, F17                 | major | Fix, new design: only a person's answer dates an entry; queuing, short-listing and abandoning edit none |
| F2                      | major | Fix, local: every shipped text that ties the project inbox to a mode, or bars adding to it              |
| F12                     | major | Fix, local: the store compares observations before it prepares a write                                  |
| F19                     | major | Fix, local: planning moves an inbox entry to the unit's list before it takes in the text                |
| F20                     | major | Fix, local: who may edit or split an entry on each list                                                 |
| F23                     | major | Fix, local: adding an entry writes no receipt                                                           |
| F25                     | major | Fix, local: the work-count criterion bars added growth, not growth already there                        |
| F3, F4, F5, F15, F16    | minor | Fix, local: what a close reads, and what the offer, a wait and a failed start do                        |
| F6, F7, F8, F9, F10     | minor | Fix, local: the one-time edit, a mistyped date, register rows, a moved entry's age                      |
| F11, F14, F18, F21, F22 | minor | Fix, local                                                                                              |
| F24, F26, F27           | minor | Fix, local                                                                                              |
| F13                     | minor | Won't fix: a start can miss a change to an entry ahead of it, in the same half-second                   |
| F28                     | minor | Leave to the build: two claims about today's code name no symbol                                        |

- **Origin:** F3, F15 and F17 come from pass 1's fixes, and F14, F21, F26 and F27 from its rewritten write rule. The
  rest were in the original spec.
- **Corrections while folding:** goal 6 matches the changed criterion 8; the opening says a stored format changes; a
  link also checks the Errand's record; the change closes this unit's open register row; keeping an entry at a review
  writes its missing opening sentence; five cases joined D1.10; two rejected alternatives restate their reasons and
  one joins.
- **Trend:** Errands on the base branch drew findings in five looks running, so that part was cut back to one dating
  rule instead of repaired again. The rewritten write checks drew only minor findings.
- **Record:** `spec-finalization` 3 repeats 2 with the folded version corrected. A record cannot be changed once
  written.
- **Next looks approved:** a check of these fixes, then pass 3, over the limit, once the check's own fixes settle.

#### Fix check, round 1 since pass 2 (2026-12-22)

- **Reviewed:** `5f7f020ae40d9625a9fca2f6c5f555dc0b09402f3c670a2b8334da686ec13c6e` against pass 2's version.
- **Report:** `29ba49a1da61d67fa5a0e62aed3e228b87823e6d2c19f726f6a111e13faf0d88`; prompt
  `0d17c5e96920a96a631653d8299cef57e288b0b39c4917b1504d3e681ac76581`.
- **Runner:** `separation-failure`, accepted. The brief's list of actions gave the reasons for declining F13 and F28. No
  finding concerns either.
- **Result:** 8 findings, verified as 2 major and 6 minor. 7 fixed, 1 rejected. R1, R2, R3, R4, R6 and R7 come from pass
  2's fixes; R5 and R8 from text those fixes changed.
- **Folded version:** `9d3f20b32270460c0c50bc918e496cf593e1ac27897f29698ef84acde3e3e327`.

| Finding | Grade | Action and tag                                                                                     |
| ------- | ----- | -------------------------------------------------------------------------------------------------- |
| R5      | major | Fix, local: a count test of its own runs the new lookups at both project sizes                     |
| R6      | major | Fix, local: activation removes an absorbed entry only when the plan covers all it says now         |
| R1      | minor | Fix, local: triage no longer removes a new unit that took no entries; the report names it          |
| R2      | minor | Fix, local: nothing else changes the list while the one-time edit is saved                         |
| R3      | minor | Fix, local: when a failed start cannot return its entry, the Errand keeps it and prints the remedy |
| R4      | minor | Won't fix: adding one entry ID again and again                                                     |
| R7      | minor | Fix, local: states what is lost if two random IDs match                                            |
| R8      | minor | Fix, local: the one-time edit gives no counts                                                      |

- **Next look:** pass 3, over the limit, without a second round. ARC's method recommends a round after a material fix.
  It was set aside because each fix adds a sentence or two to a step without changing the step.

### Spec, pass 3, over the limit of 2 (2026-12-22)

- **Reviewed:** `spec-shared-inbox-model.md` at
  `9d3f20b32270460c0c50bc918e496cf593e1ac27897f29698ef84acde3e3e327`, by an independent reviewer in a disposable clone.
  A second reader on another model reviewed the same version, and its findings joined the set.
- **Rubric:** proportionality, design audit and spec review.
- **Reports:** `0c544a60a4d90621caa01f7692a8f065b5e9557d09405c396f1b1a317b48aeae` (counts), prompt
  `6a254c4601621ec593042abafcafc0266983f2d728a4acbf26ff414a94e7c32b`; second reader
  `12e4f37cf8d580a5382c95eb565b8261741e43b91a828f03af52500608ab749a`, prompt
  `005815623e71f98c64206b19b3014d16612500cd089fb4f74f659efa7d64957c`.
- **Runners:** the list of earlier actions that both readers were given carried a few of the author's reasons, such as
  why a refused try costs little. The second reader labelled its run `separation-failure` for that, and the counting
  reader labelled its run `independent`. No finding in either report rests on those reasons.
- **Result:** 15 findings after merging one that both readers made, verified as 4 major and 11 minor. All 15 fixed. F1
  to F9 are the first reader's and F10 to F15 the second's.
- **Folded version:** `44f9b217dbd686e7a0f121caa647f7ae07fbbea850184efed7d7ddeadf7f4651`.

| Finding      | Grade | Action and tag                                                                                         |
| ------------ | ----- | ------------------------------------------------------------------------------------------------------ |
| F1           | major | Fix, local: a failed start whose entry cannot return is opened again by name, not abandoned            |
| F2           | major | Fix, local: a queued entry that is not ready is reviewed like any other                                |
| F6           | major | Fix, local: a late edit that a move carries keeps today's rule on who may replace a copy               |
| F7           | major | Fix, local: the template for adding an entry includes the opening sentence and the labels              |
| F3           | minor | Fix, local: a fold whose entry was sent on meanwhile is taken back out                                 |
| F4           | minor | Fix, local: an entry that brings an ID a receipt already names is refused, so adding writes no receipt |
| F5           | minor | Fix, local: a wait on an entry that was never in an inbox reads as unknown                             |
| F8           | minor | Fix, local: the picker hands on the version it showed                                                  |
| F9, F13, F15 | minor | Fix, local: names of code, the tests that change, and two rows in the decision table                   |
| F10          | minor | Fix, local: an area is renamed by command, not by saving the file                                      |
| F11          | minor | Fix, local: housekeeping lists the entries a review leaves out                                         |
| F12          | minor | Fix, local: what a start from an offer leaves unchecked is stated as a limit                           |
| F14          | minor | Fix, local: a field of the triage read with no meaning is removed                                      |

- **Origin:** F1 comes from the check of pass 2's fixes (R3). F2 and F11 come from pass 2's fixes, and F4 from the
  exception pass 2 made for a reused ID. The rest were in text no fix had touched.
- **Tried out:** the case in F1, with a throwaway copy of `errand-open-rollback-cli.test.ts`. An edit that brings the
  entry back during a failed start makes the return refuse. An abandon then refuses for want of a branch, and opening
  the Errand by its name alone succeeds.
- **Corrections while folding:** the message gives the Errand's name alone; Testing gains a case for each way a full
  start can fail; F6's exception is also named under Authority and trust; F3 and F4 each add a row to D1.10.
- **Trend:** converging: 18 critical and major findings, then 8, then 4. Failed starts had drawn findings in four looks
  and reused IDs in every look at the spec, so F1 and F4 each cut one down to a single rule.
- **Next look approved:** one check of these fixes. Reviewing then stops, once that check's own findings are settled.

#### Fix check, round 1 since pass 3 (2026-12-22, settled 2026-12-23)

- **Reviewed:** `44f9b217dbd686e7a0f121caa647f7ae07fbbea850184efed7d7ddeadf7f4651` against pass 3's version. Runner
  independent.
- **Report:** `93be0dcaa4948c0ec309d8a4a9db085a736139bdb4ff64422722aabc9fdcc074`; prompt
  `b166cff551613ee913e7a2a75e75e8a8b66ec5eed751f08aa90b0b25db54cad4`.
- **Result:** 6 findings, reported as 1 critical and 5 major, verified as 6 minor: each needs an unusual or contrived
  case, and none loses work. All 6 fixed. All come from pass 3's fixes.
- **Folded version:** `d7d1f6913e3045f29361e6b5485e0564c9113ea2a6663b6e413c63335b1436d9`.

| Finding | Grade | Action and tag                                                                                       |
| ------- | ----- | ---------------------------------------------------------------------------------------------------- |
| R1      | minor | Fix, new design: an added entry always gets a new ID, so the refusal of a reused one goes            |
| R2      | minor | Fix, local: a fold whose entry was sent on is reported, not undone; the person says which text stays |
| R3      | minor | Fix, local: a failed start's message gives both reasons                                              |
| R4      | minor | Fix, local: a review skips a queued entry only when the queue's offer would not pass over it         |
| R5      | minor | Fix, local: the limit on a start from an offer covers the offered entry's own wait                   |
| R6      | minor | Fix, local: rights follow whether a unit is in the backlog, not whether it has started               |

- **Corrections while folding:** goal 5 also points to D2.8; the command table, the decision table and Testing follow
  R1; D1.5 and Authority and trust also said "started" where the code asks about the backlog.
- **Pass 3 counts:** its runner label is accepted, although both readers were given a few of the author's reasons.
- **Trend:** converging in severity, with 18, 8, 4, then 0 critical and major findings. The causes recur: failed starts
  and reused IDs in all five looks, and four others in four of them. So R1 and R2 remove text, and R4 and R6 point to
  the code that already decides.
- **Stop reason:** Owner-accepted. ARC's default was a second round, because these fixes change the text again. It was
  set aside because they remove or narrow rules, and the task list gets its own independent review. What stays unchecked
  by a reviewer is these six fixes; the reread before finalizing covers them.

### Task list, pass 1 of 2 (2026-12-23)

- **Reviewed:** `tasks-shared-inbox-model.md` at `f51bb1482aec60e2bd8f3ffe150a9f025d6d3891309a246a1c6fd7454a8135a7` and
  `spec-shared-inbox-model.md` at `10bd088ed862f7e6a7561d9ba0cd1b14a47100a3918d3c1f38a41a01e072c2a2`, by an independent
  reviewer in a disposable clone. Runner independent.
- **Rubric:** task audit at full depth, with source grounding at artifact scope, over both files.
- **Report:** `0b6ca5414fb6308a4cda152c5ad5db8fce2f66e6fbf1b905cda8e6404c9158ba`; prompt
  `d09bd5a1a14be88b792a76c876b0e3c17c0f271a3dc195139e1e026e075999d0`.
- **Result:** 21 findings, reported as 1 critical, 18 major and 2 minor, verified as 6 major and 15 minor. 19 fixed, 2
  rejected.
- **Folded versions:** task list `159a3f52b67a3d31931fc7959f95cb5651a6b329735ccac00a70c2dde9122199`; specification
  `a5f27c7f8e0d762a2913082c0ecf037ea2830bedc9960f55be9f1d704b48acfe`.

| Finding       | Grade | Action and tag                                                                                         |
| ------------- | ----- | ------------------------------------------------------------------------------------------------------ |
| F6            | major | Fix, new design: a removal names the entry that stays (`--kept`), and refuses once it has gone         |
| F21           | major | Fix, new design: an entry's home is found by following its receipts from inbox to inbox                |
| F2            | major | Fix, local: only a race that must refuse has to fail without the check; criterion 1 says so            |
| F10           | major | Fix, local: every write that adds text reads the list back, and refuses a comment left open            |
| F13           | major | Fix, local: a refused start or link gives its code, remedy and version in its result                   |
| F20           | major | Fix, local: triage marks the moves and edits a person answered about, and no others                    |
| F3            | minor | Fix, local: a queue conflict that is not about one member, and a record too damaged to read            |
| F4            | minor | Fix, local: when each case of the routing contract tests changes                                       |
| F5            | minor | Fix, local: a fold's report says when the second place is not known                                    |
| F7            | minor | Fix, local: finding the primary checkout with a separate Git directory or a bare repository            |
| F8            | minor | Fix, local: a name that matches nothing is unknown while some open work cannot be read                 |
| F9            | minor | Fix, local: comparing a project record reads the registry's identity alone                             |
| F11, F15, F18 | minor | Fix, local: the Errand's ID across tries; two missing tests; which older list the movement report uses |
| F12           | minor | Fix, local: both follow-up entries wait for a date and are queued                                      |
| F14, F17, F19 | minor | Fix, local: picks under an outside tracker; a repeated move; one more loss from a damaged marker       |
| F1            | minor | Won't fix: a second write path that can read a long history once, when two sessions land in one write  |
| F16           | minor | Left to the build: two criteria do not name their evidence; tasks 5.7 and 6.4.b produce it             |

- **Origin:** F1, F4, F7, F11, F14, F15, F16 and F20 come from the task list as drafted. F5 comes from a fix of the
  specification's pass 3. The rest are in the original specification.
- **Tried out:** six cases, in the clone or with Git alone. A move planned from an old list with no check lands with both
  entries whole (F2). Two opposite removals empty the list (F6). A field with a comment left open hides two of three
  entries, and an entry added after such a text is not listed today (F10). The same move twice reports `already-home`
  and writes nothing (F17). An entry that went through the project inbox into an open Errand starts a second time from
  the personal inbox (F21). Git lists a separate Git directory in place of the primary checkout (F7).
- **Corrections while folding:** D2.4 repeats D1.9's rule for unreadable work; D1.6 names `--kept`; Testing covers an
  open comment in each kind of text and names the routing contract tests; the phase 3 exit criterion follows F2; task
  2.1.b also changes the remedy the queue's offer prints for a queued entry edited after it moved; one set that names two
  entries as each other's keeper leaves both.
- **Trend:** checks between sessions have drawn serious findings in most looks since the draft. F6 and F21 are of that
  kind. Each is a missing case, and the rule stays as it is.
- **Next look approved:** pass 2, the last, without a separate fix check, because it reads both files whole and so covers
  these fixes.

### Task list, pass 2 of 2 (2026-12-23)

- **Reviewed:** `tasks-shared-inbox-model.md` at `159a3f52b67a3d31931fc7959f95cb5651a6b329735ccac00a70c2dde9122199` and
  `spec-shared-inbox-model.md` at `a5f27c7f8e0d762a2913082c0ecf037ea2830bedc9960f55be9f1d704b48acfe`, by an independent
  reviewer in a disposable clone. Runner independent.
- **Rubric:** as in pass 1. The reviewer read pass 1's findings and changes after both files.
- **Report:** `2ef5a6362e6338f104b42a22cb24175aff195029a55aab1dc36df5aed94e5f88`; prompt
  `f9a770e4e6bd742c41fc98fd8c7c4de7a25e2528bf83de8bb07f289848ec37cf`; pass 1's findings as given to the reviewer
  `857d919a13fba136e8152404ba3d3407bd11057aaec4315518e3766e8d8f93d6`.
- **Result:** 18 findings, reported as 1 critical, 13 major and 4 minor, verified as 5 major and 13 minor. 17 fixed, 1
  rejected.

| Finding  | Grade | Action and tag                                                                                                      |
| -------- | ----- | ------------------------------------------------------------------------------------------------------------------- |
| F1, F2   | major | Fix, new design: an entry that the listing marks as edited after it moved is not started, queued or moved elsewhere |
| F5       | major | Fix, local: a removal gives the version of the entry that stays, and refuses once that has changed                  |
| F9       | major | Fix, local: the work-organization strategy's account of a start changes with the workflow's                         |
| F11      | major | Fix, local: where the store alone would merge, the test of a refusal must fail without the check                    |
| F3       | minor | Fix, new design: the rule for F1 and F2 also keeps an abandoned entry's way back                                    |
| F4       | minor | Fix, local: the entry that stays may be in an Errand that closes meanwhile                                          |
| F6       | minor | Fix, local: an added entry takes no `Hold`, answer, capturer or date from its text                                  |
| F7       | minor | Fix, local: a field is replaced or removed in every spelling the reader accepts                                     |
| F8       | minor | Fix, local: the count test compares finished units only                                                             |
| F10      | minor | Fix, local: a contract test changes with the command it runs or the text it reads                                   |
| F12      | minor | Fix, local: the report of a fold or a merge that stops is written and walked through                                |
| F13      | minor | Fix, local: the 80% warning goes by the list as stored after the write                                              |
| F14, F15 | minor | Fix, local: tests of an edit during a partial close, and of an entry queued during a partial start                  |
| F17, F18 | minor | Fix, local: a malformed entry keeps its answer date; a unit that takes no entries refuses the move                  |
| F16      | minor | Left to the build: deleting a receipt needs its key and version, which the read already has                         |

- **Origin:** F1, F3, F4, F5, F8, F10 and F11 come from pass 1's fixes. F12 to F15 and F17 come from the task list as
  drafted, and F2, F6, F7, F9, F16 and F18 from the specification.
- **Tried out:** three cases in the clone. With two people, the check for a holder finds none after an entry went through
  the other person's inbox, while the listing marks it for both (F1). A marked copy can be started and queued, and the
  real one started as well (F2). An added entry keeps `Hold`, and clearing `Hold` leaves it when its bullet is missing or
  its value is on the next line (F6, F7). None of the 40 held entries is written that way.
- **Inbound entry `3b52f9e5`, taken in with this set** ("Drop a queued entry the closing Errand finished instead of
  reporting it held"): D2.7, a row in D1.10 and task 4.4.b. The entry proposed that the close take the finished entry off
  the queue. The close reports it and passes over it instead, because D1.3 says that a close never writes the queue.
- **Corrections while folding:** the code `entry-moved` joins the lists of refusals in the specification and in tasks
  1.2.c, 3.2.c and 5.5; D1.1's table and the entries it names follow F5; D1.10's row on a start covers a queue set and a
  move, and gains a row for F5; D2.7 says that a start by name does not take an entry in flight or marked; D3.1 says that
  a command that adds an entry sets `Created`; Testing repeats criterion 1's wording; task 2.1.b's case for an abandoned
  Errand goes, because nothing follows receipts any more.
- **Trend:** converging, from 6 serious causes to 4. Three of the five majors come from pass 1's fixes. Entries that an
  old edit brings back have drawn findings in most looks, so F1's rule settles them, and D1.5 states what is left.
- **Next look approved:** one fix check over the changed text, and no third full pass after it.
- **Versions given to the fix check:** task list `3ce42bf3d94a48bd1e223818f9544695d8877e5ca3d6fb2368db7c50835a27fe`;
  specification `6e2d6cc989d56846069d695df11d439f5b91f5b51983deae8647c583d70329a2`.

#### Fix check, round 1 since pass 2 (2026-12-23)

- **Reviewed:** task list `3ce42bf3d94a48bd1e223818f9544695d8877e5ca3d6fb2368db7c50835a27fe` and specification
  `6e2d6cc989d56846069d695df11d439f5b91f5b51983deae8647c583d70329a2`, against pass 2's versions.
- **Report:** `cbab5c3d58d309a16846e03c6c4f5aa49a5cf43dea76e3cb97db2e864398b403`; prompt
  `b61504930009ff1b788d38c0ff1728255ac7449e8bdade42c43c21c2e313bedf`; the account of the changes
  `0103411a649883b29feca49cac553d594b266a5e67960deb711e130fff32dac4`.
- **Runner:** `separation-failure`, accepted. The account said that every finding had been checked against source, and gave
  the reasons for leaving F16 to the build. No finding rests on either.
- **Result:** 11 findings, reported as 8 major and 3 minor, verified as 1 major and 10 minor. 9 fixed, 2 rejected. R1 and
  R6 come from taking in `3b52f9e5`, R5 from that and from pass 1's wording, and the rest from pass 2's fixes.
- **Folded versions:** task list `07e781b004136cc12ddd22b9021603f241eeaf3f88518601dd7ad44380cf2bce`;
  specification `9b83a84882c0a8ea1c8ea791c9091fa3838714c140d0d523de9eef03a1038d5c`.

| Finding | Grade | Action and tag                                                                                                   |
| ------- | ----- | ---------------------------------------------------------------------------------------------------------------- |
| R5      | major | Fix, local: Phase 3 ends without the close's next offer and a stopped fold's or merge's report, which come later |
| R1, R6  | minor | Fix, local: one rule for a close, which offers what stands once the Errand has ended, and only then              |
| R3      | minor | Fix, local: D1.5 says that a returned entry can read as ready while an Errand further on is open                 |
| R4      | minor | Fix, local: both sizes of the count test have the same number of retired units                                   |
| R7      | minor | Fix, local: a merge that stops because the entry that stays changed or went says so                              |
| R9      | minor | Fix, local: `--decided` dates an added entry, and no command changes `Created`                                   |
| R10     | minor | Fix, local: a race that goes again may pass without the check                                                    |
| R11     | minor | Fix, local: the 80% warning is tested for an edit, a split and an abandon too                                    |
| R2      | minor | Won't fix: an abandoned Errand keeps an entry that another open Errand also holds                                |
| R8      | minor | Won't fix: a late edit carried after three moves around one Errand changes where the original returns            |

- **Trend:** converging, from 6 serious causes to 4 to 1. Entries that an old edit brings back drew findings for the third
  look in a row. The rule in D1.2 stays, D1.5 states the limit, and no further check is added for them.
- **Stop:** the Owner ended the review here. A second round and a third pass were declined, so no second reader has seen
  the last nine corrections. The author reread both files whole after them and changed nothing.

## For the task list and the build

Background only. `spec-shared-inbox-model.md` holds every rule and decision.

### How the build is reviewed

Review waits until the build is done, except at the stops below, because the tasks before verification follow the
specification closely. Builds are delegated where the work allows. This session reviews, checks and commits each one.

- **Covers:** Phases 1 to 6. Each task is committed and closed by itself once its checks pass. It ends before Phase 7.
- **Stops that stay:**
    - 3.2 to 3.5: these wait until `review-orchestration-right-sizing` lands, because both units rewrite the Errand
      open, close and abandon code. The tasks that do not overlap go first: 3.6, 4.1, 4.2, 4.3, 4.4.a, 5.1 and 5.2,
      except the abandon's warning in 5.2.b, which waits for 3.4.b. Then merge `main`, and take 3.2 to 3.5, 3.7, 4.4.b,
      4.4.c, 4.5 and the rest.
    - 5.6.a: raising a row of today's commands in `store-cli-counts.e2e.test.ts`.
    - 6.4.b: the Owner reads the drafted opening sentences before they are saved.
    - 6.4.c: deleting working-memory entry `a84df9d5`, and queuing the two entries that wait for a date.
    - the protocol's own stops: an unsettled design question, or a failed check with no in-scope fix.

### Size and order

- Estimated at 12 to 16 hours of the maintainer's time, before the specification was written. The specification added
  cases and no new parts. Before the split, the whole was 18 to 26 hours and about eight phases, past what one plan
  holds.
- Safe writes come first, with sets of moves, the removal command and the triage read, because they depend on nothing
  else here. Once every live checkout has them, the pause on Errands during a triage can end.

### Other units it touches

- **`review-orchestration-right-sizing`** changes the Errand open, close and abandon code that D1.4 also changes. Check
  its state before starting those tasks.
- **`autonomy-levels`** agreed the stops in D2.8. State each by its condition, and keep the kind as a label, since the
  two units' terms are still being reconciled. The kinds are those in `spec-review-orchestration-right-sizing.md` §
  Ground rules. No level reaches housekeeping and none is planned. The records need no room for one: a sweep's
  transient identity is enough for a later grant to bind to.
- **`errand-queue-lists`** follows. A start already fetches in both modes, so that unit adds the publish, how a start
  shows under partial protection, and the warning for an entry with two homes.
- **`stalled-work-handover`** will let someone take over an Errand whose owner is away.
- **`operational-state-docs`** owns the entry format that this adds fields to.
- **`nudge-offer-evaluation`** owns the rule for unprompted offers. Reviews rely on the session-start offer, so
  removing it needs a replacement. An entry on that unit's list says so.
- **`cutover-in-repo-removal`** takes the two older paths this leaves alone: matching an entry by title, and removal by
  title where state is kept in checkout files.
- **`query-cache`** owns a field index, **`external-pm-composition`** decides about tracker adapters, and
  **`errand-launchpads`** provides checkouts for sessions side by side.

### Tried out before the specification

- **Stale writes,** against the store's in-memory model. With another session writing between the check and the write, a
  queue set dropped a member the other kept, and a moved entry ended up with two homes. Observing the list refused both,
  and refused an unrelated capture too, which is why a command goes again.
- **Deleting receipts,** between two synced clones: an ordinary move deleted old receipts, and the deletions merged
  cleanly. The verbs that write a receipt may also remove one (`checkRefWriterRules`).
- **Lookups.** Listing all work took about 2.1 s, against 0.55 s for `arc inbox project`. There were 956 receipts
  after 22 days. Sending each entry through the project inbox adds about two for each entry, roughly 12,000 a year.
- **Reading the pool.** Of 199 held entries, about 17 were written as decisions, and about half of those had one
  defensible answer. Five pairs described one problem twice.
- **Unstarted units.** Of the 668 entries on their lists, 546 had arrived over 30 days earlier, and about 420 sat on
  planned P1 and P2 units, where `projectHorizonAdvisory` says nothing unless the unit is paused or parked.

### For ADR-053

- ADR-016 and ADR-018 govern when commits and pushes follow an approval. The change to `drain-inbox.md` § 3 touches
  neither.
- An earlier design kept "hold" as a near-term commitment, with a nudge after two triages. In use the flag came to mean
  everything else, so it is retired.
- External practice, from one search on 2026-12-22 that was not verified independently:
    - [Linear][linear-triage] captures into a shared triage state, then accepts, declines, merges or snoozes.
    - [VS Code][vscode-triage] keeps candidates apart from the accepted backlog, and expires those without support.
    - [Shape Up][shape-up] lets unchosen work lapse. [GTD][gtd-review] reviews it periodically.
    - A [study of four Eclipse systems][eclipse-bugs] found that 10 to 17% of the bugs eventually fixed took over six
      months.
    - [Zulip][zulip-claims] treats a claim as inactive after two weeks without a pull request update.
    - No evidence was found for an ideal pool size, short-list length or review period.

### Small points for the build

- `errand-return.test.ts` gives an entry a second open Errand by moving a copy that came back into it. Task 2.1.b
  refuses that move, so the test needs its second holder another way.
- Deleting a receipt needs its key and version. `readRoutingReceipts` reads both and returns only the content.
- When two clones have each started one entry, an abandon leaves it with the other Errand (`prepareReturnEntry`), so a
  removal that names the abandoned copy as the entry that stays still lands.
- A batch's provenance goes on the commit of every ref it writes. So a personal removal needs a batch of its own, or
  its reason lands in a project record's history (task 2.5).
- A write that leaves a conflict makes two commits with the same `removals` and batch ID. A search counts one batch once
  (task 2.5).
- The removal record's schema does not require `kept` for a `duplicate`. The command refuses that (task 2.5). A kind
  or a field added to the record later is not readable by this build.
- Four store wrappers do not pass on `openWork`: `history-retry.ts`, the projection's preparation views,
  `removal-persist.ts` and `derived-locus-state-probe.ts`. A rule that runs behind one adds it there.
- `findNamedEntry` reads every receipt once for each entry that is missing. A set reads them once for the whole request
  (task 2.3).
- The remedy of `entry-moved` says to leave out the `_Id:_` line, which stops being needed once an added entry always
  gets a new ID (task 2.2), and it does not name `--home-version` (task 2.1).
- `draft-design.md`'s readiness pass removes an inbound entry only after its edits are confirmed stored, and only while
  the entry's ID and version still match (#1607). A contract test holds both. `arc entry remove` has to keep them, and
  the test changes with it (tasks 2.5.c and 5.4.b).
- `routing-workflow-contract.test.ts` runs commands as well as reading shipped text. Change each case with the task that
  changes the command it runs or the text it reads. Task 2.5.c changes text that two of them read.
- 5.2.b is built but for the Errand commands. Each writes an inbox and drops the write's result: a start (task 3.2), an
  abandon (3.4.b) and a partial close (3.4.c). Each calls `fillingListWarnings` (`lib/store/filling-lists.ts`) with that
  result. A list that passes 80% only in a pull's merge warns at its next write.
- Task 3.4.b's tests also take the two cases of inbound entry `d12a933d`, where another clone's change arrives through the
  abandon's own pull: an entry that the plan never saw is returned, and an edited one comes back with its new text. Remove
  the entry when 3.4.b closes.

### Small points for the guidance

- Cite an entry by its ID, not by the inbox it sits in, so that a move does not break the reference.
- Someone leaving a project for good runs housekeeping first, because nobody else sees their personal inbox.

---

[linear-triage]: https://linear.app/docs/triage
[vscode-triage]: https://github.com/microsoft/vscode/wiki/Automated-Issue-Triaging
[shape-up]: https://basecamp.com/shapeup/2.1-chapter-07
[gtd-review]: https://gettingthingsdone.com/wp-content/uploads/2014/10/Weekly_review.pdf
[eclipse-bugs]: https://users.ece.utexas.edu/~perry/work/papers/1402-RS-wcre.pdf
[zulip-claims]: https://github.com/zulip/zulip/blob/main/CONTRIBUTING.md
