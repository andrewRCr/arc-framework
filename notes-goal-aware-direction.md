# Notes: Goal-Aware Direction

## What the first review settled

The draft's first review ended by a return to shaping, not by converging. Its first pass found 24 things and the check
of their fixes 16 more, and 16 of those 40 each patched one case of a rule the draft never stated: when ARC changes a
direction document by itself, and what it does when it cannot be sure. Shaping settled that rule, and the draft was
rewritten around it (its § When ARC changes a document by itself). The pass is recorded as draft-readiness pass 1 of 2,
ended as re-entered, with the check's set attached.

Choices made on the way that the draft does not spell out:

- **Every change as a separate write after the act** was the answer first given for ARC's own changes. It was dropped
  for a rename and a split, which update the document as part of the act: an update missed at an extraction could not be
  found later, because an extraction leaves no lineage record (`prepareDecomposeLineage` runs only for a retirement). It
  stands for a landing, which must never wait on the document.

- **A flag on a personal entry whose unit someone else extracted from** could not be grounded, for the same reason, and
  became a stated limit. A reader of split history for housekeeping would close it and was set aside as more than an
  unusual case in one person's own document needs.

- **A cut-off on a stale save's base search** was set aside. The Errand `stale-save-base-search` bounds the search to
  how far the copy is behind, and what it leaves is accepted as a limit. A cut-off would also stop saves that merge
  today when their copy is further behind than the limit.

- **Cohort names in `Work`** were cut because outcomes already group work and no plan in use named a cohort. Keeping
  them needed either an archive lookup on `arc status --project` or five more rules. `next-work-recommender` decides
  whether they come back.

Measured:

- **Reading every stored version of the project inbox's list:** 0.07 s with raw Git at 318 versions, and 0.56 s through
  the store at 324 versions, the second measured in the Errand's work while the machine was busy. The draft cites the
  store figure.

- **The sync withdrawal's walk:** 656 refs under `refs/arc` in this repository's clone, and 5 ms for the project inbox's
  ref at 324 commits.

- **An older build beside the new documents,** on a disposable copy at `49137131f9`: with both new refs present, `arc
  status`, session start and the project view were unchanged and sync published neither; with the personal document's
  path present, nothing was reported and that build's save kept the document; with a path it does not admit inside a ref
  it lists, every command warned and none stopped.

One correction to the record of pass 1, which takes no additions: its note on the round's ninth finding names
`prepareCurrentWrites`, and the function that refuses a whole batch on a version conflict is `prepareCapturedWrites`.

## Planning review, in progress

**Second loop, pass 1 of 2.** Rubric: draft readiness (divergence), design proportionality, design audit and source
grounding, with `## For the spec` as context only. Reviewed version of `draft-goal-aware-direction.md`: sha256
`06eac9ade6aa8c5dbf29ef58cd4794e994c7d6866eca37304d0435c774c2eadd`. The runner was headless, on a disposable clone, and
was given the first loop's two reports as returned, as that loop's findings and as context only. Prompt kept as
`ccfde82f51ed5cf4c3b9b31f20823ef9515f5cde9a06b88dd6368df637e62e73.md`, report as
`4f73b51df641e2fafb855a20db2ef12fe7503fff23809db0f559d565ded41d53.md`. Result: 25 findings, by the reviewer 6 critical,
16 major and 3 minor; verified at source as 8 major and 17 minor, none refuted.

| Finding                                                                                                 | Reported | Verified | Action | Account                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------- | -------- | -------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| F1: A stale save still lists every stored version after the Errand                                      | critical | minor    | fix    | The figures are now the Errand record's; the cost is part of the accepted exception                                                         |
| F2: The capture named for the sync walk is not a bound until it is built                                | critical | minor    | fix    | The walk is stated as accepted with nothing bounding it until `cbbf243b` is built                                                           |
| F3: An entry can leave while work split from its unit is still open, in the project document too        | critical | major    | fix    | Before a delivered entry is removed, ARC checks each named unit's record of finished splits                                                 |
| F4: An open conflict on the personal document stops older builds reading any personal record            | critical | major    | fix    | The personal document moves to a ref of its own                                                                                             |
| F5: A newer build can write a reference an older build cannot read into that build's checkout           | critical | major    | fix    | No older build is handed a reference; each checkout projects the documents with its own build                                               |
| F6: A name reused between two reads of one landing can clear an entry wrongly                           | critical | minor    | reject | Won't fix: a name reused inside one command's run                                                                                           |
| F7: A sync of two changed copies reads the document's versions since they parted                        | major    | minor    | fix    | Named as the third store path that reads a record's versions                                                                                |
| F8: A build with the shared inbox and without this unit reports removals it cannot read                 | major    | major    | fix    | Closed with F4                                                                                                                              |
| F9: A personal note already stored under the new document's name would be read as direction             | major    | minor    | fix    | Closed with F4                                                                                                                              |
| F10: A shared removal can name a personal entry as the one that stays                                   | major    | minor    | fix    | The promise is scoped to ARC's own changes; the session building `shared-inbox-model` was told, since it holds for the personal inbox there |
| F11: An entry removed at a landing stays removed when sync later withdraws that landing                 | major    | minor    | fix    | Stated as a limit                                                                                                                           |
| F12: The rule for refusing a rename or split does not say what happens when the document cannot be read | major    | major    | fix    | The refusal is removed: no act waits on a document                                                                                          |
| F13: The draft lets an outcome heading carry `Work` without saying what that means                      | major    | major    | fix    | An outcome is a heading and names no units                                                                                                  |
| F14: A confirmation of the order can cover changes nobody saw, or bring a removed entry back            | major    | major    | fix    | A confirmation answers for the order as shown and is stored once for the document                                                           |
| F15: The history reader does not say who a change belongs to after a sync                               | major    | minor    | fix    | A change is reported once, under the version that made it                                                                                   |
| F16: The session-start list can differ from project status when a shipped unit's name is reused         | major    | minor    | reject | Won't fix: needs a shipped unit's name reused by an Errand while another unit still depends on it                                           |
| F17: "Between units" is tied to the primary checkout, which can hold a unit                             | major    | minor    | fix    | The two session-start forms are told apart by the session's subject                                                                         |
| F18: The list of three does not say whether three counts entries or units                               | major    | minor    | fix    | The short list names units                                                                                                                  |
| F19: The list of reasons a name matches nothing leaves cases out                                        | major    | minor    | fix    | The reasons are cut from the flag's text and listed under For the spec                                                                      |
| F20: Housekeeping is said both to remove shipped entries itself and to ask a person about them          | major    | minor    | fix    | Housekeeping removes what has all shipped first, then asks                                                                                  |
| F21: Removals from a personal document add reading to inbox triage                                      | major    | minor    | fix    | Closed with F4                                                                                                                              |
| F22: The history reader has no ADR line, and where the documents are stored is called tactical          | major    | major    | fix    | ADR-059's list gains storage, the stored ranks and the store's history                                                                      |
| F23: The reason given for adding names at a split gets two facts wrong                                  | minor    | minor    | fix    | The paragraph is replaced by the reason for a check                                                                                         |
| F24: The 30 days has no setting, against the rule that prefers a default with an override               | minor    | minor    | reject | Left as decided earlier: the 30 days stays fixed                                                                                            |
| F25: The entry commands do not yet take every entry list                                                | minor    | minor    | fix    | Reworded                                                                                                                                    |

**Decided with the set.** Three causes were settled in place of their sites. The personal document moves from inside the
personal ref to a ref of its own: an older build reads the personal ref, so a conflict, a removal record or a path it
does not know there reaches it. No act waits on a document, and before ARC removes a delivered entry it checks each
named unit's own record of finished splits; this replaces the refusal of a rename or split, which rested on a claim that
a missed split leaves no evidence, and the origin's cut-map history holds it. The store paths that read a record's
versions are accepted as a stated exception to the cost rule. A split of the personal document into a later unit was
weighed first and dropped: it is in the unit's purpose, and a ref of its own settles what the split would have moved.

**Probes for the set.** Today's build at `49137131f9`, on a disposable clone with both new refs present, each holding a
document, a conflict record of an unknown kind and a removal it cannot decode, and a different version of each on a
scratch remote: every command and two syncs ran as at baseline, neither ref moved on either side, the project ref's
tracking copy was fetched and the personal one was not. The reviewer's merge probe, rerun here: an entry added on one
side and a name added on the other merge to both with no conflict, and an entry one side removed and the other edited is
kept. This unit's own record holds the cut map of its extraction with its destination, in the version before the map's
removal.

**A grounding correction.** The author check before this pass confirmed that each cited name exists and did not test
every claim about it: two facts in the split rationale were wrong, and two figures were credited to a record that does
not hold them. The check now traces each claim.

**Fix check, round 1.** Reviewed versions of the draft: before,
`06eac9ade6aa8c5dbf29ef58cd4794e994c7d6866eca37304d0435c774c2eadd`; settled,
`b6df130406db680c6b976bc5377644eae46204633498952def7f1dcdf61e33be`. Prompt kept as
`b112f45c84adb04573fbe569246d78bbfa7ae776941fb33abeab77e5782a3038.md`, report as
`809b7277e6ecda2ed26143da88da86319afa90c734744aff44a535179a597343.md`. The runner was independent and loaded no session
file. Result: 13 findings, by the reviewer 1 critical, 10 major and 2 minor; verified at source as 8 major and 5 minor,
none refuted. Withstood: the two refs of their own, the stale-save figures, the limit on a withdrawn landing, the short
list's one limit of three, and the ADR list. Dispositions are proposed and not yet decided.

| Finding                                                                                          | Reported | Verified |
| ------------------------------------------------------------------------------------------------ | -------- | -------- |
| F1: The cost exception leaves out a stale copy at a projection refresh and a clone's first fetch | major    | major    |
| F2: A unit can show as shipped while its split history is not in the clone                       | major    | major    |
| F3: The split check misses work split a second time                                              | critical | major    |
| F4: A checkout that goes back to an older build holds a direction entry in its index             | major    | major    |
| F5: The duplicate example assumes a kept entry the inbox unit refuses                            | major    | major    |
| F6: A sync can leave an order confirmed that nobody confirmed                                    | major    | major    |
| F7: Housekeeping sends checkable repairs to the person                                           | major    | major    |
| F8: No rule for a split that sync withdraws                                                      | major    | minor    |
| F9: Moving the state remote on an older build leaves the documents behind                        | major    | minor    |
| F10: A restored outcome's fields have no history to read                                         | major    | minor    |
| F11: The split check's cost bound leaves out archive and metadata reads                          | major    | major    |
| F12: A session with no unit can open in a linked checkout                                        | minor    | minor    |
| F13: The short list's count of entries passed over is undefined                                  | minor    | minor    |

**Probes for this round,** each of the build at `49137131f9` on a disposable clone of this repository.

- **An index entry of a kind the build lacks (F4).** A first probe changed an entry's kind without renaming its
  content-addressed file, so the build rebuilt the index and the probe tested nothing. The corrected probe added an
  entry of an unknown kind for a new file, with a valid address. With the file as projected, `arc status`, `arc save`,
  `arc sync` and the project view ran as usual. Once that file changed, each of them and `arc inbox` failed with an
  uncaught `TypeError`, thrown where the store looks up the kind's registry entry (`malformedKeyProblem`, from
  `checkRefKey`, `admitPointReference` and `readRefRecord`). Putting the file's bytes back did not clear it, and neither
  did deleting the file. Removing the checkout's projection index did: the next command rebuilt it without the entry,
  and the file stayed on disk, owned by no record.
- **An index of another format.** With the header's format number raised by one, every command ran: the build rebuilt
  the index and reported every Markdown file as changed until the next save. An edit left pending in the project inbox's
  file was still in the file and not stored after the next save and sync; why was not traced.
- **A state ref gone from a remote the clone had synced with (F9).** After one sync, the project inbox's ref was deleted
  on the remote. The next sync published it again, and the local ref did not move.
- **The split maps in this store.** Seven units hold one, all from December: six open and one shipped. Two units have
  two finished splits each, and each finished split is the version of the map before its removal; a map is rewritten
  before it finishes. Two maps send work to an existing unit, and two name a cohort's coordination document, which is no
  unit. The archive step holds the live unit before it writes (`runStoreArchive`).
- **A check for unnamed split-off work, tried on the mock of the whole plan.** For three of the six open origins, an
  open unit their work went to is in no entry: the plan leaves it out, as it leaves out 59 of 81 ready units. A check
  that keeps an entry whenever split-off work is unnamed would hold those landings.

**Kept files from the first loop,** under the unit's `adversarial-review/` scratch folder, each named by the sha256 of
its content: the pass's prompt as sent, `17b3b67840b5178d51d449d97133211a0291fc42bd61f9d828dff7511299d0f8.md`, and its
report, `1220cbde8c0b8cafa2ae780d6fa4f7974f9d862c771131fd931b8765decccc89.md`; the fix check's prompt as sent,
`a27f3f07cbf6888d1c826421ad9cad26117df6ebf6d8d87f23961b0407d61bbc.md`, and its report,
`9a6ca9b797eaa1d150a87eb7d79d819b8375ccd71ee4668ca4a7b04f30bf4dc2.md`.
