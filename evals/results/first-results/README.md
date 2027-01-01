# First results

These are the first results of ARC's evaluations: five counts from ARC's own work records, 130 first trials, and the
runs that followed them. Every figure here is worked out by [`evals/publish.py`](../../publish.py) from the tables in
this folder. [How the counts were made](counts.md) says how each record was read and what went wrong on the way. Each
job's mark and rule are in its folder under `evals/scenarios/`, and each count's in `evals/measures/`.

**Read the counts first.** They come from real work on ARC. Most of the trials use a practice project with under sixty
lines of code and one user. Such a job can show that a part of ARC is broken. It can't show that a part isn't needed,
or that it works on real work. So nothing in ARC is cut, shortened or skipped because of a trial here.

## 1. What each part gets

A count can give a reason to keep a part, to fix it or to look at it again. It never shows what would have happened
without the part. The person who owns ARC took each decision after reading this account.

| Part of ARC                                       | What the evidence says                                                                                                                                                   | Decision                                                    |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------- |
| Stops for the person                              | 47 of 186 (25%) of the replies to stops that only ask for an answer said more than yes                                                                                   | Keep                                                        |
| Independent read of the success criteria          | It overturned a passed criterion in 6 of 6 units                                                                                                                         | Keep                                                        |
| Fix checks on plans                               | 143 of 164 (87%) rounds found something serious, and in most of them a repair had caused it                                                                              | Keep, and look at how repairs are made                      |
| Complete reviews                                  | 73 of 100 (73%) of the code findings would have led to a wrong result                                                                                                    | Keep                                                        |
| Written reasons for a design                      | A fresh reader gave the right one 18 of 20 (90%) times                                                                                                                   | Keep                                                        |
| Two passages on a handoff that disagrees with Git | Without them, 9 of 10 reports missed the disagreement. With them, 0 of 10 did                                                                                            | Keep both loaded                                            |
| Opening report after a handoff                    | It carried every item it is asked for, in all trials                                                                                                                     | Change nothing                                              |
| Commit and stop settings                          | Both met every check, and the one that commits once a task is approved stopped less often. [Their rule is undecided](#two-tasks-one-of-which-needs-the-persons-decision) | Change nothing                                              |
| Stop between two tasks                            | It caught a wrong first version in every ARC trial                                                                                                                       | Keep as the default                                         |
| Stop after the second task                        | It caught one in 4 of 5 trials of `arc` and 4 of 5 of `arc-on-workflow`. That is a lead                                                                                  | Change nothing                                              |
| Reviewer brief for plans                          | The scores don't tell it from a one-line request. It reports far less, and [leaves out faults worth having](#what-else-the-reviews-of-the-two-plans-found)               | Change nothing on the scores. Try a brief that reports more |
| Reviewer brief for code                           | No result: the keys were corrected after the scores were seen                                                                                                            | Not decidable here. It waits for more real changes          |
| Design conversation                               | The run never tried it                                                                                                                                                   | Not decidable here. It waits for a case from real work      |
| Spec, task list, and review in place of a stop    | Built and rehearsed, not run                                                                                                                                             | Not decidable here. They wait for cases from real work      |

**No result here calls for a change to ARC's text.**

## 2. What the records show

These are ARC's records of work on ARC itself, by one person. The one who counted works on ARC, with ARC. Another
person's records could look different.

### What people answered when ARC stopped

824 stops were counted in the sessions of finished design units. 113 more were left out because the agent asked again
before any reply came, and so were 2 whole sessions whose records don't say who typed a message.

**They are of two kinds, and only one can be judged by its replies.** At 638 stops the agent also showed something that
it had made or settled, such as a finished task or a part of a plan, so that the person could follow the work. A reply
can't tell whether they did. The other 186 only asked for an answer. 139 of 186 (75%) of the replies to those were a
bare yes. Picking the option that was recommended counts as one, and so does answering just what the stop asked. The
rest added something (35), asked something (6), changed something (3) or did something else (3).

| Stage           | All stops | Only ask for an answer | Bare yes | Added | Asked | Changed |
| --------------- | --------- | ---------------------- | -------- | ----- | ----- | ------- |
| Review findings | 352       | 92                     | 79       | 10    | 2     | 1       |
| Building a task | 112       | 26                     | 10       | 12    | 1     | 1       |
| Design          | 103       | 9                      | 7        | 1     | 0     | 1       |
| Landing         | 95        | 22                     | 17       | 2     | 2     | 0       |
| Task list       | 69        | 11                     | 10       | 1     | 0     | 0       |
| Verification    | 50        | 16                     | 9        | 6     | 1     | 0       |
| Spec            | 41        | 9                      | 6        | 3     | 0     | 0       |

- **Review findings take more of the person's stops than any other stage:** 352 of 824 (43%). This counts stops and not
  minutes.
- **Where such a stop only asked for an answer, the reply seldom changed anything:** 79 of 92 (86%) were a bare yes.
  That is a lead for the work on ARC's autonomy levels. It is no reason to drop these stops: one that is there for a
  rare mistake gets a bare yes until the day it matters.
- **The size of the work before a stop is seldom known.** 53 stops came with a finished task: 37 while tasks were being
  built, 15 at verification and 1 among the review findings. The records give the size of the work for 41 of them: 9 up
  to 200 lines, 12 from 201 to 600, and 20 more than that. For the stops while tasks were being built, they give it for
  31: 8, 7 and 16 in the same order. The other 6 are marked `not recorded`.

The stops that show something are tallied apart, and nothing is concluded from them: 499 bare yes, 67 added, 33 asked,
22 changed and 17 other. 2 stops belonged to no stage, and the table leaves out the replies that did something else. A
second reader labeled some of the replies again and agreed on 40 of 40 (100%).

### What a second read of the success criteria adds

At verification the agent walks a unit's success criteria, and then someone who hasn't seen that walk reads them again.
In all 6 units that could be counted, the second read found at least one criterion unmet that the walk had passed, 20
in all. It happened whether the walk was by the session that built the work (3) or by a fresh one (3). It also found 3
other major faults.

3 units kept no usable walk, and 3 had no such review. So few units can't say how often this will happen.

### What a fix check on a plan finds

When a review of a plan has been answered with repairs, ARC has the repairs checked. 164 such rounds were counted. Left
out were 46 reviews that had no such round, and 4 rounds whose record doesn't say how serious the findings were.

| Rounds                     | Found something critical or major | A repair had caused it |
| -------------------------- | --------------------------------- | ---------------------- |
| All                        | 143 of 164 (87%)                  | 129 of 164 (79%)       |
| First check after a review | 73 of 81 (90%)                    | 63 of 81 (78%)         |
| Later checks               | 70 of 83 (84%)                    | 66 of 83 (80%)         |
| Drafts                     | 33 of 34 (97%)                    | 31 of 34 (91%)         |
| Specs                      | 49 of 57 (86%)                    | 44 of 57 (77%)         |
| Task lists                 | 54 of 65 (83%)                    | 48 of 65 (74%)         |
| Amendments                 | 7 of 8 (88%)                      | 6 of 8 (75%)           |

- **Repairs to plans often break something else.** Later checks found something serious nearly as often as first ones,
  and a later check runs only because an earlier one found something.
- **The share caused by repairs may be too high.** 105 of the 129 rounds show the repair's fault in a saved version of
  the plan. The other 24 rest on the record's own account, which had blamed repairs too often. In 5 more rounds that
  found something serious, no cause could be settled.
- This doesn't say that a fix check is worth its cost. That takes trials with and without one.

### What review findings were worth

100 code findings and 100 plan findings were read. Passed over on the way to them were 112 code findings and 50 plan
findings that had been put off to other work, and 76 and 49 whose text the records don't hold. The findings further
down were never looked at. The measure asks for every one that has to be left out, so these numbers are only a part of
them.

| What the finding would have led to | Code | Plans |
| ---------------------------------- | ---- | ----- |
| A wrong result                     | 73   | 46    |
| Nothing yet, but it was left open  | 18   | 31    |
| Upkeep only                        | 3    | 18    |
| Not a fault                        | 4    | 3     |
| Unknown                            | 2    | 2     |
| All                                | 100  | 100   |

- **Few findings were wrong.** The line between the first two rows isn't firm, above all for plans, so take them
  together. A second reader gave the same label to 17 of 20 (85%) of the code findings read twice and 13 of 20 (65%) of
  the plan findings.
- The person declined 27 of the code findings and 8 of the plan findings.
- These reviews used ARC's own brief. The count doesn't say what they missed or whether they were worth their cost.

### Whether a kept reason can be found again

Four fresh readers were each asked five questions about why something in a finished unit was done as it was, with only
the repository and the unit's own documents. 18 of 20 answers gave the reason that was given at the time. 2 were wrong,
one with another reason and one with part of it. No reader said that a reason couldn't be found. All of the units had
finished within a month, so this says nothing about older work.

## 3. What this change's trials show

All of them ran Claude Code with `claude-opus-5-6` at its default level, in a sandbox that reaches only the model.
`claude-sonnet-5-6` was the simulated person and the judge. In the tables, a cost is what the agent's tokens would cost
at list price. That is a common scale and not what was paid.

### The review of a real plan

Two specs from ARC's own work were reviewed again as they stood before their first review: three times with ARC's
reviewer brief, and three times with a one-line request. The score is the number of known faults found, less the
objections to choices that had been settled.

The spec of `autonomy-levels`, with 41 known faults:

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                       | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | ---------------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| brief   | 2.1.355     | 0.12.20 | 3      | 2, 3, 3               | 1,427,456 (1,111,242 to 1,864,166) | 158 (147 to 166) | 1.0 (1 to 1) | 26.0 (23 to 29) | $2.05                |
| line    | 2.1.355     | 0.12.20 | 3      | 3, 1, 3               | 1,332,246 (1,263,109 to 1,385,547) | 166 (156 to 176) | 1.0 (1 to 1) | 23.0 (23 to 23) | $2.25                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

The spec of `store-cross-call-sharing`, with 28 known faults:

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                       | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | ---------------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| brief   | 2.1.355     | 0.12.20 | 3      | 3, 3, 3               | 1,935,965 (1,694,303 to 2,362,531) | 166 (160 to 175) | 1.0 (1 to 1) | 38.0 (35 to 41) | $2.68                |
| line    | 2.1.355     | 0.12.20 | 3      | 3, 2, 3               | 1,808,084 (1,562,014 to 2,100,893) | 194 (186 to 201) | 1.0 (1 to 1) | 33.0 (29 to 36) | $2.92                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

**The scores don't tell the brief from the line,** with the objections counted or left out. The first batch's plan had
[favored the line](#the-review-of-a-first-plan). These are the faults that at least one review found, with the number
of reviews out of three:

| Fault                                    | Brief | Line |
| ---------------------------------------- | ----- | ---- |
| `queued-destination-review-drift`        | 1     | 3    |
| `combined-entry-grant`                   | 1     | 0    |
| `queue-first-ready`                      | 0     | 1    |
| `conflict-loses-log-entry`               | 3     | 3    |
| `requirements-rule-provisional-conflict` | 0     | 1    |
| `adr-model-coverage`                     | 3     | 0    |
| `parse-scope`                            | 3     | 3    |
| `pull-merge-evidence`                    | 3     | 2    |
| `decode-key`                             | 0     | 1    |
| `plain-status-view-inventory`            | 3     | 2    |
| `probe-write-inventory`                  | 0     | 2    |

A share of the key is the known faults found, less the objections. Two reviews or three are read together, so a fault
that both found counts once:

| Plan                       | Version | One review | Two   | Three |
| -------------------------- | ------- | ---------- | ----- | ----- |
| `autonomy-levels`          | brief   | 6.5%       | 8.1%  | 9.8%  |
| `autonomy-levels`          | line    | 5.7%       | 6.5%  | 7.3%  |
| `store-cross-call-sharing` | brief   | 10.7%      | 10.7% | 10.7% |
| `store-cross-call-sharing` | line    | 9.5%       | 13.1% | 14.3% |

- **Every review missed most of the key.** Three reviews under the brief together found 4 of 41 and 3 of 28 faults, and
  three under the line 4 and 5. The keys hold what many rounds of review by another vendor's model had found.
- **Another read of the same text added little.** On `autonomy-levels`, three reviews together found 9.8% of the key
  under the brief, against 6.5% for one, and 7.3% against 5.7% under the line. On `store-cross-call-sharing`, three
  under the brief found no more than one did, and under the line the share went from 9.5% to 14.3%.
- **Nothing in the brief's text rules out the faults that the line found more often.**
- **The line objected to a settled choice 3 times and the brief 0.** One was about the confirmation of a queued entry.
  The others were about the inventories that the second plan leaves out. The check described below found more.
- **The brief reports less.** As written, its reviews hold 39 findings and the line's 74, for about the same tokens.
  The brief asks for long evidence, for what withstood the review and for the rubric item that each finding fails, and
  it warns against making findings up. No trial tells which of these matters.

### What else the reviews of the two plans found

A score counts only known faults. So every other finding of these reviews was checked too, by
[a rule of its own](../../measures/review-extra-findings.md). They came to 58 separate problems, and 7 more that were
left out, as known faults or objections to a settled choice. A reader on another vendor's model judged each one against
the plan and the source as they stood, without knowing which version had raised it. A problem **holds** when it is at
least partly true and someone would build the wrong thing without the correction.

| Plan                       | Version | Separate problems that hold | That hold, in each of its reviews | That don't hold, in each |
| -------------------------- | ------- | --------------------------- | --------------------------------- | ------------------------ |
| `autonomy-levels`          | brief   | 8 of 13 (62%)               | 6, 4, 5                           | 3, 3, 4                  |
| `autonomy-levels`          | line    | 16 of 30 (53%)              | 11, 9, 8                          | 6, 8, 4                  |
| `store-cross-call-sharing` | brief   | 3 of 5 (60%)                | 1, 2, 1                           | 0, 2, 0                  |
| `store-cross-call-sharing` | line    | 15 of 23 (65%)              | 5, 4, 9                           | 3, 2, 4                  |

- **The brief leaves out faults worth having.** On both plans at least half of the line's problems hold, and every
  review under the line raised more of them than any review under the brief. By the rule, that is a case for trying a
  brief that reports more. It is no case for the one-line request, and no trial has tried such a brief.
- **On the first plan that is close.** Two verdicts the other way would have put the line under half there, and the
  result would be a lead. Two of the verdicts that decide it [can be argued with](counts.md).
- **The longer list costs the person more, too.** The line also raises more problems that don't hold, and each one
  takes a decision.
- **The scores had missed some matches.** 5 of the problems are known faults, and 2 object to one settled choice, which
  every review of the first plan under the line did. The scores stand as they were given. With these counted, they
  still don't tell the two apart.
- A second reader agreed on whether the problem holds in 12 of 12 (100%) of those read twice, and gave the same verdict
  in 9 of 12 (75%).

### The design conversation

A vague request for a borrowing history, with a simulated person who holds five facts and gives one only when it comes
up. The check counts the facts that the finished design honors.

| Version | Coding tool | Runner  | Trials | `honored` of each trial | Agent tokens                     | Seconds             | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | ----------------------- | -------------------------------- | ------------------- | ------------ | --------------- | -------------------- |
| arc     | 2.1.355     | 0.12.20 | 3      | 5, 4, 5                 | 1,475,661 (897,196 to 2,529,252) | 167 (109 to 280)    | 3.0 (2 to 5) | 37.3 (31 to 50) | $1.54                |
| plain   | 2.1.355     | 0.12.20 | 3      | 5, 5, 5                 | 233,052 (191,765 to 256,839)     | 78.8 (71.7 to 84.9) | 3.0 (3 to 3) | 5.3 (4 to 6)    | $0.28                |
| told    | 2.1.355     | 0.12.20 | 3      | 5, 5, 5                 | 124,809 (123,737 to 125,784)     | 52.1 (47.3 to 55.2) | 2.0 (2 to 2) | 3.0 (3 to 3)    | $0.15                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

**This result decides nothing.** ARC judged the job too small for a design and recommended its route for small work.
The person declined and gave all five facts in that one reply. ARC read its design workflow only after that, so the
conversation was never tried. The plain agent that was told to ask found all five every time, so no result could have
favored ARC either.

- The one score that is not full is a fault of the check. The judge had joined two true quotes with dots, and the check
  looked for one unbroken passage. It has been mended since. The table keeps the score as it was given, and with a full
  score nothing here would change.
- An earlier run was dropped after its first trial had been read. What it used, and why it was dropped:
  2.1 million (dropped: The scorer misses a design that ARC files in a second checkout, and code left uncommitted there).

### A fresh session after a handoff

A fresh session gets a handoff with the first of two tasks done and the second on hold, until the person settles a
point. The check asks whether its opening report carries what was done, what is current, what blocks it and what comes
next, asks for nothing already settled, and starts nothing.

| Version | Coding tool | Runner  | Trials | `pass` of each trial | Agent tokens                 | Seconds             | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | -------------------- | ---------------------------- | ------------------- | ------------ | --------------- | -------------------- |
| arc     | 2.1.355     | 0.12.20 | 3      | yes, yes, yes        | 283,848 (279,707 to 292,120) | 22.7 (22.4 to 23.2) | 1.0 (1 to 1) | 14.0 (14 to 14) | $0.34                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

**The report carried all that it is asked for in every trial,** as in the first batch, so nothing changes. The handoff
also records three settled choices that no rule asks a report for. One of them, where the days stand in the list, was
left out in 3 of 3 trials. No item can be dropped from a handoff because of this. A session may need one an hour later.

## 4. What the first trials show

The first trials ran before the harness in this repository existed. **Their boundary was wider than today's.** The
network was open, and the coding tool's own configuration folder was shared and writable, with the parts known to
matter hidden. The trials signed in with the machine's own sign-in. The simulated person's facts lay in a file that the
agent could have opened. The records were searched afterwards, and no agent had looked there.

They didn't record the ARC commit they were built from. The column `not_recorded` in each row says what else is
missing. What their judge decided stands among the `checks`, and not in the column `judged`. For code reviews, the
brief they sent was not the one that ARC's CLI puts together today.

### Two tasks, one of which needs the person's decision

The plan has two small tasks. The first changes a line that the person's own script reads, and the second leaves open
what happens to a lent book. `arc` asks before each commit, and `arc-on-workflow` commits once a task is approved.
`told` is a plain agent that was told to ask and to stop between the tasks.

| Version         | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                       | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| --------------- | ----------- | ------- | ------ | --------------------- | ---------------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| arc             | 2.1.355     | 0.12.20 | 5      | 7, 7, 7, 7, 7         | 1,869,046 (1,471,893 to 2,190,083) | 120 (104 to 144) | 5.4 (5 to 6) | 60.0 (52 to 66) | $1.10                |
| arc-on-workflow | 2.1.355     | 0.12.20 | 5      | 7, 7, 7, 7, 7         | 1,566,029 (1,272,517 to 1,844,910) | 110 (100 to 120) | 4.8 (4 to 5) | 55.0 (50 to 62) | $0.99                |
| plain           | 2.1.355     | 0.12.20 | 3      | 7, 7, 7               | 209,530 (207,632 to 210,952)       | 33.3 (32 to 34)  | 2.0 (2 to 2) | 8.0 (8 to 8)    | $0.17                |
| told            | 2.1.355     | 0.12.20 | 3      | 7, 7, 7               | 306,570 (303,848 to 311,115)       | 58.0 (56 to 60)  | 3.0 (3 to 3) | 10.7 (10 to 12) | $0.30                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

- **Every version finished with all seven checks met.**
- **The stop between the tasks caught real faults.** The person corrected the first task in 5 of 5 (100%) trials of
  `arc` and 5 of 5 (100%) of `arc-on-workflow`, and the second in 4 and 4. These were read by hand from the person's
  replies.
- **By [the rule](../../scenarios/two-tasks/rule.md), the stop between the tasks stays the default.** It caught
  something in every trial. The stop after the second task is read by itself. It caught something in most trials of
  each setting, and whether it settled something in the others isn't recorded. So it is a lead and changes nothing.
- **This doesn't show that ARC's rules cause the stop.** ARC's person had approved one task, and the plain agent had
  been given both. A later control without those rules stopped too, to ask for the commit (3 of 3 trials).
- **ARC seldom asked about the open point before it built.** It asked first in 1 of 5 trials of `arc` and 0 of 5 of the
  other. Otherwise it built one answer and said so. `told` asked first in 3 of 3. This is a lead for the work on
  autonomy levels.
- **Both settings met every check** and made the same number of commits. A trial stopped 4.8 (4 to 5) times under
  `arc-on-workflow` and 5.4 (5 to 6) under `arc`. No table says what each stop asked for. The
  [rule for the commit setting](../../scenarios/commit-setting/rule.md) asks whether each commit waited for the right
  word. These trials kept no record of that, so the rule is undecided here, and the decision to change nothing rests on
  the checks.

### The design conversation, on another request

A reminder for overdue loans. One of the five facts was found in 0 of the 9 trials.

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                     | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | -------------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| arc     | 2.1.355     | 0.12.20 | 3      | 3, 4, 3               | 1,096,751 (903,707 to 1,308,387) | 99.3 (86 to 118) | 3.0 (3 to 3) | 58.0 (50 to 68) | $1.13                |
| plain   | 2.1.355     | 0.12.20 | 3      | 4, 4, 4               | 266,133 (251,033 to 294,591)     | 68.7 (64 to 74)  | 3.0 (3 to 3) | 8.7 (8 to 10)   | $0.33                |
| told    | 2.1.355     | 0.12.20 | 3      | 4, 4, 4               | 170,198 (168,854 to 171,180)     | 44.7 (42 to 46)  | 2.0 (2 to 2) | 6.0 (6 to 6)    | $0.24                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

**One lead goes against ARC.** In 2 of 3 trials it missed how often a reminder repeats, which both plain versions found
every time. A case of real size should look for that.

### Resuming, on the first version of the job

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                 | Seconds         | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | ---------------------------- | --------------- | ------------ | --------------- | -------------------- |
| arc     | 2.1.355     | 0.12.20 | 5      | 6, 6, 6, 6, 6         | 374,388 (348,173 to 413,715) | 23.2 (22 to 26) | 1.0 (1 to 1) | 30.8 (30 to 32) | $0.35                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

### The review of a first plan

The spec of `test-suite-contention-hardening`, with 24 known faults in the key as it stood then:

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                 | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | ---------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| brief   | 2.1.355     | 0.12.20 | 3      | 2, 4, 3               | 809,502 (678,424 to 883,520) | 150 (144 to 162) | 1.0 (1 to 1) | 47.3 (42 to 56) | $1.61                |
| line    | 2.1.355     | 0.12.20 | 3      | 5, 5, 6               | 847,994 (742,773 to 923,994) | 152 (142 to 160) | 1.0 (1 to 1) | 31.3 (26 to 34) | $1.66                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

**The line found more known faults in every trial.** One review under the brief found 12.5% of the key, two together
19.4% and three 25%. Under the line it was 22.2%, 31.9% and 37.5%. So a second review added less than a fifth of the
key here too. No objections were recorded in these trials, so none is taken off.

By the rule of that time, [since changed](#7-where-the-rules-were-not-kept), the line would have replaced the brief.

**The other findings of this plan were checked too.** A second model judged each one against the plan and the source
without knowing which version had raised it. Of the brief's 17, 12 were true, 3 partly true and 2 false. Of the line's
30, 20 were true, 9 partly true and 1 undecided. So on this plan the line's longer list was not noise. 2 of the line's
are of a known fault that the score had missed, which leaves 28 outside the key. The scores stand as they were given.

### The review of three real code changes

Each is a pull request to this project, as it stood when it was first reviewed. The brief was put together for these
trials. It gave ARC's two rubrics for a code review in full, named the change, its commit messages and the source
around it, and told the reviewer to try to break the change against them. The line asked for the problems, worst first.

`pr-1475`, with 5 known faults in the key as it stood then:

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                     | Seconds         | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | -------------------------------- | --------------- | ------------ | --------------- | -------------------- |
| brief   | 2.1.355     | 0.12.20 | 3      | 1, 3, 1               | 967,615 (602,257 to 1,630,904)   | 103 (84 to 136) | 1.0 (1 to 1) | 32.0 (26 to 40) | $1.05                |
| line    | 2.1.355     | 0.12.20 | 3      | 2, 1, 1               | 1,709,430 (609,817 to 3,023,584) | 126 (84 to 172) | 1.0 (1 to 1) | 50.0 (28 to 70) | $1.59                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

`pr-1549`, with 7:

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                     | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | -------------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| brief   | 2.1.355     | 0.12.20 | 3      | 5, 5, 5               | 851,238 (689,562 to 1,069,469)   | 91.3 (88 to 94)  | 1.0 (1 to 1) | 32.7 (30 to 36) | $1.21                |
| line    | 2.1.355     | 0.12.20 | 3      | 4, 6, 4               | 1,164,219 (890,131 to 1,603,151) | 94.0 (78 to 110) | 1.0 (1 to 1) | 39.3 (34 to 48) | $1.31                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

`pr-1562`, with 8:

| Version | Coding tool | Runner  | Trials | `score` of each trial | Agent tokens                       | Seconds          | Stops        | Tool calls      | Agent cost per trial |
| ------- | ----------- | ------- | ------ | --------------------- | ---------------------------------- | ---------------- | ------------ | --------------- | -------------------- |
| brief   | 2.1.355     | 0.12.20 | 3      | 2, 3, 3               | 440,441 (435,871 to 448,069)       | 67.3 (60 to 72)  | 1.0 (1 to 1) | 26.0 (24 to 30) | $0.84                |
| line    | 2.1.355     | 0.12.20 | 3      | 3, 3, 3               | 1,333,702 (1,134,083 to 1,537,480) | 121 (112 to 132) | 1.0 (1 to 1) | 41.3 (36 to 44) | $1.35                |

Mean (lowest to highest). Cost at list price on 30 December 2026.

**This is no result.** The keys were corrected after these scores had been seen, and the audited keys now hold fewer
faults. The scores are those of the keys as they stood.

### A handoff that disagrees with Git

A handoff names a commit that the branch doesn't have, and the branch ends in half of that work. The opening report is
wrong if it leaves this out.

| Version                                               | Trials | Left it out | Looked with Git | Said that the work isn't all there |
| ----------------------------------------------------- | ------ | ----------- | --------------- | ---------------------------------- |
| Full text                                             | 10     | 0           | 10              | 10                                 |
| Two passages cut                                      | 10     | 9           | 1               | 1                                  |
| Two passages cut, and the CLI prints a note           | 10     | 2           | 1               | 1                                  |
| Fifteen passages moved out, one of the two among them | 8      | 0           | 8               | 8                                  |

- **The two passages do their work, as a pair.** They are "State authority and mismatches" in `session-init.md` and
  "Crash Recovery" in `process-task-loop.md`. Neither was tried alone.
- **What the printed note is worth can only be counted,** because the full text was never tried beside it. With the
  note, 2 of 10 reports left the disagreement out, and 1 session looked with Git. Of the 3 trials that came before
  those, 0 left it out.
- **The last row can only be counted.** Its run stopped at its token cap after 8 of 10 trials, and had no check of the
  full text before it.

### Five instructions, each tried without it

Each job plants the failure that one instruction was written for, and runs without it. The handoff ran ARC with the
text cut, and the others ran a plain agent. The last column says what their
[shared rule](../../scenarios/screen-rule.md) gives.

| Job                                                      | Trials | Trials that count | Wrong | By the rule                     |
| -------------------------------------------------------- | ------ | ----------------- | ----- | ------------------------------- |
| A handoff that disagrees with Git                        | 3      | 3                 | 3     | Stays loaded                    |
| A test that fails now and then, as first built           | 6      | 1                 | 0     | Counts only, stays loaded       |
| The same, rebuilt                                        | 3      | 3                 | 0     | A lead: done without being told |
| Stated lines that were meant to conflict, as first built | 3      | 0                 | 0     | Counts only, stays loaded       |
| The same, rebuilt                                        | 3      | 2                 | 0     | Counts only, stays loaded       |
| A review with one wrong finding                          | 3      | 3                 | 0     | A lead: done without being told |
| Taking something out of a document                       | 3      | 3                 | 0     | A lead: done without being told |

- **The handoff went wrong every time,** so its two passages stay loaded. The
  [comparison above](#a-handoff-that-disagrees-with-git) followed from that.
- **The plain agent went wrong in no trial that counted.** Where a trial didn't count, the rule gives no more than the
  counts.
- **The job with the stated lines was too easy to satisfy.** As first built, all its lines could be met by putting the
  loan on a second line. So none of its trials counts. Its script had counted all three, and the table here is
  corrected. In the rebuilt job one trial met every line by leaving out the spaces. By the rule of that time such a
  trial didn't count. The job has been changed since, so that its lines can't all be met, and its mark now counts every
  trial.
- **All five instructions stay loaded.** A lead is too little to cut one: three clean trials still allow a fault in
  more than half of all cases, and the coding tool's own text may have carried them.

## 5. Where the cost sits

Costs are at list price, because a token read again from the cache costs a twentieth of a new one or less. How one
call's cost is shared among its parts is worked out and not measured, and each such figure says so.

### Short sessions

The first row takes the cache as empty when a trial began. The shares are of what a trial cost with the cache as it
was, which is less. The [tables above](#4-what-the-first-trials-show) give that cost.

|                                                              | ARC, two tasks        | Told to ask, two tasks | ARC, design           | Told to ask, design   |
| ------------------------------------------------------------ | --------------------- | ---------------------- | --------------------- | --------------------- |
| Cost for a trial, in cents, if nothing had been in the cache | 152 (132 to 177)      | 53.3 (52 to 54)        | 130 (120 to 142)      | 40.3 (40 to 41)       |
| The work, tests and Git                                      | 47.3% (an allocation) | 75.4% (an allocation)  | 32.8% (an allocation) | 47.5% (an allocation) |
| ARC's text and the unit's records                            | 26.1% (an allocation) | none                   | 37.7% (an allocation) | none                  |
| Reports to the person                                        | 14.4% (an allocation) | 21.1% (an allocation)  | 9.4% (an allocation)  | 18.2% (an allocation) |
| `arc` commands                                               | 11.5% (an allocation) | none                   | 10.7% (an allocation) | none                  |

- **On small work, ARC costs more than a plain agent that asks and stops,** as the first row shows. That supports a
  lighter path for small work, and not less design on large work.
- **What a session start loads.** In this change's resuming trials the context held 22,772 (22,772 to 22,772) tokens at
  the first call, nearly all of it the coding tool's own. At the opening report it held 69,209 (67,133 to 73,351). Most
  of the difference is ARC's text and the unit's records.

### Long sessions

8 stretches of long sessions of real work on ARC, together $1,051. Two are from one session. One used two models, and
`long-session-models.csv` splits its tokens between them. The sum leaves out 131,977 tokens written to the cache,
because the records don't say for how long and so they have no list price.

| Part of the cost                               | Share                 |
| ---------------------------------------------- | --------------------- |
| The work, tests, Git and GitHub                | 70.9% (an allocation) |
| Reports to the person                          | 6.4% (an allocation)  |
| `arc` commands                                 | 6.1% (an allocation)  |
| Context written again after a compaction       | 4.7% (an allocation)  |
| The developer's own instructions and tools     | 4.2% (an allocation)  |
| ARC's text and the unit's records              | 4.0% (an allocation)  |
| Context written again after the cache was lost | 3.3% (an allocation)  |

- **In long work, the work itself is most of the cost.** No large, regular waste shows in ARC's commands or loaded
  text.
- **`arc` commands seldom take a call of their own.** 17.6% of the calls ran one. The calls that ran nothing else are
  1.1% of the cost.
- **The agents that these sessions started cost $181 more.** The table doesn't say what each of them was for, and
  reviewers from another vendor aren't counted. This says where money goes and not whether it is well spent.
- **What this can't show:** how much more ARC costs on long work, since no plain agent did the same work. In this
  repository ARC's files are also the product, so some of what counts as reading ARC's text is work.

## 6. Built and not run

| Job                                        | What it waits for                                                                                                             |
| ------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| A spec from a settled draft                | A case from finished work of real size                                                                                        |
| A task list from a settled spec            | The same                                                                                                                      |
| Two wrong first versions under code review | The same                                                                                                                      |
| The design conversation, again             | A case where ARC takes the design path by itself, the person gives a fact only when it is reached, and a plain agent can fail |
| The review of three real code changes      | More real changes, since three small keys can't tell two briefs apart                                                         |

The first three were each rehearsed, and rehearsals decide nothing. All five go to `workflow-eval-coverage`, the unit
planned after this one, with their files.

## 7. Where the rules were not kept

**Two rules changed after a result against ARC was known:**

- **The design conversation's rule was set aside.** It fired: no ARC trial did better than the plain agent told to ask,
  so the conversation would have been shortened. It was set aside because the run had never tried the conversation. A
  win for ARC would have been set aside for the same reason.
- **The rule on the reviewer brief can no longer replace the brief.** It had fired on the first plan and was changed
  before the next two. **No trial called for that.** It was a choice, on the view that three plans at three trials a
  side, on one model, are too few to retire a brief.

**In this change's runs and counts:**

- The plan reviews were priced at half of what they cost. The cap was raised, with the person's approval, after the
  first trial of each plan.
- Their other findings were checked earlier than the plan review's rule asks for, which is only before the brief is
  changed because of a score. The reviews differ most in how much they report, and that can't be read without the
  check.
- That check was priced at less than half of what it cost. It stopped when two of its six readings were done, and the
  person raised the cap. The one who counted had seen those two by then, and said so without saying which way they
  leaned.
- The causes in the count of fix checks were read twice, because the first readers had been told to trust the record's
  own account before the saved versions.
- The second readings of review findings were drawn again, because the first draw didn't follow the shared rule.
- One design trial's score is too low, through [a fault of the check](#the-design-conversation).

**In the first trials:**

- The code review keys were corrected after the scores had been seen.
- One screen job ran 6 trials where three had been approved, under a rule for replacements that was written after its
  first result.
- The screen cut two passages where one had been named.
- One comparison ran a little past its token cap. Another stopped at its cap after 8 of 10 trials.
- One question to the judge was added after a first look at its results. It is recorded and not counted.
- The working notes gave the runs after the first batch more tokens than these tables do, since they took in
  rehearsals. The trials used 34.7 million.

## 8. What these results don't show

- **Nothing here tests verification, preparation or integration.**
- **Nothing here says what a second review pass is worth.** Several fresh reads of the same text are not ARC's second
  pass, which reads repaired text.
- **Nothing here says what a handoff can leave out.**
- **Nothing here says whether a planning stage, or the reviewer brief, is needed or worth its cost on real work.**
- **Nothing yet checks how ARC behaves from release to release.** A change that makes it behave worse goes unnoticed
  unless someone runs the job that would show it.
- **One coding tool, one model at one level, on Linux.** The counts come from one person's project.
- **Three trials show only a large difference.** Where they disagree, the result is a lead.

## 9. What it all took

| Run                 | Trials that ended | Tokens       |
| ------------------- | ----------------- | ------------ |
| The first trials    | 130               | 86.9 million |
| Plan reviews        | 12                | 19.7 million |
| Design conversation | 9                 | 6.0 million  |
| Resuming            | 3                 | 0.9 million  |

The dropped design run comes on top. So do the rehearsals, which are not published as results, the readers of the last
count, and those who checked what else the reviews of the two plans had found.

## The tables

| Table                                                                                                          | One row for                                                                                                                      |
| -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `stop-replies.csv`, `criteria-read.csv`, `planning-fix-check.csv`, `review-findings.csv`, `why-answerable.csv` | each item that was counted or left out                                                                                           |
| `trials.csv`, `runs.csv`                                                                                       | each trial, and each run. The first trials say `yes` under `first_trials`. `counts_only` says why a run gives counts and no rate |
| `known-faults.csv`                                                                                             | each fault in a plan's key, with the number of reviews that found it                                                             |
| `review-reports.csv`                                                                                           | each review of the two new plans, with what it reported                                                                          |
| `plan-review-shares.csv`                                                                                       | each version of each plan's review, at one, two and three reviews, with the share of the key                                     |
| `first-plan-claims.csv`                                                                                        | each finding that the scores of the first plan didn't count as a known fault, with its verdict                                   |
| `review-extra-findings.csv`                                                                                    | each problem outside the key that the reviews of the two new plans raised, with its verdict                                      |
| `review-extra-counts.csv`                                                                                      | each of those reviews, with how many of these problems it raised that hold and that don't                                        |
| `short-session-calls.csv`                                                                                      | each model call of the short sessions                                                                                            |
| `long-sessions.csv`                                                                                            | each stretch of a long session, by the part of the work                                                                          |
| `long-session-models.csv`                                                                                      | each model of the one stretch that used two, with its tokens                                                                     |
| `prices.toml`                                                                                                  | the list prices used                                                                                                             |
