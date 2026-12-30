# Notes: Errand Merge Release

## How the word is recorded, and why

The draft's first design held the word as a field on the Errand's own record and followed a chain of commits from the
first word's head to the head that would merge. A review of that draft showed the record side was under-designed, and
five decisions replaced it.

- **The word lives in the work item's autonomy log,** one entry for each word and one for each ending. A field on the
  Errand's record was ruled out on three counts: a competing write to a single-writer record can displace a withdrawal,
  older builds parse that record strictly and would reject it whole, and it archives into what a full rebuild lists. A
  record kind of its own had the same properties as the log but made a second home beside it. A decision among review's
  records, beside the accepted stop, would have put a merge approval among review's evidence, which the cohort keeps
  apart.
- **Each word stands alone and binds its exact head.** The chain of commits was dropped: it had to trust each recorded
  fix interval, tell a clean base merge from a resolved one, and remember earlier stops. A comparison of what two heads
  would land replaced it and was dropped in turn (the word's binding, below). The cost of standing alone is that a word
  given with fixes covers the whole change as it then stands, which the ask says.
- **The word names the head its answer left,** written once the answer is carried out: the commit it released, or the
  head the ask was about where it released none. Recording the content a gate showed was the stricter option. It closes
  the gap between an answer and its commit at a gate only, since at an ask for fixes nothing exists yet to record, and
  it adds a second mechanism and a fresh ask whenever a commit gate changes anything. The gap is stated as a limit.
- **An ending is written before the person is asked.** Letting an ask that changes nothing leave the word standing was
  simpler and passed five more of the replayed merges, but it reversed the rule that any other stop ends the word, and
  an ask that moves no head would then leave no trace for the merge command to read.
- **Three cases are named:** a release stop neither ends the word nor gives one; a findings ask that carries a ceiling
  choice can give a new word; a hold is a failed condition.

Priced against the replay of 70 recorded merges: the five recorded fixes that span more than one commit are in pull
requests outside the 70, so the binding decisions move no verdict. Writing an ending before every ask sends five of the
70 to an ask: four asks to approve a further review pass or its route, which an Errand's review no longer makes, and one
question of the session's own. 37 of the 70 merge with no ask, and 41 as review runs today.

Three costs that grow with finished Errands are known by their project inbox entries: the reads that load every file of
every finished item (`725e88ea` and `f9354e0e`), and the archive read that scans a quarter once for each folder
(`3f4ee1e2`), which about fifteen callers reach. The list kept growing by one, so the draft states the project's cost
rule and lets the build's test decide what breaks it, and the step is switched on only when that test finds nothing but
the names themselves. That is a condition for switching on and not for building: the step ships switched off and writes
no log until then.

The merge's record is the one `autonomy-levels` already gives a merge given ahead: the act entry written as the merge is
admitted, naming the word and holding the evidence, and the close entry that names it once the landing is confirmed. So
a merge made this way adds no second record to the archive, and this unit's entry type covers a word and its ending
alone. Two shapes of this unit's own were tried and dropped. An ending written at admission needed an exception for a
retry of the same merge, and then a rule for which later ending barred the retry. An entry of this unit's type for each
admission left nothing to say which one landed after a retry or a merge made on the host, and would have had a granted
merge write two entries at each admission. An admission ends nothing: every run reads the log for an ending and checks
every condition afresh. After a retry, or a merge made on the host, nothing ARC reads shows which admission led to the
landing: the close is handed the same target and landing commit either way (`closeMergedGeneration`). So the close names
the landing and every act entry for that request and head, attributes it to none, and the draft states that as a limit.
A rule that attributes the landing was set aside, since it would claim more than the record can back. Whichever of the
two units lands first builds the act and close entries and their parser.

Four more choices, each with what was measured. A word names no pull request, since what lands does not depend on which
request carries it, and it changes nothing about how the request is identified. Today's merge path identifies it in
three places (`checkActTarget`, `liveTarget`, `readMerged`), which disagree when a closed request sits beside the open
one, so the draft states the outcome alone: where identification fails, nothing merges on the word and the word stands.
The disagreement is there under today's ask too, and is project inbox entry `14115948`. A word from a findings ask takes
review's settled outcome as its witness, the same read the review condition makes (the word's binding, below). Naming a
record for each path was tried first and was faulted in three looks running, since six archived hosted sets with no fix
hold receipts and no performance record. The checks condition is two reads, that the host requires a check on the base
branch and that every required check passed, because a green result can come from optional runs where none is required;
a repository that requires none is outside the step, and this one requires `ci-ok`, which passed on all 37 merges the
replay passes. Size is what `resolveChangeStats` counts from the merge base. Describing the count in words left two
readings of a copied file, since a copy of an unchanged 451-line file counts 451 lines or none by the copy detection
used, so the draft names the function. Its count equals the host's on all 70 replayed merges, which gives the replay's
verdict at 400 lines on each, and counting against the base branch's tip differs on 12. It reads a committed range, so
the offer at a change gate counts some other way, and the merge's count decides. An older build lays no file for an
Errand's log, so no word can be written there by hand.

Two more. What `autonomy-levels`' spec must change is stated as a rule, that every passage restating this unit's asks,
conditions or record follows the draft, because a list of passages missed one in three reviews running. Known today, for
the inbound entry that unit gets when the draft is approved: the new entry type (D2.5); the three asks (D2.7, D3.11, §
Prerequisites); an act entry that names a word and holds the merge's evidence (D2.4, D2.5); what the close names
(D3.12); and that spec's own list of this unit's conditions (§ Prerequisites, D2.8), which predates the two reads for
checks, the size count and the host's merge policy being shown. And the merge command halts on a log entry whose type or
fields its build does not know. The log's kind manages no fields, so today's parser checks an entry's ID alone
(`parseEntryList`), and a build from between the two units' landings would otherwise merge on a word after a later build
gave the Errand a grant. Stating that as a limit was the alternative; halting costs one refusal with a remedy.

## The word's binding, as three reviews settled it

Two rules drew a finding at every complete pass of three review loops: what a word covers once the head moves, and what
ends it. Each repair at the fault added text that the next look faulted, so both were cut back to a shape other tools
already use. The survey of those tools was read from their documentation and source and not checked line by line, apart
from Gitea's advisory and Gerrit's classifier.

- **A word binds its exact head.** Carrying a word to a later head that would land the same content, by the comparison
  review makes for an accepted stop, was tried and dropped. That comparison composes a merge, and a host that lands by
  rebase can land another tree. In a scratch repository a correction added and undone after the word, with the base
  adding the same file on its own, gave equal compositions, and a rebase of the later head deleted the file, where a
  merge and a squash landed the composed tree. The carry bought nothing in the record: all 37 replayed merges that pass
  merged at the head their last word names, with the base moved under 20 of them. Tools that merge unattended bind an
  approval to one commit and drop it on any new head (bors, homu, Zuul, Mergify's queue). Those that carry an approval
  across a head change do it for review votes, and each has shipped a fault in the comparison: Gitea's let approvals
  survive a push that reverted target changes, and under rebase merging content nobody reviewed reached the protected
  branch (GHSA-55cc-42g6-4gp4). Gerrit carries a review vote across a trivial rebase and, by default, not a test
  verdict. What the exact head costs is the merge ask after any base merge, which `merge-approval-carry` may take up.
- **A word lists the endings its writer had read.** An ending that names its word cancels only what its writer had seen,
  so a word given in another clone survives it, and nothing can name a word not yet written. Modelled over the store's
  own entry merge on thirteen cases, that rule gives the wrong answer in eight. A count of endings in place of the list
  is wrong in four, and the list in two. The first of the two is an unseen ending that is itself unreadable, so the
  merge also halts wherever it cannot show a whole read of the log. The second is a word given after its writer read an
  ending whose ask is still open in another session. The same entries arise where that ask had been answered, so no rule
  over a log of asks raised tells the two apart.
- **A word counts in one clone.** For that second case the list is not enough, so a word counts only in the clone that
  wrote it, and only while every word and ending in the log is that clone's own; anything else takes the merge ask. Run
  in front of the listed endings over ten cases, the test differs from the list alone in two: it asks where the list
  merged past the open question, and it asks needlessly where that question had been answered, which is its cost. A form
  with no list, where the last entry decides, lets a word stand where a later ask is shown before the first answer's
  word is written; dropping the list would rest on the log's order being the order of its writes, which is not
  confirmed. No Errand in this project's record was written from two clones: every stored change under its ARC refs
  names one clone. A lease, under which one clone at a time runs the Errand, was set aside earlier, because a stale
  clone cannot see the rule it breaks and a lease needs an issuer the store does not have. This test needs neither,
  since it only reads which clone wrote each entry, and `autonomy-levels` holds a granted Errand to one clone by the
  same ID. Two sessions in one clone are not told apart, since linked worktrees share the clone's ID, and that case is a
  stated limit.
- **An ending before every ask, from the first offer.** With endings naming no word, one rule covers an ask shown before
  a word is written and an ask in a clone that has not read the word. Writing an ending only where a word stands needed
  a second rule for the first case. The merge command writes none: a failed condition brings the merge ask, whose own
  ending ends the word.
- **The project's settings, read from the base branch.** A hold that a person could change without a merge had no home,
  since project settings are tracked and personal ones are per clone. A switch of each person's own would let no project
  rule the step out, and no tool surveyed has one: GitHub's is a repository setting, off by default, with a person
  arming each pull request, which is what a word is. Reading the base branch's copy settles who may change the setting
  and when a change takes effect, and keeps a change from loosening the path and size settings for its own merge, as
  Mergify, Kodiak and CODEOWNERS read policy from the base. What is not kept is a hold that takes effect with no merge.
  Turning the step on takes the switch and a named list of paths, an empty one included: with the switch alone, three
  builders could exclude nothing, wait for a list, or ship one, and paths stopped 24 of the 70 replayed merges. No list
  ships, since the replay's is this project's own.
- **Review's settled outcome is the second read.** The review condition named review's closure, which checks that
  findings are disposed and fixes performed and reads no hosted receipts. Today's merge ask has that gap too (project
  inbox `c6f8af86`). The condition adds review's own measure of a settled response. It names the closure's verdict, no
  blocker and a complete pass credited at the head, and describes nothing of how the closure reaches that pass: a
  description of that reader was faulted at four looks running.
- **A required check must have run.** The host and today's reader count a skipped or neutral check as passed. The step
  requires a check so that a machine's result stands where nobody is looking, so at least one required check must have
  run and succeeded. Here that changes nothing: the one required check runs on every pull request, and passes when the
  jobs it rolls up succeeded or were skipped.

Two runs back those rules. The replay of the 70 recorded merges was rerun under the exact-head rule, with a base merge
on the branch ending the word and each merge's paths read from Git: 37 of 70 still merge with no ask. Under 20 of the 37
the base had moved, and under none had it changed a path the branch changed, so today's merge command, which merges the
base in first for a shared path, would have had nothing to merge in. Review's settled-outcome rule was run over the
stored looks of the 8 archived Errands that hold a launch record: 4 have a look with findings, and all 10 such looks
read settled, the ones that approve no fix included, so the second read would have stopped none of them. Every clean
look reads not settled, because the rule answers for looks with findings alone, so the condition applies it to those and
takes a clean look from the closure. None of the 8 holds a hosted look with findings.

Two corrections to the replay's breakdown. Its path verdict for one merge, pull request 1586, was read from a host file
list that stops at 100 of its 172 files; read from Git, that merge touches a named path as well as exceeding the size.
So the paths stop 24 and size 2 more, and the total of 37 is unchanged. Both readers of changed paths give the same set
on all 70 merges, and none holds a copy.

## Review history

This heading holds the draft review's state while it runs, and is cut back to its decisions when it ends.

### Draft review, loop 1, pass 1 of 2 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `ad585f1856`, with no session files loaded.
- **Kept files,** under `.arc/user/andrew/scratch/work-unit/errand-merge-release/adversarial-review/`: the prompt,
  `8bf37f4f84fc5392948c02f8d44d47b7e69aa342fb2e63077459a54335766373.md`, and the report,
  `f4fd2fb056cf8e0932b46c0a0b41fea3bee8c72688a8fb047437360fe8e329ee.md`.
- **Result:** 13 findings, all verified at source, none refuted: 2 critical, 9 major and 2 minor as verified. Every
  disposition was a fix.
- **Status:** recorded, and ended as `re-entered` with no fix check. The fresh loop's first pass took its report as
  context. What settled each finding is under "How the word is recorded, and why" and in the draft.

### Draft review, loop 2, pass 1 of 2 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `dc14860f0f`, the base branch's tip, with no
  session files loaded. It was given the draft, its upstream chain, the project inbox and loop 1's report as that loop's
  context. It could not read the live inbound list from that clone; the author's own read shows it empty.
- **Kept files,** in the same folder: the prompt, `a647f0e765a56bf4cc95af74fe23c04366f2e62120dfde4ed39f320f94263cad.md`,
  and the report, `fef76ce222e0c006b78e69841941a6b40c53aef00c637fef647fef6044e98268.md`.
- **Reviewed versions,** kept until the loop ends: the draft,
  `a838c7b5a498756e5312de99e0d649ac4cf6977aa6af8122aa49b4adab50d914`, and these notes,
  `3bf93c5a5d654a9d530eb907f26998acdfed5f3f0bb91f2ffcf4620e628ac3fa`.
- **Result:** 12 findings, all verified at source, none refuted. Verified grades: 9 major and 3 minor (the reviewer
  graded 2 critical, 9 major and 1 minor).
- **Status:** the dispositions are approved, every one a fix tagged as a local correction, with the Success Signal's
  third line reworded and a repository that requires no checks kept out of the merge given ahead. The fixes are folded,
  and the pass is recorded with both rounds of its fix check. Grounding them brought seven corrections that carry the
  approved fixes out, the main one being that "not required is no pass" holds for the checks condition alone, since this
  repository's host requires no approving review.

Approved dispositions:

| Finding | Grade | Cause          | What it found                                                                       | Fix                                                         |
| ------- | ----- | -------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| F1      | major | `word-ending`  | a withdrawal published after the merge command's fetch is not seen                  | narrow the claim to the fetch; name the window as a limit   |
| F2      | minor | `word-witness` | the word names no pull request                                                      | say it names the branch and the base branch, and no request |
| F3      | major | `word-ending`  | the scope says a fix with no ask ends the word, and the comparison reads net effect | restate both sentences on net effect                        |
| F4      | major | `word-ending`  | a retry may go on from a record that a later ending should bar                      | an attempt's record ends nothing; every run checks afresh   |
| F5      | major | `word-witness` | a findings answer with no fix releases no commit to name                            | the word names the head the ask was about                   |
| F6      | major | none           | the upstream spec still takes a merge ahead only from the change gate               | name D2.7, D3.11 and § Prerequisites in the amendment       |
| F7      | major | none           | the Success Signal asks the replay for an overlap verdict it cannot give            | reword the third line, as charter text                      |
| F8      | major | none           | sync scans every archived entry once for each folder                                | state the cost rule; the build's test decides the list      |
| F9      | minor | none           | size has two measures in the code                                                   | one line under For the spec                                 |
| F10     | major | none           | no rule for a head whose checks never report                                        | every condition passes only on positive evidence            |
| F11     | major | none           | the overlap read cannot name parked work                                            | cut the promise                                             |
| F12     | minor | none           | no reason given for a `none` disposition                                            | add the reason                                              |

### Fix check, round 1 since loop 2's pass 1 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `dc14860f0f`, given both versions of the
  draft and the account of the change, with no session files loaded. The notes were outside it, as they were outside the
  pass.
- **Kept files,** in the same folder: the prompt, `6fe6122eb913a1c212dae8ef4d45c78f7459100ff57deeb325eab0ac8ed25bfc.md`,
  and the report, `62a9db6ab746c97c855b3e5fd22274bd4f53369785bb2aa4e16c14d81b725f9d.md`.
- **Checked versions,** kept until the loop ends: the draft,
  `1948d89516840d389e73cc65c31b9d521fe892dceb68565b418c83b2ac3e0a2f`, and these notes,
  `12b76cedd960ddc34f1b6d3b8d3850440813463cd34f8714f6a5ecf3c1bcbd09`.
- **Result:** 8 findings, all verified at source, none refuted: 7 major and 1 minor, at the reviewer's grades. Each
  major is a gap in one of the pass's repairs or a place a repaired rule did not reach.
- **Status:** the dispositions are approved, every one a fix: seven local corrections, and F4's as new design, with the
  merge's record settled here as the act entry `autonomy-levels` defines and no return to shaping. The fixes are folded.

Approved dispositions:

| Finding | Grade | Of pass finding | What it found                                                                                            | Fix                                                                                         |
| ------- | ----- | --------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| F1      | major | F5              | a hosted findings answer with no fix writes no performance record                                        | state the rule; which record shows it on each path goes under For the spec                  |
| F2      | major | F10             | green can come from optional runs where no check is required; a required check with no report is pending | two reads: the host requires a check, and every required check passed                       |
| F3      | major | F2              | the cited resolver stops on an open and a closed request; a change gate can follow publication           | cut the claim; finding the request stays as today                                           |
| F4      | major | F4              | after a retry or a merge on the host, nothing says which admission entry landed                          | the record is upstream's act entry and close; this unit's type covers a word and its ending |
| F5      | major | none            | the second step inherits the condition that the log shows no grant                                       | name the rule: conditions that read a word are the first step's                             |
| F6      | major | F8              | the cost text names one caller of the archive folder read                                                | name the function; cut the count of known cases                                             |
| F7      | major | F9              | the size measure names no base endpoint, and it decides eligibility                                      | one sentence in the conditions: against the merge base, renames detected                    |
| F8      | minor | F1              | admitting through the shared store would shorten the window, not close it                                | cut the sentence                                                                            |

The replay's 37 stands with a word written at the head an answer left: the five merges an ask sends back are pull
requests 1451, 1472, 1516, 1528 and 1560.

### Fix check, round 2 since loop 2's pass 1 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `dc14860f0f`, given the draft as round 1
  checked it, the draft as its repairs left it, and the account of the change, with no session files loaded.
- **Kept files,** in the same folder: the prompt, `97e3bdf41747566b51b8a1ac1e097126b1c25b54386ada681d0d238228f63f22.md`,
  and the report, `71c93ecf82787d1f7c7ef5501d49f77211b0e4403738d81500a93e372c5c5362.md`.
- **Checked versions,** kept until the loop ends: the draft,
  `dcf902cfe1be60af61fcd499fa43560f23db89871076a6f40855631fdee2a9fa`, and these notes,
  `fded4fbd28fa0c0b4133cb687f44789daf7f6e8ea6aefebd1d06e7bc052d3c56`.
- **Result:** 5 findings, all verified at source, none refuted: 4 major and 1 minor, at the reviewer's grades. Three
  causes have each drawn a material finding in three looks running (the size measure, which request merges, and the list
  of what the upstream spec must change), and the merge's record has needed design three times. The repairs to the
  findings-ask rule, the checks condition, the cost rule and the withdrawal limit held.
- **Status:** the dispositions are approved, every one a fix: F1's as new design, a stated limit, and four local
  corrections. The four places are settled here with no return to shaping, and the halt on an entry a build does not
  know is added. The fixes are folded as a net cut, from 31,331 to 30,938 bytes. The rounds end here, at the recurrence
  stop, and the review's second pass is approved and follows, on a clone at the base branch's tip, `007d0d8893`. Nothing
  the draft cites changed between that tip and `dc14860f0f`.

Approved dispositions:

| Finding | Grade | Of round 1 finding | What it found                                                                             | Fix                                                                                              |
| ------- | ----- | ------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| F1      | major | F4                 | the draft cannot say what its record proves after a retry or a merge on the host          | a stated limit: the close names the landing and every act entry for it, and attributes none      |
| F2      | major | F3                 | the request is identified in three places that disagree beside a closed request           | state the outcome: the word changes nothing there, and where it fails nothing merges on the word |
| F3      | major | F2, F5             | the upstream spec's own list of conditions is older than the draft's                      | name the rule; the items go in the inbound entry                                                 |
| F4      | major | F7                 | the described count leaves two readings of a copy, and cannot run at an uncommitted offer | the measure is what `resolveChangeStats` returns against the merge base                          |
| F5      | minor | F4                 | which unit builds the shared entries sits under For the spec                              | move it into the body                                                                            |

Also approved, outside any finding: the merge command halts on a log entry its build does not know, which closes a gap
the session of `autonomy-levels` found between the two units' landings. And today's merge path, which does not recognize
a landing when a closed request sits beside the merged one, is captured as project inbox entry `14115948`.

### Draft review, loop 2, pass 2 of 2 (2026-12-30)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `007d0d8893`, the base branch's tip, with no
  session files loaded. It was given the draft, its upstream chain as it stood that morning, the project inbox, the
  three earlier reports of this loop and the account of their fixes. It could not read the live inbound list or the
  replay's raw records from that clone.
- **Kept files,** in the same folder: the prompt, `482c186d5aff3d7575d544cc6685eaa358f91011fb6280ccd4db810a73deeff3.md`,
  and the report, `c53b89199d7bc743dbc9d9d4d0767629a486a7426e691a7d85200bc937a4a638.md`.
- **Reviewed versions,** kept until the loop ends: the draft,
  `c351401b729e20dd3bc70292eee09e54b287f9e3558d8dadb0f7e0fe39de0eaf`, and these notes,
  `b5a39bd80687e133a577c23f8940689862755156c00afd8a2398cd70a85236f3`.
- **Result:** 7 findings, all verified at source, none refuted: 2 critical, 4 major and 1 minor, at the reviewer's
  grades. Both critical findings sit in the word's binding: what a word covers once the head moves, and what ends it
  when more than one writer holds the log. Round 2's four cut-backs held.
- **Status:** dispositions approved, seven fixes, and the pass is recorded. The loop ended as re-entered: the word's
  binding (F1, F2, F3) and the switch (F5) return to shaping, and F4, F6 and F7 fold with the rewrite that follows it.
  Nothing is folded yet. A fresh loop takes these findings as its context.

Approved dispositions:

| Finding | Grade    | Cause            | What it found                                                                            | Proposed fix                                                                           |
| ------- | -------- | ---------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| F1      | critical | `word-covers`    | under rebase a carried word can release a landing the comparison called the same         | shaping: bind a word to its exact head, or keep the carry outside rebase               |
| F2      | critical | `word-ending`    | two clones' endings can both name an old word and leave a new one standing               | shaping: a word names the endings it has read, or two stated limits                    |
| F3      | major    | `word-ending`    | between an answer and its word there is no word for an ending to name                    | settled with F2                                                                        |
| F4      | major    | `review-records` | review's closure does not read the receipts that settle a hosted response                | one reader, `reviewOutcomeIsSettled`, for the review condition and a findings-ask word |
| F5      | major    | `hold`           | no setting is both project-wide and changeable without a merge                           | shaping: a personal switch, or a project switch in stored state                        |
| F6      | major    | `eligibility`    | two readers of changed paths differ on a copied file; the offer's count has two readings | say which paths count; the offer is an estimate and decides nothing                    |
| F7      | minor    | none             | the author-check count of 28 predates a merge on the evening of the 29th                 | correct it to 29                                                                       |

Measured for those choices. All 37 replayed merges that pass merged at the head their last word names, with no base
merge on the branch after it; the base had moved in 20 of them, which this repository's host allows, since it does not
require a current branch. In a scratch repository, a merge and a squash land the composed tree for both heads of the
reviewer's case and a rebase of the later head does not. Both path readers give the same path set on all 70 replayed
merges, and none holds a copy. The replay's own path verdict was wrong for one merge, pull request 1586, whose file list
from the host stops at 100 of 172 files: it touches a named path as well as exceeding the size, so the paths stop 24 and
size 2 more, and the total of 37 is unchanged. An Errand's merge reads review's closure alone, so today's merge ask also
goes ahead while a hosted response awaits its receipts.

### Draft review, loop 3, pass 1 of 2 (2026-12-30)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `0ca379f33e`, the base branch's tip. It is
  given the rewritten draft, its upstream chain as it stands today (the specification, the cohort record, the drafts of
  `merge-confirmation` and `merge-approval-carry` with that unit's inbound entries, and the project inbox), and loop 2's
  four reports as the ended loop's findings, without the versions they read or what was done about them. These notes are
  not given to it.
- **Kept files,** in the same folder: the prompt, `9aa28b58a38adb543117aea2d388e57eecef8f82522bfbc0fd15e7a3fb9ddc9c.md`.
- **Reviewed versions,** kept until the loop ends: the draft,
  `0155b2489fa84a01bb7f15b1859c7cfd9d309ea315c0e41237a418b80469a5d9`, and these notes as they stood at the launch.
- **Before the launch,** three corrections came from `autonomy-levels`' check of the shared contract: a log that shows a
  grant takes no ending, since that unit records every ask of a granted run itself; whether the second step also takes
  this step's setting is left to that unit, since its ceiling allows grants by default; and a word must fit the log's
  limit on an entry, which is a line under For the spec.
- **Kept report,** in the same folder: `1c90bd923e20858f9060a6b9d48595a3231a2ceaf272ec56c1ea6e070d792135.md`.
- **Result:** 8 findings, all verified at source, none refuted: 1 critical, 6 major and 1 minor, at the reviewer's
  grades. The critical one is a word that stands past a question still open in a second session, which loop 2's pass 2
  also raised by another order of events. Two more are places where the log as read may not be the whole log, three are
  conditions that leave a result or a default unstated, one is the close entry's promise, and one is an ADR
  disposition's reason.
- **Status:** dispositions approved, eight fixes, and folded. A check of the fixes is next, then pass 2.
- **Corrections made while grounding the fixes:** the review condition names the closure's verdict by its `blockers`,
  which an Errand merge reads today, and its `codeBar`, the complete pass it credits, and says that a critical or major
  finding in that pass does not fail the condition where review's terms close on clean reads of the fixes; an Errand
  given a word or shown an ask in two clones is offered no further word; § Planning Continuity, § Scope Boundary, the
  decision record's list and the inbound table's pointer follow the fixes; and what the draft rests on says the replay's
  path list is this project's own.

Approved dispositions:

| Finding | Grade | Cause          | What it found                                                                       | Fix                                                         |
| ------- | ----- | -------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| F1      | major | `word-ending`  | a withdrawal published after the merge command's fetch is not seen                  | narrow the claim to the fetch; name the window as a limit   |
| F2      | minor | `word-witness` | the word names no pull request                                                      | say it names the branch and the base branch, and no request |
| F3      | major | `word-ending`  | the scope says a fix with no ask ends the word, and the comparison reads net effect | restate both sentences on net effect                        |
| F4      | major | `word-ending`  | a retry may go on from a record that a later ending should bar                      | an attempt's record ends nothing; every run checks afresh   |
| F5      | major | `word-witness` | a findings answer with no fix releases no commit to name                            | the word names the head the ask was about                   |
| F6      | major | none           | the upstream spec still takes a merge ahead only from the change gate               | name D2.7, D3.11 and § Prerequisites in the amendment       |
| F7      | major | none           | the Success Signal asks the replay for an overlap verdict it cannot give            | reword the third line, as charter text                      |
| F8      | major | none           | sync scans every archived entry once for each folder                                | state the cost rule; the build's test decides the list      |
| F9      | minor | none           | size has two measures in the code                                                   | one line under For the spec                                 |
| F10     | major | none           | no rule for a head whose checks never report                                        | every condition passes only on positive evidence            |
| F11     | major | none           | the overlap read cannot name parked work                                            | cut the promise                                             |
| F12     | minor | none           | no reason given for a `none` disposition                                            | add the reason                                              |

### Fix check, round 1 since loop 2's pass 1 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `dc14860f0f`, given both versions of the
  draft and the account of the change, with no session files loaded. The notes were outside it, as they were outside the
  pass.
- **Kept files,** in the same folder: the prompt, `6fe6122eb913a1c212dae8ef4d45c78f7459100ff57deeb325eab0ac8ed25bfc.md`,
  and the report, `62a9db6ab746c97c855b3e5fd22274bd4f53369785bb2aa4e16c14d81b725f9d.md`.
- **Checked versions,** kept until the loop ends: the draft,
  `1948d89516840d389e73cc65c31b9d521fe892dceb68565b418c83b2ac3e0a2f`, and these notes,
  `12b76cedd960ddc34f1b6d3b8d3850440813463cd34f8714f6a5ecf3c1bcbd09`.
- **Result:** 8 findings, all verified at source, none refuted: 7 major and 1 minor, at the reviewer's grades. Each
  major is a gap in one of the pass's repairs or a place a repaired rule did not reach.
- **Status:** the dispositions are approved, every one a fix: seven local corrections, and F4's as new design, with the
  merge's record settled here as the act entry `autonomy-levels` defines and no return to shaping. The fixes are folded.

Approved dispositions:

| Finding | Grade | Of pass finding | What it found                                                                                            | Fix                                                                                         |
| ------- | ----- | --------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| F1      | major | F5              | a hosted findings answer with no fix writes no performance record                                        | state the rule; which record shows it on each path goes under For the spec                  |
| F2      | major | F10             | green can come from optional runs where no check is required; a required check with no report is pending | two reads: the host requires a check, and every required check passed                       |
| F3      | major | F2              | the cited resolver stops on an open and a closed request; a change gate can follow publication           | cut the claim; finding the request stays as today                                           |
| F4      | major | F4              | after a retry or a merge on the host, nothing says which admission entry landed                          | the record is upstream's act entry and close; this unit's type covers a word and its ending |
| F5      | major | none            | the second step inherits the condition that the log shows no grant                                       | name the rule: conditions that read a word are the first step's                             |
| F6      | major | F8              | the cost text names one caller of the archive folder read                                                | name the function; cut the count of known cases                                             |
| F7      | major | F9              | the size measure names no base endpoint, and it decides eligibility                                      | one sentence in the conditions: against the merge base, renames detected                    |
| F8      | minor | F1              | admitting through the shared store would shorten the window, not close it                                | cut the sentence                                                                            |

The replay's 37 stands with a word written at the head an answer left: the five merges an ask sends back are pull
requests 1451, 1472, 1516, 1528 and 1560.

### Fix check, round 2 since loop 2's pass 1 (2026-12-29)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `dc14860f0f`, given the draft as round 1
  checked it, the draft as its repairs left it, and the account of the change, with no session files loaded.
- **Kept files,** in the same folder: the prompt, `97e3bdf41747566b51b8a1ac1e097126b1c25b54386ada681d0d238228f63f22.md`,
  and the report, `71c93ecf82787d1f7c7ef5501d49f77211b0e4403738d81500a93e372c5c5362.md`.
- **Checked versions,** kept until the loop ends: the draft,
  `dcf902cfe1be60af61fcd499fa43560f23db89871076a6f40855631fdee2a9fa`, and these notes,
  `fded4fbd28fa0c0b4133cb687f44789daf7f6e8ea6aefebd1d06e7bc052d3c56`.
- **Result:** 5 findings, all verified at source, none refuted: 4 major and 1 minor, at the reviewer's grades. Three
  causes have each drawn a material finding in three looks running (the size measure, which request merges, and the list
  of what the upstream spec must change), and the merge's record has needed design three times. The repairs to the
  findings-ask rule, the checks condition, the cost rule and the withdrawal limit held.
- **Status:** the dispositions are approved, every one a fix: F1's as new design, a stated limit, and four local
  corrections. The four places are settled here with no return to shaping, and the halt on an entry a build does not
  know is added. The fixes are folded as a net cut, from 31,331 to 30,938 bytes. The rounds end here, at the recurrence
  stop, and the review's second pass is approved and follows, on a clone at the base branch's tip, `007d0d8893`. Nothing
  the draft cites changed between that tip and `dc14860f0f`.

Approved dispositions:

| Finding | Grade | Of round 1 finding | What it found                                                                             | Fix                                                                                              |
| ------- | ----- | ------------------ | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| F1      | major | F4                 | the draft cannot say what its record proves after a retry or a merge on the host          | a stated limit: the close names the landing and every act entry for it, and attributes none      |
| F2      | major | F3                 | the request is identified in three places that disagree beside a closed request           | state the outcome: the word changes nothing there, and where it fails nothing merges on the word |
| F3      | major | F2, F5             | the upstream spec's own list of conditions is older than the draft's                      | name the rule; the items go in the inbound entry                                                 |
| F4      | major | F7                 | the described count leaves two readings of a copy, and cannot run at an uncommitted offer | the measure is what `resolveChangeStats` returns against the merge base                          |
| F5      | minor | F4                 | which unit builds the shared entries sits under For the spec                              | move it into the body                                                                            |

Also approved, outside any finding: the merge command halts on a log entry its build does not know, which closes a gap
the session of `autonomy-levels` found between the two units' landings. And today's merge path, which does not recognize
a landing when a closed request sits beside the merged one, is captured as project inbox entry `14115948`.

### Draft review, loop 2, pass 2 of 2 (2026-12-30)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `007d0d8893`, the base branch's tip, with no
  session files loaded. It was given the draft, its upstream chain as it stood that morning, the project inbox, the
  three earlier reports of this loop and the account of their fixes. It could not read the live inbound list or the
  replay's raw records from that clone.
- **Kept files,** in the same folder: the prompt, `482c186d5aff3d7575d544cc6685eaa358f91011fb6280ccd4db810a73deeff3.md`,
  and the report, `c53b89199d7bc743dbc9d9d4d0767629a486a7426e691a7d85200bc937a4a638.md`.
- **Reviewed versions,** kept until the loop ends: the draft,
  `c351401b729e20dd3bc70292eee09e54b287f9e3558d8dadb0f7e0fe39de0eaf`, and these notes,
  `b5a39bd80687e133a577c23f8940689862755156c00afd8a2398cd70a85236f3`.
- **Result:** 7 findings, all verified at source, none refuted: 2 critical, 4 major and 1 minor, at the reviewer's
  grades. Both critical findings sit in the word's binding: what a word covers once the head moves, and what ends it
  when more than one writer holds the log. Round 2's four cut-backs held.
- **Status:** dispositions approved, seven fixes, and the pass is recorded. The loop ended as re-entered: the word's
  binding (F1, F2, F3) and the switch (F5) return to shaping, and F4, F6 and F7 fold with the rewrite that follows it.
  Nothing is folded yet. A fresh loop takes these findings as its context.

Approved dispositions:

| Finding | Grade    | Cause            | What it found                                                                            | Proposed fix                                                                           |
| ------- | -------- | ---------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| F1      | critical | `word-covers`    | under rebase a carried word can release a landing the comparison called the same         | shaping: bind a word to its exact head, or keep the carry outside rebase               |
| F2      | critical | `word-ending`    | two clones' endings can both name an old word and leave a new one standing               | shaping: a word names the endings it has read, or two stated limits                    |
| F3      | major    | `word-ending`    | between an answer and its word there is no word for an ending to name                    | settled with F2                                                                        |
| F4      | major    | `review-records` | review's closure does not read the receipts that settle a hosted response                | one reader, `reviewOutcomeIsSettled`, for the review condition and a findings-ask word |
| F5      | major    | `hold`           | no setting is both project-wide and changeable without a merge                           | shaping: a personal switch, or a project switch in stored state                        |
| F6      | major    | `eligibility`    | two readers of changed paths differ on a copied file; the offer's count has two readings | say which paths count; the offer is an estimate and decides nothing                    |
| F7      | minor    | none             | the author-check count of 28 predates a merge on the evening of the 29th                 | correct it to 29                                                                       |

Measured for those choices. All 37 replayed merges that pass merged at the head their last word names, with no base
merge on the branch after it; the base had moved in 20 of them, which this repository's host allows, since it does not
require a current branch. In a scratch repository, a merge and a squash land the composed tree for both heads of the
reviewer's case and a rebase of the later head does not. Both path readers give the same path set on all 70 replayed
merges, and none holds a copy. The replay's own path verdict was wrong for one merge, pull request 1586, whose file list
from the host stops at 100 of 172 files: it touches a named path as well as exceeding the size, so the paths stop 24 and
size 2 more, and the total of 37 is unchanged. An Errand's merge reads review's closure alone, so today's merge ask also
goes ahead while a hosted response awaits its receipts.

### Draft review, loop 3, pass 1 of 2 (2026-12-30)

- **Reviewer:** independent, a fresh headless run on a disposable clone at `0ca379f33e`, the base branch's tip. It is
  given the rewritten draft, its upstream chain as it stands today (the specification, the cohort record, the drafts of
  `merge-confirmation` and `merge-approval-carry` with that unit's inbound entries, and the project inbox), and loop 2's
  four reports as the ended loop's findings, without the versions they read or what was done about them. These notes are
  not given to it.
- **Kept files,** in the same folder: the prompt, `9aa28b58a38adb543117aea2d388e57eecef8f82522bfbc0fd15e7a3fb9ddc9c.md`.
- **Reviewed versions,** kept until the loop ends: the draft,
  `0155b2489fa84a01bb7f15b1859c7cfd9d309ea315c0e41237a418b80469a5d9`, and these notes as they stood at the launch.
- **Before the launch,** three corrections came from `autonomy-levels`' check of the shared contract: a log that shows a
  grant takes no ending, since that unit records every ask of a granted run itself; whether the second step also takes
  this step's setting is left to that unit, since its ceiling allows grants by default; and a word must fit the log's
  limit on an entry, which is a line under For the spec.
- **Kept report,** in the same folder: `1c90bd923e20858f9060a6b9d48595a3231a2ceaf272ec56c1ea6e070d792135.md`.
- **Result:** 8 findings, all verified at source, none refuted: 1 critical, 6 major and 1 minor, at the reviewer's
  grades. The critical one is a word that stands past a question still open in a second session, which loop 2's pass 2
  also raised by another order of events. Two more are places where the log as read may not be the whole log, three are
  conditions that leave a result or a default unstated, one is the close entry's promise, and one is an ADR
  disposition's reason.
- **Status:** dispositions approved, eight fixes, and folded. A check of the fixes is next, then pass 2.
- **Corrections made while grounding the fixes:** the review condition names the closure's verdict by its `blockers` and
  `codeBar`, the fields an Errand merge reads today; an Errand given a word or shown an ask in two clones is offered no
  further word; § Planning Continuity, § Scope Boundary and the decision record's list follow the fixes; and what the
  draft rests on says the replay's path list is this project's own.

Approved dispositions:

| Finding | Grade                    | Cause            | What it found                                                | Approved fix                                                                                                            |
| ------- | ------------------------ | ---------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- |
| F1      | major, reported critical | `word-ending`    | a word stands past a question still open in a second session | new design: a word counts in one clone, with the list kept; one clone's two sessions and an unfetched entry stay limits |
| F2      | major                    | `log-read`       | a fetch from a read source reconciles nothing                | new design: the merge goes by the log only on a whole read, and an unreconciled store halts                             |
| F3      | major                    | `log-read`       | an ID drawn twice sets a withdrawal aside as a conflict      | new design: the same rule, and an open conflict halts                                                                   |
| F4      | major                    |                  | a skipped or neutral check passes                            | new design: the host's verdict, and one required check run and succeeded                                                |
| F5      | major                    | `review-records` | the review condition's wording reads two ways                | local correction: name the closure's verdict, with the description under For the spec                                   |
| F6      | major                    |                  | no behaviour for a switch with no path list                  | new design: the step is on only with both, and no list ships                                                            |
| F7      | minor, reported major    |                  | the close cannot list an admission it has not read           | local correction: the close names the landing                                                                           |
| F8      | minor                    |                  | `none` with no qualifying reason                             | local correction: a tactical choice                                                                                     |
