# Spec (`detailed` · `RFC`): autonomy-levels

- **Origin:** [internal]

- **Purpose:** Give each work item one durable autonomy level, owned by the CLI, that names where the agent next stops
  for a person. ARC's stops then scale from a look at every task to a merge-ready hand-off, without the agent judging
  what it may do and without surprising the person. This spec defines the model and builds its first part: the grant
  that records a person's choice, and the level for an Errand.

---

## Introduction / Context

ARC stops for a person at every task, every commit and every merge. That was the right floor while the method was new.
It is now one setting for work that differs: some changes deserve a look at every step, and others deserve one look at
the end. A person who judges one concern low-stakes has no way to say so inside ARC. They can answer each stop with a
short yes, or work outside ARC and lose its records.

A two-day sample of this project's replies shows where the stops fall. Of 53 asks made for Errands, 18 were the commit
of a finished change, 19 were a review round and 16 were a merge. Nearly all were answered with a short yes. For design
units the deferred review ARC already offers covered most of it: 8 of 104 replies approved a task or a phase.

Two earlier runs show what is missing. In the first, a person told a session to carry one Errand through review by
itself. The session still stopped at three review rounds and at the merge, and most of those stops carried no new
decision. Nothing ARC reads recorded what the person had said. In the second, a design unit was reopened for an approved
correction and lost every earlier direction, so each checkpoint asked again. A person's word lived in one session's
memory, and a compaction, a handoff or a reopen ended it.

What is missing is one record of what a person handed over, for one work item, which the CLI consults wherever ARC would
stop.

### Terms

- **The person.** Whoever's approval ARC waits for. Where a record names an owner, this spec says "the Errand's owner".
- **Work item.** A design unit or an Errand.
- **Errand.** One self-evident concern worked without a task plan. Under `branch.protection: full` it has a branch, a
  stored claim and a pull request. Under `partial`, the shipped default, it is a commit straight to the base branch.
- **Autonomy level.** The setting that names where the agent next stops for the person.
- **Autonomy span.** The work between two approval gates. The level sets how far it runs.
- **Approval gate.** The structured stop that closes a span.
- **Design approval, merge approval.** The person's approval of a finished spec, and of the merge-ready change request.
- **Grant.** The stored record of what a person handed over for one work item. In full, an autonomy grant.
- **Act.** Something the agent does that a grant can release: a commit, publication, review spend or a merge.
- **Publication.** Opening the change request, or putting it before reviewers again. A push of the work's own branch is
  not publication: it backs the work up and freezes its history.
- **Boundary.** A point in a workflow where the session asks the CLI whether to continue or stop.
- **Break-out.** A stop that happens at every level, because something reached past what the person approved.
- **Look.** One review activity that returns a result: a complete pass over the change, or a read of a fix or of what a
  moved base changed (A2).
- **Accepted stop.** The person's recorded decision that review of a change ends short of its bar.
- **Merge given ahead.** A person's approval of an Errand's merge, given before its head exists and checked by the CLI
  at the exact head. It has two steps: a merge word, and a merge given with a queue's approval (D3.11).
- **Merge word.** A merge given ahead for one Errand, at one of its own asks and with no grant (A20). It covers one
  exact head. § Prerequisites says what ends it.
- **`determinate`, `judgment`.** Two words for an Errand, and no stored field. A `determinate` Errand has a settled
  approach. A `judgment` Errand has an approach to settle, so its session brings a plan before it builds.

### Prerequisites

Each item is a contract another change ships. This design builds against the contract. An item that has landed says so
(A21), and any other says last what holds until it ships.

- **Review on the head-bound model, with the Errand's landing path in its order**
  (`review-orchestration-right-sizing`). An Errand's review reads its local head before its push, and the change gate
  releases a clean publication. Review answers for an exact head from the looks it credits with coverage. The person's
  accepted stop is stored and survives a moved head, and so is their choice of a complete pass past the ceiling (A15).
  Each review result names the next command. One command opens the Errand's change request, and run again it finds that
  one and never opens a second. It has landed, and this spec and its tasks are checked against that code (A15).
- **A chosen complete pass stored inside the ceiling too** (A15). Where a findings ask offers another complete pass
  inside the ceiling, the approval of its fixes can carry the person's choice (`offeredPass`). Where nothing is fixed,
  the ask names the command that stores the choice (`withCompletePassAuthorization`). Review stores it as it does past
  the ceiling, the next look is that pass, and review decides itself when the choice is used up. It has landed, so a
  review can be launched under a grant (D3.7; A16).
- **The merge given ahead, first step** (`errand-merge-release`; A20, A23). A person gives one Errand's merge ahead at
  one of its own asks: its change gate, a findings ask or the author check's ask. That is a merge word. It covers the
  one head that ask's answer leaves, and ends once the log holds an ending it does not list. An ending is an entry that
  says the person is being asked something, or took the merge back. A merge word counts only in the clone that wrote
  it, and only while every merge word and every ending in the log was written there. A decision record covers the merge
  given ahead in both its steps. D3.11 goes by three things this step ships:
    - **Where it can be offered.** The project has turned the step on in its tracked settings (`merge.given_ahead`),
      where off is the default, and has named the paths it never takes (`merge.given_ahead_excluded_paths`), an empty
      list included. Its size limit (`merge.given_ahead_max_lines`) has a default, and one set to anything but a whole
      number of at least 1 leaves the step off. Review is switched on, the merge method resolves
      (`resolveMergeMethod`), and the base branch requires at least one check. And this clone fetches ARC's state from
      nowhere but the remote it publishes to, or uses no state remote.
    - **What the merge command checks at the exact head.** The step can still be offered there. No file the change
      adds, changes or removes is in a named path, a rename counted at both ends. The size is at most the project's
      limit, counted from the head's merge base with the base branch (`resolveChangeStats`). The settings are read from
      the base branch's copy on the remote. The paths and the limit are as the person was shown them, and the branch
      read is the base branch they approved, since the command fetches the one this checkout's `branch.base` names
      (`readFinalPlan`). The merge method is the one shown (A8), and the host allows the same methods as then. Review
      is switched on, its own answer for a merge at that head holds nothing against it and credits a complete pass, and
      no accepted stop stands in place of one (`readActReviewClosure`). Every check the base branch requires has
      passed, and at least one ran and succeeded. The host's review verdict is clear. The overlap read is complete and
      clean. One function checks all of these for both steps. Its caller gives it what the person was shown: the paths
      and limit, the base branch, the method and the host's policy.
    - **When it halts instead.** Where one of these cannot be read yet, the command halts, names the remedy, and leaves
      the merge given ahead standing. That covers review still open, a required check that has not finished or
      reported, a host, a remote or a copy of the settings that cannot be read, and a log this clone cannot show it
      read whole. A whole read means that this fetch reconciled the log with the remote this clone publishes to, where
      it has one, that no conflict on the log is open, and that this build knows every entry (D2.5). Any other failure
      brings the merge ask.

  Until it lands, D3.11 is not built here. It moves to that change only once that change's spec is amended to carry it,
  with its full rules and success criteria (A23). Before that it stays in this design, unbuilt.
- **An Errand's merge ask after its base merge and its checks** (`host-policy-evidence`; A5). Asked about a merge, `arc
  review resolve` makes the merge command's own decision. A base merge that the change needs, and its checks, then come
  before the ask, and the result carries the base merge's command. Until it lands, the ask comes first, as today: a base
  merge found after it makes a new head, and the person is asked again.
- **An overlap read that can say what it could not see.** The read that `arc errand check` makes has been repaired
  (A25). It covers every owner's work and the design unit a session came from. It reads each path whole, a rename at
  both ends, and lists untracked files whatever Git's own settings say. It answers a missing identity as `unavailable`
  (`runStoreErrandOverlap`, `handleErrandCheck`). It does not yet say that it is complete. It reads one tip for each
  item, where a local branch and its remote copy can differ, and passes over edits that an index mark hides
  (`readHiddenEdits`). A read counts as complete when it shows, for every other in-flight work item, at every tip this
  clone can see for it, a path read that loses nothing, uncommitted work included, all on one observation. In flight
  means that this clone's store holds an active record of it (`deriveStoreInFlight`; A20). Work in the backlog is not
  read, parked work included, and a fetched branch that no record names is neither read nor a failure (`addResidue`).
  So the read shows nothing of work that another machine has not pushed, or whose branch it pushed before the sync that
  publishes its record. A run neither stops nor asks over that work, which meets the change when it next takes in the
  base. The first step of the merge given ahead needs the complete read too, and whichever is built first builds it for
  both.
- **Archive reads bounded to one subject.** No command that the project's cost rule names reads archived records it
  does not need. Six reads that did now take folder metadata and the records they need: a sync that moves a history ref
  (`readSyncHistoryQuarters`), a divergent merge of an archive quarter (`mergeArchiveTree`), a projection refresh after
  a close (`scanEndRefs`), a listing by kind (`listCapturedRecords`), a listing of a saved state
  (`readArchivedListing`), and a full rebuild of the projection, which leaves every finished grant and log unread
  (`listedWorkItemKinds`). They have landed (A25). D2.10 names one more that is known, and its measurement finds any
  other.
- **An always-on commit command** (`interlock-release-refinement`). `arc release commit` and `arc release push` become
  always on, their opt-in goes, and the commit command refuses a commit that waits on a person until the call carries
  their answer. The commit command also reads the grant and logs the commit (D2.4). Until each of the two commands is
  always on, D3.6's interim rule applies to it (A7).

How an Errand starts from an inbox needs nothing more (A22). A start holds its entry to one version, and refuses one
that has changed, moved or is in use (`judgeErrandStartEntry`). D3.5 adds the grant to that start.

## Goals

- Record a person's choice once, in the store, where every session, compaction and handoff finds it.
- Let the CLI compute every continue and stop, so that no session spends judgment on whether it may act.
- Run a granted Errand under full protection from its start to its merge ask, where settings release its commits and
  pushes, with no stop that carries no decision.
- Never surprise the person: every stop names its reason, and nothing they were not shown is handed over.
- Keep today's way of working whole for everyone who gives no grant.
- Settle the model for every level now, so later levels add rows to it and reopen none of it.

## Non-Goals

_Editable in place until activation, then frozen; changes after that append: `Amended YYYY-MM-DD — <delta> — <prompt>`_

- **No level for a design unit.** Every design unit keeps today's stops, deferred review included. The model defines the
  levels, and only the Errand's is built.
- **No grant under `branch.protection: partial`.** An Errand there has no review and no merge ask, so its one ask is the
  person's only look before the change is on the base branch. Most new installs start there and get nothing from the
  Errand level until they choose `full`.
- **No release of a review round that has findings.** Such a look stops for today's dispositions ask, and so does an
  author check that finds something. A grant given under this design does not widen if a later one releases those
  rounds.
- **No level releases the merge.** The merge approval is always the person's own, at the ask or given ahead.
- **No accepted stop, and no pass the review policy does not owe,** comes from a grant. Each stays its own decision.
- **No level changes by itself.** Nothing is promoted because recent stops carried no decision, and a break-out pauses a
  run without lowering its level.
- **No stop the person can name inside a run.** A later design may add named exceptions to the grant (D2.1). Until then
  a person who wants a path left alone withholds the grant or stops the run.
- **No personal default level and no advice on which level to pick.** Both act only on a design unit's level.
- **No configurable list of protected paths.** Break-outs use derived signals until use shows a miss.
- **No ceiling for one kind of contributor.** One project ceiling covers everyone until a need for more is shown.
- **No proof that a person typed a raise.** The record says what is known (D2.8).
- **Nothing about autonomy on a pull request or any other host surface.** Where a target project requires a disclosure,
  `pull-request-format` writes it in that project's form and these records supply the fact.
- **No change to planning's own stops,** nor to grooming and housekeeping. Each stops only where something is left to
  decide, at every level.
- **No hand-over to another executor.** A boundary never returns one.
- **No record that someone read an exact revision.** Approving a span accepts it and says nothing more.
- **No level in the harness's own status line.** ARC shows it at session start, in status and in its reports.
- **No review contract, and no second record of review.** A grant uses review's commands and records as they stand.
- **No change to `docs/`,** which is rewritten as a whole before the first stable release.

## Proposed Design

### What each decision covers

| Decision | Subject                                          |
| -------- | ------------------------------------------------ |
| D1.1     | The levels, and which one this design builds     |
| D1.2     | The kinds of stop, and which a level releases    |
| D1.3     | Break-outs, deviations and provisional decisions |
| D1.4     | Who may change a level                           |
| D1.5     | Settings only restrict, and the project ceiling  |
| D1.6     | The Approval-Gate Invariant                      |
| D1.7     | What never becomes authority                     |
| D2.1     | Three stored records                             |
| D2.2     | What a grant holds                               |
| D2.3     | What suspends a grant, and what ends it          |
| D2.4     | The generation an act runs under                 |
| D2.5     | The autonomy log                                 |
| D2.6     | The verbs                                        |
| D2.7     | What a boundary returns                          |
| D2.8     | The confirmation a raise answers                 |
| D2.9     | Session start, recovery and status               |
| D2.10    | What the records may cost                        |
| D2.11    | Four stated limits                               |
| D3.1     | Two positions for an Errand                      |
| D3.2     | What an Errand's grant covers                    |
| D3.3     | A `judgment` Errand's plan ask                   |
| D3.4     | Approving entries in the queue                   |
| D3.5     | The start                                        |
| D3.6     | Commits and pushes, and the interim              |
| D3.7     | Review and publication                           |
| D3.8     | An undecided point                               |
| D3.9     | Break-outs on the run                            |
| D3.10    | The merge ask                                    |
| D3.11    | A merge given ahead by a queue's approval        |
| D3.12    | How a run ends                                   |
| D4.1     | Vocabulary, and the retired term                 |
| D4.2     | Shipped text that changes                        |
| D4.3     | `PROJECT-PRD`                                    |
| D4.4     | Decision records                                 |
| D4.5     | Delivery boundary                                |

### The model

These decisions hold for every level. The record that supersedes ADR-016 states them (D4.4). Where one governs a level
that is not built here, it binds the design that builds it.

#### D1.1 — A level names where the agent next stops

Each level hands the agent everything the row above it did, and one more kind of stop. So the levels form one ordered
control and not a matrix.

| Level              | Stops for the person at                               | Newly handed to the agent                                |
| ------------------ | ----------------------------------------------------- | -------------------------------------------------------- |
| `task`             | every task                                            | nothing                                                  |
| `phase`            | each phase end                                        | individual tasks                                         |
| `segment`          | each segment end, in a plan that has segments         | phases                                                   |
| `implementation`   | built, verified and read: the first ask review leaves | execution, verification and the reads before publication |
| `merge-ready`      | the merge-ready change request                        | the look's dispositions, publication and later review    |
| `design-delegated` | the finished spec, then the merge-ready request       | design calls inside the design unit, and task generation |
| `hands-off`        | the merge-ready request only                          | writing its own spec without the person's approval       |

- **A level says how closely a person works with the agent, never how far the agent is trusted.** `task` is the default
  and a full way of working: following a change as it takes shape lets a person steer it and learn why it came out as it
  did, which no summary afterwards replaces.
- **Through `merge-ready` the person is the designer.** The last two rows hand over design stops, which no other level
  touches. They are opt-in above the shipped ceiling (D1.5).
- **An Errand has two positions,** since it has no phases and no spec: today's stops, and a run to the merge ask. The
  second is stored as `merge-ready` (D3.1).
- **Every surface shows the consequence with the name,** composed by the CLI: "merge-ready autonomy (next stop: the
  merge ask)".
- **A raise says what it trades.** The person no longer sees each step as it lands, small undecided points are settled
  provisionally and shown at the next stop, and a fact only they hold is caught there, after the commit.

#### D1.2 — Four kinds of stop, and which a level releases

- **Progress stops** say what was done and ask to continue. Through `merge-ready` a level releases these, and only
  these.
- **Design stops** say there is a design call to make. They hold through `merge-ready`. The two rows above it release
  them as well: `design-delegated` those inside the design unit, and `hands-off` also the largest, the design approval.
- **Gate stops** are a red quality gate with no in-scope fix, or an unmet success criterion. They hold at every level.
- **Break-outs** hold at every level (D1.3).

Three things are of no kind a level releases:

- **The merge approval.** A person may give it ahead for an Errand, which is their own decision made early.
- **A confirmation a person owes before a merge.** It records what a person said, and it is asked in the merge ask.
- **A hand-over to a different executor.** It asks nothing.

So the task and workflow interlocks leave ARC's always-stop set and become a level's to release. The integration
interlock never does. Levels count execution's boundaries only: planning, grooming and housekeeping keep stops of their
own, each only where something is left to decide.

A level changes what happens after a break-out candidate is found. It never changes whether one is looked for. A one-off
"your call" on a single decision stays available in conversation at every level: it settles that decision and changes no
level.

#### D1.3 — Break-outs, deviations and provisional decisions

**The CLI supplies signals and the agent classifies them.** A signal is derived from state the CLI reads: a path the
change touched that its plan does not name, or a path another in-flight work item touches. An undeclared path is
completion or expansion. The callsites, tests and migrations a change needs are completion, and anything past that is
expansion and breaks out. A reach with no path behind it, such as a behavior other code relies on, stays the agent's to
notice.

**These break out at every level:**

- anything that reaches outside the work item: other systems, shared contracts, another owner's surface;
- a path another in-flight work item touches;
- an act that is destructive or cannot be undone, unless it is an act a grant may name and this grant names it (D2.2);
- spend beyond what was approved;
- accepting a risk, a carried red gate included;
- at `design-delegated`, anything that would change the approved spec's goals, success criteria or scope.

With no grant, today's rules decide instead. Most of these already stop, and an overlap is advice.

**A deviation is resolved and logged.** It is an ambiguity given a defensible reading, a same-concern cleanup or a small
assumption. The line between a deviation and a stop is the one between implementation and design: latitude in how to
build is logged, and anything that closes off a design alternative or is hard to reverse stops.

**Between the two is the provisional decision.** An undecided point is one the plan and the design leave open, where
nothing settled implies an answer and a user or another work item would see the difference. Above `task` the agent takes
it provisionally when all three hold:

1. it contradicts nothing the person approved;
2. no later work in the span builds on it;
3. undoing it stays inside its own task.

It lands in its own commit, and the next stop's report leads with it: what was undecided, what was chosen and what was
set aside. The person confirms or reverses it there, so the decision stays theirs. A point that fails a test stops. D3.8
restates the tests for an Errand, which has no tasks. The tests bound what a wrong choice costs to one fix, found one
stop later. A second model's agreement does not take the place of a test, since agreement bounds no cost.

**A stall is not a break-out.** A harness permission prompt or a missing tool halts the run and carries no decision. It
is logged, and the raise warns about what it can foresee (D2.8).

#### D1.4 — A person loosens, and anyone tightens

- **Tightening is free.** The person, the agent or the CLI may do it at any time.
- **Loosening takes the person's explicit word.** The agent may recommend a level from the shape of the work, when a
  work item starts or the person asks. It never suggests a raise because recent stops carried no decision, and it never
  raises on its own reading.
- **The confirmed tier.** A raise that hands over publication, review after publication, replies on the host or design
  calls takes a confirmation: the CLI returns text naming what the span then includes, and only an explicit answer to
  that text completes the raise (D2.8). That is `merge-ready`, `design-delegated`, `hands-off` and every Errand grant.
  The tier follows what is handed over and not a level's name. `implementation` is outside it: its reads before
  publication run on review's own terms, which are shown when the level is set and take no confirmation.
- **A grant is asked for and never assumed.** No setting makes one the default. A default a project or a person may
  later set reaches no level in the confirmed tier.
- **A message from another session never loosens anything,** with or without an envelope and whatever it quotes. It may
  only tighten, as "stop" does. `DEV-RULES.ARC` already states this as an invariant.

#### D1.5 — Settings only restrict

The level authorizes, and a setting may only withhold. The effective behavior is the lesser of the two, and it is shown
wherever the level is: "merge-ready autonomy · commits held".

**A setting restricts only where someone chose it.** `arc.commitInterlock` and `arc.pushInterlock` both default to
`manual` (`DEFAULT_COMMIT_INTERLOCK`, `DEFAULT_PUSH_INTERLOCK`). An absent setting is set by no one, so it does not
withhold what a grant releases: the grant is the person's later and more specific word. A chosen `manual` withholds
every commit or push the setting covers (D3.6), and a chosen trigger set withholds whatever it leaves out. Only an
absent setting counts as set by no one. A present value that is invalid or empty resolves today to the default, with the
same source as an absent one (`resolveGitConfigOverride`), and a failed read is an error (`gitConfigGet`). So this rule
reads whether the setting is present, and one that is invalid, empty or unreadable withholds and is named. D3.6 says
when this rule takes effect.

**The project ceiling.** `autonomy.ceiling` in `arc-config.yml` bounds every work item's level. It has two values in
this design, `task` and `merge-ready`, and defaults to `merge-ready`. `task` turns grants off for the project. The key
takes a value for each further level as that level is built, so a project never sets a value that does nothing. The two
hands-off levels stay above the default once they exist. A value the build cannot read allows no grant.

A lowered ceiling is the one change that needs no raise to take effect. It lowers what the level may do and says so.

#### D1.6 — The Approval-Gate Invariant

It succeeds the Review-Increment Invariant in `DEV-RULES.ARC`, whose first paragraph becomes:

```text
**Every autonomy span closes with a structured approval gate, and nothing past the span's boundary proceeds before
it** · `[invariant]`. An autonomy span is the work between two gates, and a person sets how far it runs. With no grant
in force it is one task, one Errand increment, one workflow stage, or a range of tasks whose review the person deferred,
and its gate precedes any commit, wrapped or raw, except a commit the person asked for inside a deferred range. Under an
autonomy grant, the commits inside the span precede its gate, and an act that cannot be undone runs only where the grant
names it. The agent may stop sooner than a grant allows and never later.

An effect that follows uniquely and mechanically from a decision a person approved asks nothing more, with or without a
grant, and the command that makes it records it. Competing valid results, uncertain intent and any semantic choice
still stop, and a setting that withholds commits or pushes still withholds this one.
```

Each command that makes such an effect states which facts prove that it follows.

The paragraph on `arc save` and the release wrapper stays. So does the bounded exception for a provisional integration
candidate, which is no longer called the sole one. Its terms for a base merge stay as they read by then (A5). Where the
merge given ahead has shipped, one sentence joins: a span may close on a merge approval a person gave ahead, under
conditions ARC checks at the exact head.

Two consequences:

- **At `task`, and with no grant, nothing changes:** approval, then commit.
- **A span that changed nothing has nothing for a gate to approve.** It closes on the proof of that, and its report says
  so.

#### D1.7 — What never becomes authority

- **A stage once reached.** Where a work item stood before a reopen, a handoff or a compaction permits nothing. Only the
  grant does.
- **A route a person chose at a checkpoint.** It is kept across re-entry only while the head, the classified paths, the
  outstanding deliverable and the alternatives on offer are all unchanged. Review's own rule for whether a review
  carries past a moved head stands apart from this one.
- **A permissive setting, a branch name, a checkout path or the place a record is stored.** No workflow infers a grant
  from any of them.
- **A sentence the agent wrote.** "Approved by grant" establishes nothing. The command reads the grant.

### The grant and its log

#### D2.1 — Three stored records

| Kind                       | Owner     | Stored at                               | Holds                                          |
| -------------------------- | --------- | --------------------------------------- | ---------------------------------------------- |
| `work-item/autonomy-grant` | work item | `autonomy-grant-<uid>.json`             | what a person handed over for this work item   |
| `work-item/autonomy-log`   | work item | `autonomy-log-<uid>.md`                 | what happened under it (D2.5)                  |
| `personal/autonomy-grant`  | person    | `<person>/autonomy-grants/<entry>.json` | a grant given for a queue entry not yet opened |

- **No checkout lays any of the three as a file,** as none lays the Errand queue, so a level cannot be raised by editing
  one. The CLI shows them (D2.9).
- **The two grants are single-writer records, and the log is a list that merges entry by entry** (`KIND_MECHANISMS`), as
  an Errand's description is (`mergeEntryText`).
- **The first two live with the work item,** under its UID, and archive with it. The third is in the giver's personal
  records, so another person opening the same entry has no grant. It is called an entry grant here, and it also keeps
  the entry's text as approved, so that a later start can show what changed.
- **One log record for each work item,** not one for each entry, so the count of records does not grow with a run.
- **A record this build cannot read whole releases nothing.** Each grant carries a format version. A newer build may
  add a member to one, and an older build that meets it treats the grant as suspended and says to update. So a later
  field, such as stops a person names inside a run, needs no place reserved for it now. The log carries no version of
  its own, since each entry shows by its type and its fields whether a build can read it (D2.5; A19).
- **The kinds are registered in `main` before any build writes one,** as a change of their own. A build without them
  reads the first two as the work item's own companion files (`decodeCompanion`), and reports the third as a path it
  cannot place, so its views go stale until it updates. `review/launch` was registered ahead of its first write in the
  same way.

#### D2.2 — What a grant holds

| Field          | Holds                                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------- |
| `subject`      | the kind of work item, and for an Errand its slug and claim ID                                      |
| `giver`        | the identity that gave it, when, and `relayed`: the session ran the verb on the person's word       |
| `level`        | the level's name; `merge-ready` for an Errand                                                       |
| `acts`         | the acts that cannot be undone and that it hands over: `publish`, `review` and, from D3.11, `merge` |
| `confirmation` | the text the person answered, and its ID                                                            |
| `plan`         | an approved plan's text, or none                                                                    |
| `source`       | the inbox entries it was given for, with the versions approved, or none                             |
| `spanStart`    | the commit the grant's first span started from; none on an entry grant or one a start wrote         |
| `coordinates`  | the terms below whose change suspends it                                                            |
| `id`           | its own ID, which every log entry about it names. Resuming keeps it, and a new raise draws another  |
| `clone`        | the one clone that runs it (D2.3); none on an entry grant                                           |
| `generation`   | the ID of the log entry for its last change (D2.5); none on an entry grant                          |

**What the person's answer covers.** These are its terms, stated here once. The confirmation's text shows every one, its
ID covers every one (D2.8), and a start carries them over from an entry's grant, with the new claim as the work (D3.5).

| Term                                                                                                                                                               | Afterwards                                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| The work: its UID and claim, or the queue entries by ID and version                                                                                                | another claim or entry has no grant                                               |
| Its owner                                                                                                                                                          | a change suspends                                                                 |
| Its concern: an entry's text as approved, or else the claim's stated intent with the entries in its description                                                    | a change suspends, and linking another entry is one                               |
| An approved plan                                                                                                                                                   | what the run is measured against (D3.8, D3.9)                                     |
| The acts                                                                                                                                                           | fixed: a later build adds none                                                    |
| Where it publishes: the repository, the base branch, and the change request once the run has opened one from the Errand's own branch                               | a change suspends                                                                 |
| Who reviews it: the configured sources, and any source the person chose for this Errand (A12)                                                                      | a change to the configured sources suspends, and the choice is not compared (A17) |
| The complete passes it may spend: the pass ceiling as it stood (A2)                                                                                                | a cap: the lower of it and the current setting applies                            |
| The merge's conditions and its method, where the merge is given ahead (A8), and with them the methods the host allows and the project's paths and size limit (A20) | a change brings the merge ask (D3.11)                                             |
| At `design-delegated`, which a later design builds: each spec of the unit, by its digest, once the person has approved it                                          | a change after that suspends                                                      |

- **`acts` is the authority, and `level` is its name.** A later change to what a level means widens no grant already
  given, since each act is listed in the text the person answered.
- **A grant is whole.** No act can be taken out of it, apart from a merge given ahead. A person who wants to hold
  publication chooses a push setting that withholds it, or ends the grant.
- **A grant may name four acts that cannot be undone,** and this design builds the first three: publication; review
  spend, its complete passes inside the cap (A2); the merge of a `determinate` Errand; and replies on the host for the
  dispositions a policy permits. Every other such act stops at every level: deleting a branch other than the Errand's
  own at its close, rewriting pushed history, anything outside the change's own repository and change request, and any
  merge the person has not approved. The reads `implementation` runs before publication are not among the four (D1.4).
- **Commits, a push of the work's own branch and a sync of ARC's state are not in the list.** They are reversible or
  stay mechanics, and D1.5 governs them.
- **A grant binds to an exact claim.** An Errand's binds to its UID and claim ID. A replaced branch ends neither. A
  claim that replaces it inherits nothing, and a grant whose claim ID is not the live record's is no grant.
- **An approved override of a rule is not a level.** It takes no rung, and a later design may add named waivers to this
  record in place of a second mechanism.
- **A grant that came through a start names no starting commit.** Its claim is written before the branch exists, and the
  base may be updated in between. Its first span starts where review starts the Errand's change: at the merge base with
  its base branch, which is fetched first (`observeReviewBaseTip`, `resolveObservedReviewDiffBase`). That holds in any
  clone and after a base merge. Where the fetch fails, the report says so and uses the base this clone last fetched.
- **It binds a claim and not a head.** Commits and approved fixes leave it standing. A review and a merge approval that
  bind an exact head stay exact under it.

#### D2.3 — What suspends a grant, and what ends it

**A changed coordinate suspends it.** The coordinates are the terms D2.2 marks as suspending, and two settings that are
read live: the project ceiling, and `branch.protection`, where anything but `full` suspends (D3.1; A26). Each boundary
and each acting command compares them with what it finds. A change the grant makes itself, such as the change request
it opened, is recorded as its coordinate and is no change.

**A grant that stands but cannot be used holds everything.** That is one that is suspended, in conflict, or unreadable
to this build. It releases nothing, and no act goes around it: each boundary and each acting command stops with the
choice to resume it, replace it or end it. Ending it always works, whatever the protection or any other setting now
says, and the Errand is then at today's stops (D2.7). One this build cannot read takes an updated CLI first.

**Resuming.** Where every coordinate is again as it was, the person's word restores the same grant, and its entry names
the suspension it answers. Where one has changed and stays changed, resuming is a new raise: a new confirmation that
names the change, and nothing else of the grant carries over. Reopening a work item for a correction keeps its level,
since the reopen is itself a stop.

**One clone runs a granted Errand at a time:** the one where the grant was given, or where a start opened the Errand
with it. The grant names it by the ID ARC keeps for an identity in a clone (`getOrCreateMachineId`), which its linked
worktrees share. Under another identity the same clone counts as another one (`machineIdPath`; A20). In any other clone
each acting command and each verb that writes the grant or the log refuses, names the clone that runs it, and offers
the move. Two verbs work anywhere: `show`, and `set task`, which only takes authority away. The one raise `set` takes
there is the move below. From another clone `set task` writes the end to the log alone, and it takes hold where the run
is at that clone's next sync, where both publish to one remote (D2.11).

A run moves in one of two ways:

- **The Errand was left in the first clone** (`arc errand leave`). Resuming it in another writes that clone into the
  grant, in the resume's own batch, which carries no second record today (`transitionStoreErrand`), and the grant goes
  on. An Errand's record, grant and log are in one ref (`refs/arc/work/<uid>`), so a clone that sees the Errand left
  holds the whole log up to then.
- **It was not left, and the person says that the first clone is finished with it.** That is a new raise with its own
  confirmation, which names both clones, since what the first clone has not synced cannot be known. The person asks for
  it as a move, in the clone that takes the run over, and a plain raise there is refused and prints that move. `arc
  errand open` re-enters the Errand there first. The open looks only for a local branch, and otherwise starts a new one
  from the base (`recoverOpenIdentityBranch`). So a branch the first clone pushed is brought down first, as a local
  branch of the same name. A merge given ahead does not carry over. Log entries that arrive later are kept, and a stop
  among them is owed like any other (D2.5).

**An end in the log ends the grant it names,** whichever version of the grant a sync keeps. A merge given ahead and then
taken back stays back (D3.11). A new raise logs the end of the grant it replaces. So nothing brings an ended or a
replaced grant back.

**A sync that finds two versions of a grant** keeps the published one and stores the other beside it
(`reconcileSyncRecords`). A move of the second kind can cause that, and so can two clones that both resumed one left
Errand (D2.11). A new approval or `task` clears the conflict in its own write, as the queue command does for each
conflict its request names (`planSet`; A22). An entry grant in conflict is not used until its entry is approved again.

Nothing else suspends or ends one by itself. A moved head or base is review's and the reconcile's to judge, and one they
cannot settle breaks out (D3.9; A3). A break-out leaves the grant in force and holds the run until it is answered
(D2.5).

#### D2.4 — The generation an act runs under

- **Every acting command looks for itself.** A command that publishes, spends review, merges the base in or merges the
  Errand reads the log and the grant of the Errand in hand, whether or not it was told of one, and makes the boundary's
  comparison.
    - While a stop is unanswered it refuses (D2.5), apart from a commit call that carries that stop's own answer (D3.6).
      The merge command also refuses while a provisional decision has no answer, and refuses a merge given ahead that
      D3.11 rules out. Once the log shows that an Errand has had a grant, its merge goes ahead only on the logged answer
      to the merge ask for that exact merge request, or on a merge given ahead that D3.11 admits. The stop holds the
      request it asked about: the change request, its base branch, the head and the merge method.
    - Given a generation, it refuses unless that is the generation of a grant in force that names this clone.
    - Given none, it refuses while a grant stands, usable or not (D2.3). Where none stands it runs on the person's
      approval for that act (D2.7).
    - Its refusal names the condition and the boundary to ask.
- **A result that names an act carries the generation it read.** That holds for a boundary's `continue`, for the answer
  to a stop, and for each review result from `arc review resolve` on. So the first review of a run has its generation
  although the session writes that first request by hand, and no command passes on one it was given. It travels beside
  a request, and no saved request that a later call compares holds it, since a grant can end or be resumed in between
  (A26).
- **The base merge that a merge result names carries it too (A4).** The input of that command holds it under a name of
  its own, since `request.identity.generation` there is the claim's. The two commands that go on after a conflict
  resolved by hand take none and check no grant (A28). They make no act: they check the merge the session committed and
  name the review it owes (`continueConflict`, `planErrandConflictReview`). So they go on whatever has become of the
  grant, and a review request they print carries the generation then in force.
- **It writes one act entry as it admits the act:** the kind, the exact target, the boundary or the earlier result that
  named it, and what released it. That is the grant's generation, or a merge word where there is no grant, and never
  both (A20). For a merge given ahead the entry also holds the evidence, in the form D2.5 gives. The effect is proved
  by the act's own record: the change request, the review launch or the merge. A call that finds its act already
  admitted writes an entry too, naming the same target.
- **Run again after the merge has landed, the merge command only closes the Errand (A4)** (`closeMergedGeneration`).
  That is no act, so it needs no generation and no answer.
- **The commit command does the same once it is always on.** Until then the `commit` boundary writes the entry, which
  says that the commit was released and not that it landed. A commit the grant does not release, such as a handoff's
  checkpoint, goes by its own rule alone (D3.6).
- **A push of the Errand's own branch is no act** and has no check or entry here. It carries commits that were released
  already, and it goes by D3.6's rule.
- **Any other `continue` that is never used leaves no entry,** since nothing happened. The next session asks the
  boundary again.
- **Inside one clone a repeated or concurrent call proves the act already landed or refuses.** The commands that open
  the change request, launch a review and merge each prove that their act landed, though not every setting that goes
  with it, and this design adds no second guard.
- **Writes to a grant are version-checked.** A write that lost a race re-reads and reports what it found. It never
  re-applies a loosening.

#### D2.5 — The autonomy log

One list for a work item. Each entry has its own ID, as an inbox entry has (`drawEntryId`), and is never edited. Its
time is for reading, and no rule goes by it. A change to the grant and its entry are written in one batch.

| Entry        | Written when                                                                                                                                                                                                               |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `deviation`  | the agent classified a signal, corrected something inside the concern, chose a reading, met a stall, or took a provisional decision                                                                                        |
| `stop`       | the run stopped: the boundary, the break-out or the other ask (A11), the level, the head it was shown at, who imposed it, whether it carried a decision, and for a merge ask its request (D2.4)                            |
| `answer`     | the person answered: the stop or the provisional decision it names, and what they said                                                                                                                                     |
| `act`        | an act was released under the grant (D2.4), a commit and a base reconcile included, or a merge went by a merge word. For a merge given ahead, the evidence (A20)                                                           |
| `change`     | the grant was given, suspended, resumed, moved or ended, or its merge given ahead was: the grant, the verb and the reason                                                                                                  |
| `close`      | the span closed: on the person's merge approval, on a merge given ahead, on proof that nothing changed, or because the Errand was abandoned or promoted or its start rolled back. For a merge it names what landed (D3.12) |
| `merge-word` | a person gave an Errand's merge ahead at one of its own asks, or an ending: they were being asked something, or took the merge back. The first step (§ Prerequisites) writes both and settles their fields (A19)           |

**How an entry states its type (A19).** Below its title and ID, an entry holds one JSON object on a single line. Its
`type` names one of the types in the table, and its other members are that type's fields. The title is for a person,
and no rule reads it. Each `<` is stored as `\u003c`, so text inside the object never reads as another entry, a heading
or a comment (`splitEntryList`, `maskComments`).

**A merge has one form for its two entries, whichever step released it (A23).** Whichever of this design and
`errand-merge-release` lands first builds them:

```json
{"type":"act","kind":"merge","namedBy":"…","target":{"repository":"…","pullRequest":1,"base":"…","head":"…","method":"merge"},"word":"1a2b3c4d","evidence":{"settings":"<base commit>","method":"sha256:…","paths":14,"size":212,"review":"<producer id>","checks":1,"hostReview":0,"overlap":6}}
{"type":"close","landed":{"repository":"…","pullRequest":1,"head":"…","mergeCommit":"…"}}
```

- **`word` names the merge word that released the merge.** Under a grant `generation` takes its place, and an entry
  never holds both.
- **`evidence` has one ID or one count for each condition § Prerequisites names.** They are the base commit whose
  settings were read, the digest of the host's policy, the paths read, the lines, the complete pass that review
  credits, the required checks that succeeded, the reviews that block, and the work items read. The entry is written
  only once every condition has passed, so a member's presence is its verdict and none is stored apart. The entry of a
  merge made on the merge ask's answer holds none.
- **`pullRequest` in the close** comes from the request that the close has already confirmed.

The other kinds of act, and a close for any other end, are forms this design adds.

**An entry this build does not know** has no such object, a `type` outside the table, or members other than its type's.
While the log holds one, nothing is released: the command halts, says to update ARC, and logs no stop. A write that
only records, or only takes authority away, still goes in. The store checks an entry's ID and never its type
(`parseEntryList`), so an older build can still add to the log. A type checked there would refuse that write
(`prepareRefPut`).

**What the person owes an answer to is held here, and not in the grant.** Two things are owed: an answer to a stop, and
a word on a provisional decision. Each boundary and each acting command reads the log for them before it reads the
grant.

- **While a stop is unanswered, nothing is released.** A boundary asked again returns the same stop, in any session,
  until it has its answer.
- **Every ask of a run is a stop in this log,** whichever command or workflow composes it (A11). One that no boundary
  makes, such as a findings ask, is logged with `arc autonomy note` before the person sees it. The verb returns what
  goes above that ask: the level, what is owed, that a merge given ahead has ended, and the span's range with any work
  not yet committed (D2.7; A26). The reply is logged with `arc autonomy answer` before the session acts on it. D2.9
  names the one exception, a recovery stop that cannot be logged (A29).
- **A provisional decision leads the next ask,** and is owed until the person confirms or reverses it. No merge goes
  ahead before then (D2.4).
- **A reversal is direction, like any answer, and nothing is owed after it.** The session carries it out and logs what
  it did, and the next ask leads with that.
- **An answer that reverses a decision gives no promotion with it.** The correction is made first, and then the
  promotion is asked for again (D3.12).
- **An answer names what it answers,** and `arc autonomy answer` refuses a question that already has one. Where two
  still arrive together both stand, so an end among them ends the grant and a reversal among them is carried out.
- **Both hold whatever has become of the grant:** suspended, ended or replaced. An Errand with a log and no grant leads
  today's asks with what is owed. A promotion settles it first (D3.12). An abandoned Errand owes nothing, since its
  change goes with it.

The rest of the log's rules:

- **A stop says who imposed it:** ARC, a setting someone chose, or the person. Only a stop ARC imposed that carried no
  decision is a candidate to remove. A stop a person chose never is.
- **A stop's answer also records** whether it changed direction, and any surprise the person named.
- **An answer is acceptance and not proof of reading.** The entry says that the person accepted the span.
- **A run that closed with no ask is not counted among the stops.** Its close entry names what landed (D3.12), or the
  proof that nothing changed, and is written before the claim is retired.
- **An entry is at most 2,000 characters,** counted whole as stored. The log is for what happened, and never a second
  transcript.
- **A log alone is no sign of a grant:** its `change` entries are. The same list can hold the answers of an Errand that
  never had one, which the always-on commit command keeps, and its merge words.

The log is the evidence for calibrating levels, and the substitute for the stops a grant removes. Without it a wide span
asks a person to take it on trust.

#### D2.6 — The verbs

| Verb                    | Does                                                                                                                      |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `arc autonomy set`      | gives, resumes, moves or ends a grant, for the current Errand or for named queue entries; clears a conflict on one (D2.3) |
| `arc autonomy boundary` | answers continue, stop or break-out at `commit`, `publish` or `merge`                                                     |
| `arc autonomy note`     | logs a deviation, a provisional decision, a stall or an ask no boundary makes (A11), or raises a break-out                |
| `arc autonomy answer`   | records the person's answer to a stop or a provisional decision, and what the run does next                               |
| `arc autonomy show`     | shows a work item's level, grant and log, a finished one's included                                                       |

- **Every verb takes `--json`,** as every state-touching Errand command does.
- **`set task` ends a grant.** `set` can also take back a merge given ahead and leave the rest. Neither asks for a
  confirmation.
- **For anything but an Errand under full protection, `set` refuses a raise** and says where a level applies.
- **`note --break-out` composes the stop.** The agent supplies what it found and its recommendation, and the CLI returns
  the ask, so a break-out the agent finds reads like one the CLI finds.
- **`answer` admits only the answers its stop offered,** which the stop's own result lists as commands. A break-out
  offers going on under the same grant or ending it, and the continuation says which applies. A held act offers its
  approval, a riding decision its confirmation or reversal, and a suspension its resume. An ask logged by `note` offers
  going on. What the person decided in that ask stays in its own record, and a complete pass they chose is in the answer
  as well (A15). Any of them may end the grant. It takes no merge and no promotion in an answer that reverses a
  decision, and no answer gives a merge ahead (D3.11).

#### D2.7 — What a boundary returns

Every boundary result keeps three audiences apart:

- **`report`** is the only part the session relays. It is composed whole, relayed verbatim, and empty when there is
  nothing to say.
- **`continuation`** is the session's next command. It is never relayed.
- **`recorded`** names what was written to the grant and the log. It is never relayed.

Its `state` is one of three:

- **`continue`.** The act is released. `continuation` carries the command.
- **`stop`.** The run waits, with the kind (D1.2), the suspension (D2.3), the stop still unanswered or the log entry
  this build does not know (D2.5), the reason and the ask. The last of these asks for nothing but an update.
- **`break-out`.** A stop the level does not control, with the signal that caused it.

**Where `publish` and `merge` come (A3).** Each is asked once `arc review resolve` answers `act-ready` for that act.
`merge` also comes after the merge method is resolved, since the approval covers the method, and it takes the completed
request from those two results. With a merge given ahead that still holds, `merge` returns `continue` and asks nothing
(D3.11). Neither reads the host itself. The one exception is an Errand that still owes its change gate, where `publish`
gives that ask whenever it is called (below).

**What a granted run does with any other answer,** from whichever command gives it (A9). It takes a step the result asks
for only where D3.2 covers that step, such as a push the change request waits for, and then asks again. So:

- **It finishes the review,** with a read or a response still owed (D3.7), and fetches what a comparison lacks. Findings
  take their own ask.
- **It has `arc errand merge` bring the base in,** where that command offers to (D3.6). The new head is checked,
  published and given any read it owes.
- **It corrects, inside the concern,** what keeps the change from going ahead, such as a failed check.
- **It halts and keeps its command,** as today, where checks are still running when the wait ends or the host cannot be
  read. That is a stall (D1.3) and not a stop: it is logged, no answer is owed, and nothing repeats the call by itself.

**Anything else breaks out (D3.9),** whatever the result is called and whatever remedy it prints. A base merge made any
other way is one, a clean one too, and before publication as well as after it.

**With no grant standing, an act that takes a person's approval today goes ahead only on one they gave for it.** The
commit, the review and the publication take the change gate's answer or a look's, as today. The merge takes its own
ask's, or a merge word that still stands (A20). Without one the boundary stops with today's ask for that act.

- **An Errand that never had a grant** meets today's stops and no others. At `publish` its change gate has already come,
  so the boundary adds no stop. Its read finds no grant and no sign of one (D2.5), and writes nothing.
- **An Errand whose grant ended partway takes its missed change gate at the next act that no look's answer covers,** the
  merge apart, since that has its own ask. The gate shows the change as it stands and what the run did since the person
  last approved it. Its answer covers what the change gate covers today: the commit, the review and the publication,
  whichever are still to come. A review command refused for want of that approval names the `publish` boundary, which
  gives this ask whether or not the change request is open. The log goes on recording the answers.

The workflow has one path for every case, reads the state, and holds no condition of its own.

**The ask fits the recommendation.** It names the work it approves, the commit and push it releases, and where the run
goes next. It is worded from what the session recommends, never from a fixed prompt that contradicts the recommendation
beside it. It is one explicit question.

**The report's shape.** It leads with what needs a decision, then shows changed behavior as the changed output itself
and not a description of it. Clean results collapse to a line. Routine completions are a count, with detail on request.
It also gives the checks' results, and the deviations logged since the last stop. Its length follows what needs
attention and not the span's size, since a report people learn to skim gets approved unread.

**The range.** Every stop report gives the span's first and last commits, its commits, and a Git command that shows the
span as one diff. A person may set their own command as `arc.diffCommand` in their Git configuration, with `{from}` and
`{to}` for the two commits. ARC prints it and never runs it, and never takes it from a tracked file, since people paste
what ARC prints. Three rules complete it:

- **A span starts where the last answered stop was shown.** A grant's first span starts as D2.2 says. Each later one
  starts at the head that stop's entry records. So a held commit or a fix that the stop approved is in the next report,
  since it was made after that head.
- **The range covers only what is committed.** Work not yet committed, as at a held commit, is always shown apart, with
  `git diff HEAD` and the names of any new files, which that command does not show.
- **A base merge inside the span** would put the base's changes into one diff, so the report lists the commits instead.

#### D2.8 — The confirmation a raise answers

**The exchange.** `arc autonomy set` for a raise returns `confirmation-required`, with the text and an ID. The session
relays the text verbatim. On an explicit answer it runs the same command with the ID. `arc errand close` already
confirms a foreign generation by echo (`authorizeErrandTerminal`).

**The ID is a digest** of the text, every term in D2.2 and the current generation, where there is one. Nothing pending
is stored. If anything changed since the text was shown, or the ID is given for other work, it no longer matches and the
verb returns the new text.

**The text shows every term, and names only what this build hands over:**

- which work it covers: the ID, title, concern and owner of the Errand or of each entry, and an approved plan;
- where it publishes and who reviews it: the repository, the base branch, the change request once one is open, and the
  review sources. Where the project has review switched off, the text says in words that nobody will review the change
  (A1);
- publication, and the review the policy owes, each as something that cannot be undone. The review shows as every term
  the change gate shows in `run-errand`, in that gate's words. A read of what a moved base changed joins them. The
  ceiling counts neither that read nor a fix's, unless only a hosted source can make it, which takes a complete pass
  (A2);
- the merge, where the person is giving it ahead, with its conditions, the project's paths and size limit, its merge
  method (A8), the methods the host allows (A20), and that any stop ends it, a held commit's included (A14);
- that review findings, and any reply on the host, still come to the person;
- that commits and pushes of the Errand's branch are part of the run; whether the settings on this machine hold them
  now, and which do; and that a change of settings, of machine or of ARC's version can release them with no further
  question (D3.6);
- what the wider span trades (D1.1).

**A pre-flight runs with it, and warns without refusing.** It names each command the harness must run unprompted, and
how a person allows one: a rule set once, shown working by one call they watch. It says that ARC cannot verify this. It
also names a present setting that is invalid, empty or unreadable (D1.5).

**What it guards against is drift, not forgery.** One casual "ok" must not become standing authority to publish. Nothing
on the machine stops a session from echoing an ID no person answered, and the CLI cannot tell a person's own call from
the session's. So the grant records `relayed` and claims no more. A better witness can strengthen that field later.

#### D2.9 — Session start, recovery and status

- **Session start on a granted Errand shows one line,** composed by the CLI: the level, the next stop, what is held, and
  whether the grant is suspended. What is owed follows it: an unanswered stop, and any provisional decision. It is a
  rendered step in the agenda that `compileTransientResume` builds, since no file holds it.
- **The recovery page shows the same** beside its frame (`readyPage`), and makes `arc autonomy show` a required read: it
  prints the approved plan and the open span's entries, and the session runs it before it edits, asks a boundary or
  acts. Session start on a granted Errand requires the same read. The recovery audit does not compare it with what the
  session had read before, since every boundary reads the grant and the log live. One that cannot be read is named there
  and releases nothing. After a compaction the session resumes only on a ready audit. It then asks the boundary what the
  grant permits, and never acts on a remembered instruction.
- **A recovery stop holds under every grant.** When the audit cannot establish live state, only the session's memory
  vouches for it, and no advance word covers that. `session-recover.md` states it. It is a rule for the session, since
  no record tells the CLI on every harness that a recovery is pending. An unattended run then waits for the person. The
  stop is an ask like any other (D2.5): the session that stopped logs it before the person sees it, and logs the answer
  before anything goes on, there or in a fresh session. Where it cannot write the stop, it tells the person so, and
  that a merge given ahead still stands. The answer then counts as it does today (A28).
- **`arc status` shows the line** for the current Errand when it has a grant or something is owed.
- **Every stop and completion report names the level** in its header.
- **Only `arc autonomy show`, given a work item, reads another one's grant.** Session start, recovery and status read
  the current Errand's alone.

#### D2.10 — What the records may cost

**The rule is the project's own:** no change adds work that grows with a project's history to session start, status,
`agenda`, `locus`, `inbox`, `save`, `sync` or a projection refresh.

| Record      | Read by                                                                                                    | Bounded by                            |
| ----------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Grant       | its Errand's boundaries, acts, session start, recovery and status                                          | one for each live Errand that has one |
| Log         | the same, whole, and any sync that merges that Errand's records (`mergeGroupTree`)                         | one Errand's life                     |
| Entry grant | a start from that entry, an offer of it, a change to the queue, and a sync of the giver's personal records | entries approved and not yet opened   |

A finished Errand's grant and log archive with it, and no command's own work reads them at session start or in status.
The archive reads that would still meet them are the prerequisites' to narrow.

**It is measured before anything is archived.** The build's first task seeds finished Errands that each carry a grant
and a log, and measures every command the rule names with those records and without them, for one set of Errands and
for twice as many, a refresh after one more close and a full rebuild included. It counts the processes started and the
objects and bytes read, since a fixed number of processes can hide a growing read. Whatever grows with the number of
finished Errands, beyond the one exception below, is removed in that task and before a grant is written outside a test
store. No approval takes the place of that. One such read is known today. A write check that looks up another work item
by its name loads every finished item's records, as a save that adds a dependency does (`checkMetaDependsOn`,
`createRefWriteViews`; A25). A fixed rise in an exact row of `storeLatencyBounds` takes the person's approval, with
both counts and the reason.

**What remains is one accepted exception to the rule, and the only one:** two file names and two format entries for
each finished Errand, in the listings and folder metadata those commands already read. That is about 250 bytes each, or
45 KB for the 184 Errands of the quarter to 2026-12-23. An Errand that never had a grant, and whose log holds a merge
word or an ending, archives its log alone, at about half of that (A24). The exception covers no third name and no read
of a grant or a log.

**A sync lists those names more than once, as it does today, and the exception covers that as well (A24):**

- once for each of the two copies it compares (`readPendingArchiveHistories`), which grows with the finished work;
- again for each item closed elsewhere since the last sync, in every archive quarter the clone holds
  (`readSyncHistoryQuarters`), which grows with the finished work times those closes.

The measurement runs that sync with one such close and with ten. Where the names add more than about 50 ms to it with
ten, the person decides before it is accepted.

#### D2.11 — Four stated limits

Each lies outside what ARC can witness, so it adds no stop of its own. Each says what is lost, what would close it, and
where to look for it. A sign is a place to look and never a count, since an ordinary run can leave the same record. Each
is in a stored grant or log, which `arc autonomy show` prints, or in the record of the act it names.

- **A launched review whose session ended.** The CLI cannot know whether an evaluator it admitted ran, so a resumed
  session is told to launch it again (`replayReadyLocalAdmission`). The loss is one more evaluator run, as happens today
  without a grant. It closes where ARC launches the evaluator itself. Where the person left the Errand with a review
  still pending and resumed it in another clone, that clone has the launch and not its progress
  (`in-flight-state-store.ts`), and review asks it for the same launch again (`readPendingLook`), so one hosted review
  can be requested twice. A hosted launch it then refuses is a break-out (D3.9). It cannot merge without one, and it
  publishes without one only where review comes after publication (`readActReviewClosure`; A2). That closes where
  pending review state is stored and synced. **Sign:** two review acts in one log that name one launch, or a move in the
  log after a review act with no result.
- **A run moved, or ended from another clone, while its own clone still works.** That clone learns of it at its next
  sync (D2.3), so this takes a session still running there when the person moves or ends the run elsewhere. The loss is
  a look run twice or published past, or an act under a grant already replaced or ended. An act admitted only once the
  shared store had taken it would close this. The remedy is to leave the Errand or end the grant where it runs, or to
  stop the session there first. That clone learns of it only while both publish ARC's state to one remote. Where
  either's is switched off or replaced (`arc store remote`), it never does, and there a run or a merge given ahead can
  go on past a stop or an end written in the other (A20). **Sign:** an act in the log that names a grant already
  replaced or ended.
- **One approved entry started twice, or one left Errand resumed twice.** A start pulls before it reads the entry
  (`prepareHandlerErrandAdoption`), and its locks are this machine's (`withRefLocks`), as a resume's are. So two clones
  can both go ahead before either publishes. That takes one person starting or resuming the same work in two clones
  between syncs. An entry from that person's own inbox can be started twice after a sync too, where the first clone has
  stopped publishing their personal records (`arc store personal`): the queue, the grant and the receipt of the start
  are all among them (`openErrandHolding`; A21). Both runs build and spend review, and either could merge on a merge
  given ahead. A start or resume admitted only once the shared store had taken it would close this. **Sign:** two
  grants whose `source` names one entry, or two moves in one log from the same leave.
- **An end that arrives during an act.** Ending a grant stops the next act and never one a command has admitted. The
  window runs from the command's last read to the act: seconds for a merge, and for a review the time until the session
  launches the evaluator. The loss is that one act. Nothing closes it, since a host act cannot be recalled, and the
  remedy for a merge is a revert. **Sign:** an act logged just before the change that ended its generation, whose effect
  is dated after it.

### The Errand level, built here

#### D3.1 — Two positions

Without a grant an Errand keeps today's stops: its change gate, each review round with findings, and its merge ask. With
one it runs from its start to its merge ask. It applies only under `branch.protection: full` and a ceiling of
`merge-ready`.

How a grant was given says which tier the Errand is, and nothing stores it. A `determinate` Errand's grant is the
approval of its entry, or the person's word once it is open. A `judgment` Errand's is given at its plan ask. The tier
decides two things: whether a plan comes before the build, and whether the merge can be given with the grant.

A session that finds an approach to settle inside a `determinate` Errand stops and brings a plan. Approving a run on
that plan is a new raise that replaces the grant. Approving the plan alone ends the grant, since that keeps today's
stops. Nothing moves an Errand the other way.

#### D3.2 — What an Errand's grant covers

- building, and the checks that go with it;
- a commit as each increment is complete, under D3.6;
- the push of the Errand's branch, the change request, and its lock and publication steps;
- the review the policy owes, local or hosted as configured, wherever today's flow asks nothing;
- a clean base merge that a merge result names (A3), and other typed, reversible preparation for the merge;
- composing the merge request.

A deterministic correction inside the concern is repaired, rerun and logged, and the run continues. Whatever the list
does not name stops as it does today.

#### D3.3 — A `judgment` Errand's plan ask

Where the session recommends a run for a `judgment` Errand, it brings a plan before it builds: what it will change, the
choice it made and what it set aside. The plan ask settles every undecided point the session already knows of, so none
of those rides to a later ask. The session passes that plan to `arc autonomy set`, which returns one text: the plan,
what a run would hand over, and one question. The question names the plan and a run to the merge ask, and a yes to it is
the answer to the confirmation. The plan alone, which keeps today's stops, is named as the alternative and gives no
grant.

Where the session does not recommend a run it asks nothing here, and the Errand works as it does today. If the person
asks for a run, the session brings its plan then.

The approved plan's text is stored on the grant. It is what D3.8 and D3.9 measure the run against. A plan approved alone
is not stored.

Where review finds nothing a granted run asks twice, as an Errand does today. The first ask has moved from after the
build to before it, where it can still shape the work.

#### D3.4 — Approving entries in the queue

A person approves named entries in their Errand queue. `arc autonomy set merge-ready --entries <id>...` returns one
confirmation that lists each entry by ID, title and concern, and one answer grants each.

- **It covers exactly those entries,** at the versions shown (`entryVersion`). An entry queued later has no grant.
- **Only a `determinate` entry is offered.** The session leaves out one whose approach needs settling and says which.
- **An entry grant counts only while its entry is in the giver's queue.** Dropping the entry withdraws it: the queue
  command removes it with the member (`setErrandQueue`). `set task`, given the entry's ID, withdraws it and leaves the
  entry queued. One whose entry left the queue some other way is never used, and the next change to the queue removes
  it.
- **An entry whose text differs from what was approved has no grant,** a new label included. The version is a digest of
  that text, so an edit put back exactly leaves the grant as it was. A list name or a label anyone can edit carries no
  authority.
- **The list runs across sessions.** The grants are in the store, so no message has to carry the approval. In another
  of the giver's clones they hold only where this one publishes their personal records, which ARC asks about once for
  each clone and address (`publicationDecision`). The queue travels the same way (A21).

#### D3.5 — The start

`arc errand open --from-inbox` reads the entry's grant with the entry and the queue (`readErrandStartRecords`; A22).

- **When the entry and every term whose change suspends still match,** the open's own batch writes the Errand's grant
  under its new claim and this clone, and removes the entry grant. It moves once, with its other terms as they were
  approved (D2.2). The pass ceiling and the merge's conditions are not compared here. A change to either leaves the
  grant whole and has the effect D2.2 gives it.
- **An approval withdrawn, replaced or put in conflict during the start refuses the whole open.** Where a record around
  the entry changed before the write, a start plans the entry's part again, and holds the entry to the version it first
  read (`planErrandCapture`). It holds the grant to its first read in the same way (A22). Its batch removes the entry
  grant at that version (`prepareCapturedWrites`), and only while no conflict stands beside it
  (`checkRecordObservations`). An entry edited in that moment refuses the open too, as today. One that was only
  reordered still starts where the person named it.
- **The concern is the entry's text as approved.** The intent a session passes to the open labels the claim, and nothing
  of the grant is read from it. The entry's own version changes as it becomes the Errand's description
  (`entryForDestination`), so the start records the version it writes there, and later reads compare with that one.
- **An approval counts only while the protection and the ceiling allow a run** (A27). The open makes these two checks
  as a raise does, in the checkout it runs from. Where either forbids a run, an approved entry that the person started
  opens with no grant, and the result names that setting. It then shows no new confirmation, whatever else changed,
  since a yes to one would be refused.
- **When the entry or one of those terms does not match,** such as a base branch or the configured sources changed while
  the entry waited, the Errand opens with no grant. The result shows what changed since the approval, with a new
  confirmation, so one answer settles whether the grant still stands. Until then the Errand keeps today's stops.
- **An open that fails after its claim and rolls back** ends the grant and closes its log, as an abandon does, and the
  entry goes back with no grant. An open that keeps its claim keeps its grant, and a retry goes on with it.
- **An Errand opened from several entries has no grant.** No command makes such a start today, and the change that adds
  one settles how several approvals combine.
- **An Errand opened with no entry** takes its grant once it is open, on the person's word and the same confirmation.
- **Only a start moves a grant.** Linking an entry to an open Errand uses the same code (`prepareErrandLinkEntry`,
  `planErrandCapture`) and moves none. It changes the Errand's concern, so it suspends a grant that is there (D2.2),
  and an Errand that has none stays at today's stops (A26).

**At a close, the next approved entry starts with no further ask.** The offer comes from `arc errand close`, or from
`arc errand next` after a merge, since the merge command closes the Errand and its result carries no offer (A4). Each
gives the first entry in the queue that is ready to start, and reports each one it passed over
(`selectQueueExecutionOffer`). Each now says whether that entry has an approval, and judges nothing about it (A28). If
it has one, the result's continuation is the open. If not, it is offered as today.

**That open alone decides whether the approval can be used (A28).** It is today's start from an offer, which goes ahead
only while the queue still offers that entry at the version shown (`readErrandStartRecords`, `judgeErrandStartEntry`).
Where the approval still matches and both settings allow a run, the Errand starts with its grant. Otherwise nothing
opens, since the person was not asked (A22):

- **The queue has moved on, or the approval is gone.** The session reads the offer again. So an entry edited and
  approved again in between starts on the newer approval, with no ask.
- **The approval no longer matches, or is in conflict (D2.3).** The open's result asks: it shows what changed, with a
  new confirmation in the same question. That confirmation is the queued entry's (D3.4), since no Errand is open yet. A
  yes approves the entry as it now stands, and the same open then goes ahead.
- **A setting forbids a run.** The open's result names the setting and offers a start without a run, whatever else
  changed.

Where the person wants the entry started without a run, in either of the last two cases, its approval is withdrawn
first. So the Errand opens with no grant and nothing more to ask, whatever the settings say by then (A26).

Run again after it started its entry, that open resumes the Errand it started and never goes on to the next entry in
its place. An Errand the person names starts as today.

**Before any start the session checks the entry against the code,** as `run-errand` has it do today (A22). One that is
already resolved opens no Errand. The session shows what resolved it and asks to remove it, and no grant answers that.
No Errand is open then, so the ask is in no log. After the answer the queue goes on with its next offer.

#### D3.6 — Commits and pushes, and the interim

**The rule.** Inside the span a commit is released at each finished increment whose checks pass, and so is the push that
publication needs. The session runs the checks before it asks, and ARC's own commit and push gates hold as they do
today. A setting someone chose still withholds (D1.5): the run stops where the first withheld act is due, and one ask
carries every act held there. The settings are read at each act, on the machine it runs on, and the grant stores nothing
about them.

**It covers every commit and push of a run,** whichever text or command asks for one, apart from the three commits named
below. An approved fix's commit and push are among them, and so is the push after a resolved conflict or at a handoff.
Each goes by the setting as it stands when it is made, and nothing about it is read into the answer to another ask. A
push is asked for only where there is something to send. What `arc sync` sends goes by that command's own reading of the
push setting, as today (`decideWorktree`).

**The interim.** Today the wrapper refuses under `manual` whatever set it, the default included (`checkInterlock`). The
push before a change request opens and the one after a resolved conflict are each marked as needing approval under any
value but `on-workflow` (`workflowPush`, `planConflictPush`). So until the commit command is always on, a grant releases
a commit only where a person chose a commit setting that releases task commits. It releases a push only where they chose
`arc.pushInterlock: on-workflow`, whatever the commit setting is. The wrapper opt-in (`arc.releaseOptedIn`) decides
which command runs and never whether one may (`resolveReleaseRouting`; A18). Without it the command is plain Git, and
the harness may still prompt. At settings nobody chose, a granted Errand still stops at its first commit. The
confirmation says so before the person answers. Each later commit stops as well, and the rest of the run goes on under
the same grant to its merge ask.

Each half of the interim ends with its own command (A7): commits once the commit command is always on, and pushes once
the push command is. Whichever lands second, that command's change or this one, applies the rule in place of that half.
The boundary and the commit command take the rule from one place, so the switch is one edit.

**Who takes the answer to a held commit.** Until the commit command is always on, `arc autonomy answer` records it and
the `commit` boundary then releases the commit. Once it is, the commit call carries the answer, writes it to the log and
commits in one step, so nothing comes before it. Where another stop is open too, `arc autonomy answer` takes this one's
answer as well, and the commit then goes ahead on the logged answer.

**Three commits are outside the commit setting,** as they are today: a handoff's checkpoint, since the person invoked
the handoff; that of a base merge made by hand, since the break-out before it is that commit's own ask (D3.9); and that
of a clean base merge. `arc errand merge` makes the third, given the base merge that its result names
(`runErrandBaseReconcile`; A4). It reads the grant and writes an act entry for it like any acting command (D2.4).

#### D3.7 — Review and publication

- **Review is launched under the grant** wherever today's flow launches it without asking. The launch takes the
  generation from the result that named it (D2.4) and counts its pass against the cap (D2.2).
- **A read of a fix, or of what a moved base changed, is launched the same way (A2).** It is not counted against the
  cap, unless only a hosted source can make it, which takes a complete pass.
- **A look with findings stops for today's dispositions ask,** and so does the author check. Each is logged as a stop
  with its answer (D2.5), and the run then goes on under the same grant. A provisional decision taken before it leads
  that ask.
- **A complete pass the policy does not owe takes one exact approval,** in the ask review gives for it, logged in the
  same way, and the run then goes on. The answer names the pass. Review stores the choice, and the next look is that
  pass in whichever session makes it (A16).
- **Publication is asked at its own boundary.** A clean run publishes under the grant. A change request from any branch
  but the Errand's own is never taken as this Errand's, and the run stops there. The command that opens the request
  checks the head's repository for this, which its lookup does not read today (`listByHead`).
- **A setting that holds pushes holds a granted run's publication too,** whether or not its branch is already on the
  remote, as it is after an early leave.
- **A push to an open change request's branch is still a branch push,** and goes by D3.6's rule.

#### D3.8 — An undecided point

An Errand has no tasks, and its next planned stop is the merge ask, after the change is published. So the tests of D1.3
read:

1. the point contradicts nothing the person approved: the stated concern, and an approved plan;
2. undoing it is a small fix inside the change;
3. nothing else in the change rests on it.

A review that read the choice is not work built on it. A point that passes lands in its own commit, is logged with what
was undecided, chosen and set aside, and **rides** to the next ask, which it leads. That is the merge ask, or a review
round's where one comes first. Where commits are held, the next ask is the held commit's: it names the point's files,
takes the person's word on it first, and the point is then committed on its own. A point that fails stops before review
is spent.

#### D3.9 — Break-outs on the run

**The CLI raises these** at a boundary or from a command's typed result:

- a path another in-flight work item touches. Once the person has answered for that item and path, the same match does
  not stop the run again;
- a pass the policy does not owe, or any pass past the cap;
- a comparison of what was reviewed with what would now land that still cannot run after the remedy its result names
  (A3);
- a review source that is unavailable or ambiguous, where the choice changes cost, coverage or whether the change is
  published before its first review.

**The agent raises these** with `arc autonomy note --break-out`:

- work that contradicts the stated concern or the approved plan;
- an approved fix that grows past what was approved (A3);
- a base merge made by hand, shown before its commit with each alternative set aside (A3), or any failure with no typed
  remedy inside the concern;
- a hosted launch that review refuses to resume. The run makes no new launch at that head (A9);
- a change outside the checkout whose result is still uncertain once the host can be read;
- work that would reach a wider audience than the confirmation showed, such as a repository made public during the run;
- a step that needs the person to accept a remaining risk, decline a review the change owes, or give any assurance the
  grant does not name;
- an act outside the checkout that is destructive or cannot be undone, and that the grant does not name.

**What the overlap read could not settle is never read as no overlap.** It is read again at each boundary, shown in the
merge ask while it stands, in D3.10's order, and does not stop the run. The check at launch comes before the open for
every start, the next Errand at a close and a blocking Errand included. Where the Errand then opens with a grant, an
overlap that check found breaks out before anything is built, so it has a log to stop in. With no grant it stays
advice. Work outside that read (§ Prerequisites) is not listed there, since nothing in this clone shows it (A20).

An Errand has no task plan to name its paths, so overlap is the only path signal, and whether a path belongs to the
concern is the agent's to classify and log.

**A concern found along the way does not stop the run.** The session logs it, and its proposed route goes in the next
ask. Where the run has none, the command that closes the Errand puts it in the text that the session relays at the
close. Nothing is routed before the person answers, as today. One that cannot wait breaks out, and so does a finding
that this Errand itself needs a written design.

An Errand has one line of work, so a break-out stops its run. The grant stays in force, and releases nothing until the
person answers (D2.5).

#### D3.10 — The merge ask

The `merge` boundary composes the merge ask of a granted Errand, and of one whose grant has ended, in this order:

1. **That review is switched off,** where the project has it so, and that no review counts for this head, unless review
   still credits a look there (below; A1, A13).
2. **What rides.** Each provisional decision, with what was undecided, chosen and set aside, and its commit; and what
   was done about each one the person reversed, or that nothing has been yet.
3. **What the overlap read could not settle.**
4. **The run:** its commits; each base merge, with the overlap it met (A5); the review sources and passes, the
   dispositions and fixes, and how review ended; corrections and deviations; stops, break-outs and their answers;
   stalls.
5. **The exact merge request,** with today's evidence and its own question.

**A granted Errand's review state is read, never declared (A1).** The ask says what review itself answers for that exact
head, from the looks it credits (`readActReviewClosure`). It never uses the session's statement, a recorded outcome
alone, or the obligation's state, which reads settled when review is switched off (`readErrandRoutedObligation`). An
Errand the session calls exempt owes a review like any other (`requireErrandActReview`), so a run has its change read
and does not stop over it. One whose review has neither settled nor been stopped reaches no ask, since the merge is
refused until it has. Three answers are left:

| Review's own answer at this head      | The ask                                                                                                                                                                      |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a code review settled                 | says so, in the account of the run                                                                                                                                           |
| an accepted stop stands               | says so, as a risk the person accepted, and adds no question, since that decision is already the person's                                                                    |
| review is switched off in the project | opens by saying so in plain words, and that no review counts for this head. Where review still credits a look at this head (`creditedLook`), it names that look instead (A6) |

The third adds no question. The confirmation said in words that nobody would review the change (D2.8), and a change of
the configured sources suspends the grant (D2.2). Review being switched off is never a settled review, so no merge given
ahead goes through on it (D3.11).

**Each question is answered and recorded on its own:** each riding decision, then the merge at its exact head. One reply
may carry them all, and the merge command refuses until each has its answer (D2.5). A reply that reverses a decision
gives no merge. It approves the correction at the current head: the correction, a new head, a read of it, and the merge
ask again, which leads with what was done.

#### D3.11 — A merge given ahead by a queue's approval

When a person approves `determinate` entries they may give the merges too. The confirmation then names the merge among
the acts, with its conditions, and the grant's `acts` holds `merge`. It is offered only with `--entries`. An Errand
already open takes its merge at the merge ask or on a merge word, and at the merge ask alone once it has had a grant,
which the log's `change` entries show (D2.5). From then on none of its asks offers a merge word, and one given before
the grant no longer counts (A20).

**It is offered only where an Errand's own ask could offer a merge word (A20).** § Prerequisites names those places, so
a project with review switched off is offered none (A23). The confirmation reads the project's settings from the base
branch's copy on the remote, as the merge command will, and offers no merge where that copy or the host cannot be read.
Anywhere else the approval holds without the merges, and each Errand takes its merge ask.

**It goes through only on a run that never stopped for the person (A14).** Any stop ends it for good, answered or not,
and the merge then takes its own ask. No answer gives it again, so nothing has to match an answer to its ask.

**It is tried before anything is asked.** While the grant gives the merge, nothing has ended it and nothing is owed, the
`merge` boundary returns the merge command and logs no stop. Where a condition fails, that command merges nothing, logs
that the merge given ahead has ended and which condition failed, and names the boundary. Its ask comes once the change
is ready for the merge again (D2.7), and leads with that condition.

**The merge command checks the shipped conditions at the exact head,** by the first step's own function (A23). The
grant holds what the confirmation showed, so a later change to the paths, the size limit, the merge method or the
methods the host allows brings the merge ask, looser or stricter. It checks three more:

- the log holds no stop, no reversal (D2.5) and nothing that takes the merge back;
- nothing is owed (D2.5), so no provisional decision still waits for an answer;
- review's own record holds no look with findings for this Errand, at any head and from any launch, one since replaced
  included. That record keeps every ended look (`createReviewOutcomePort`), and the merge command has to gain this read.
  So a findings ask that the session did not log still brings the merge ask.

These three have no member of their own in the evidence. The log that holds the act entry shows the first two, and
review's record shows the third.

An accepted stop is not a settled review, so a head that has only that brings the merge ask. Any other failed condition
brings it too, with the condition named.

**What ends it, and nothing else does:** a stop, a reversal, the person taking it back, the end of its grant, or a
condition that the merge command finds failed when it runs. So leaving the Errand leaves it standing (`arc errand
leave`), since the log goes with it (D2.3). So do a review still open, a base merge that the merge command makes, a
stall, and a failed check that the run put right before that command ran (D2.7; A3). Every halt § Prerequisites names
is a stall and no failed condition, checks still running and a host that cannot be read among them (A20). An attempt
the host did not confirm ends nothing either, and the next one checks every condition again.

**What it does not reach.** Where settings hold commits or pushes, each held act is a stop. So at settings nobody chose
a merge given ahead does nothing until the always-on commit command lands (D3.6). And an ask that the session did not
log goes unseen where review keeps no record of it: an author check's, a recovery's (D2.9), or the report of a review
run that was never recorded (`code-review`). The head still needs a settled review, so a look has read what such an ask
led to. An older build logs no stop either (§ Rollout and compatibility).

**Where the host holds the merge back, it seldom goes through (A20).** Under the draft lock the merge command lifts the
lock itself, after it has read every condition (`releaseMergeLock`). A host may ask for a review it requires only then,
so the missing review brings the merge ask. A required check that starts only then never finishes by waiting. The run
stays halted until the person takes the merge back, and the merge ask then comes.

**This is the run with no ask at all.** The approval given ahead is the span's closing approval. The act entry names
the grant's generation and holds the evidence (D2.5), and the close entry names what landed (D3.12; A20). A merge that
was tried again has an act entry for each attempt, and nothing says which of them landed. A merge on a merge word is
`errand-merge-release`'s, passes that step's conditions, and leaves the same two entries.

#### D3.12 — How a run ends

- **Merged.** The merge approval covers the cleanup that follows it, as today. The command that closes the Errand
  writes the close entry and ends the grant before it retires the claim (A4): `arc errand merge` once the host confirms
  the landing, or `arc errand close` for a merge made outside the run or one whose own close did not finish
  (`closeApart`; A21). The entry names what landed: the change request, the head and the merge commit the host reports
  (A20). An Errand with no grant gets one too where its log holds a merge word or an ending (A23).
- **Nothing changed.** An Errand with no tracked change closes on proof of an unchanged, clean base, with no change
  request and no merge (`closeOrdinaryErrand`). Its report says that nothing was changed or published, and a merge given
  ahead lapses.
- **Left** as `paused` or `awaiting-merge`. The grant stays with the claim, a merge given ahead included, and the
  session that resumes it finds it.
- **Abandoned.** The grant ends. The entry goes back to the inbox with no grant.
- **Promoted to a design unit.** Promotion already stops for the person's approval, which answers the stop that led to
  it. That ask carries whatever else is owed and what was done about each reversal, and `arc errand promote` refuses
  until what is owed has its answer and the log says what was done about each reversal, since nothing in a design unit
  reads this log for them. A reply that reverses a decision gives no promotion: the run goes on to make the correction,
  and the ask then comes back. Promotion keeps the work item's UID and ends its claim, so its batch also ends the grant
  and closes the log. The design unit starts at today's stops, and the log stays with it as history.
- **Ended by the person.** `arc autonomy set task` leaves an open Errand at today's stops, with what is owed still owed.

### Text, records and delivery

#### D4.1 — Vocabulary, and the retired term

The terms are those in § Terms. People speak in levels. Workflows and the CLI keep "interlock" and "release" for the
mechanism beneath. Three choices are fixed:

- **"Autonomy span" and "autonomy grant" in full in shipped rule text.** "Span" is ordinary English across ARC, and
  review already uses "grant" for its own pass authorizations.
- **`merge-ready`, not `merge`:** no level includes the merge.
- **"Approval" for what a person gives, "gate" for a check,** apart from "approval gate", which keeps its meaning.

**"Review increment" retires.** It reads as code review, it implies a fixed unit where a level now sets the extent, and
its definition says that a gate precedes every commit, which a grant ends. The sweep is whole and lands with the rule
that replaces it:

- the package's Markdown and its synced copies, the personal inbox template, `README.md`, and this repository's project
  strategies;
- the two messages the CLI prints (`current-wu-reconcile.ts`, `response-plan.ts`), and the tests that hold them.

Text about one task's boundary says "task", text about an Errand's says "increment", and text about the general rule
says "autonomy span". ADRs, archived records and research keep the term as history. `docs/` keeps it until its own
rewrite, and an inbox capture for that rewrite records the change.

#### D4.2 — Shipped text that changes

- **`DEV-RULES.ARC`**
    - § Review-Increment Invariant becomes § Approval-Gate Invariant (D1.6), and its references follow.
    - § Commit Discipline: the approval that covers a commit is a gate's answer or a grant that covers it. The two
      interlock settings are described as restrictions on a grant.
    - § Approval-Gate Invariant also takes one rule for every ask of a run that no boundary makes, a push that a
      setting holds included (D2.5; A11, A28). The session logs it with `arc autonomy note` before the person sees it,
      shows it below what that returns, and logs the answer before it acts on it. Where the stop cannot be logged, the
      session says so, and the answer counts as it does today. No workflow states the rule again but `session-recover`.
    - § Task interlock: it is released by a person's level and by nothing else. A task stays the floor, and today's
      deferred review stays as it is.
    - § Verify before assuming: under an autonomy grant, an undecided point that passes the three tests is settled
      provisionally and brought to the next ask. Every other uncertain requirement still stops.
    - § Review finding mutation guard: unchanged.
    - § Merge authority: unchanged by this design. The merge given ahead's own change amends it.
- **`AGENT-BRIEF.ARC`:** the "Interlock" entry moves the task and workflow interlocks out of the always-stop list;
  "Review increment" is replaced by "Autonomy level", "Autonomy span" and "Autonomy grant".
- **`run-errand`:** the offer of a run with its plan, the three boundaries, the start with a grant, the overlap check
  before every start, the break-outs, and the close's next entry and its text for the person. It dispatches on typed
  results and holds no condition about levels. It is just inside the 39,000 bytes that `lint:arc:read-budget` allows,
  and other queued work edits it too, so the text it gains is paid for in full by text it loses (A3).
- **`code-review`:** its rule that publication keeps its ask whatever a result prints gains a grant as its exception.
  It is within a few bytes of the same limit, on the same terms.
- **`drain-inbox` and `choose-errands`,** the two workflows that set the queue (A22): once one has set it, it offers
  the approval of the queued entries as a decision of its own, and names each one it leaves out because its approach
  needs settling (D3.4).
- **`session-recover`:** a recovery stop holds under every grant and is logged by the session that stopped. The file
  states this itself, since a stopped recovery may not have reloaded the rules (A28). A granted Errand's plan and open
  span are read before it resumes (D2.9).
- **`session-handoff`:** its finalize pass closes an Errand that was merged outside the workflow, and shows the closing
  text as `run-errand` does (D3.9). Its push of an Errand's checkpoint goes by D3.6's rule. Its report names the level
  where it closed an Errand that had a grant (D2.9).
- **`init-design-unit`:** the ask before a promotion carries what an Errand's log still owes, and what was done about
  each reversal (D3.12).
- **`strategy-session-operations`,** **`strategy-workflow-authoring`** and **`strategy-work-organization`:** the levels
  and the grant, beside the interlocks they release and the Errand class they apply to. The first two call the task
  interlock an invariant or always-stop today.
- **`strategy-team-coordination`** and the shipped `arc-config.yml`: `autonomy.ceiling`.
- **`QUICK-REFERENCE`:** the five verbs, `autonomy.ceiling` and `arc.diffCommand`.

#### D4.3 — `PROJECT-PRD`

Three statements in `PROJECT-PRD` conflict with a granted Errand, and the person has decided to amend them with this
build. Both principles stay the default. The new text:

```text
- **Co-development**: Humans and agents work implementation together in bounded stretches of work that each close with
  the developer's approval, with the developer present during execution rather than at the end. That is the default. A
  developer may choose fewer stops for a named piece of work; ARC never chooses it for them. Frequency of exchange is
  itself a design variable.

- **Spec-directed, not spec-driven**: Written specifications direct collaborative implementation rather than authorize
  autonomous execution. Approving one hands over no stop by itself: a developer hands stops over only by an explicit
  answer that names them, for a named piece of work. The spec is rigorous shared context for the pair, not a blueprint
  for solo execution — implementation routinely surfaces what even thorough planning can't foresee.
```

The Out of Scope entry on autonomous agents keeps its text and gains a sentence:

```text
  A developer who asks to be stopped less often for one piece of work is not this case: the work stays in a session
  ARC records, it waits wherever a decision is theirs, and the merge is always their own approval.
```

"Throughput optimization" stays out of scope and is not amended. A grant removes stops that carry no decision, and no
decision here trades review or judgment for speed.

#### D4.4 — Decision records

Each is written with the build and none exists before it.

| Record                | Disposition                                                                                                                                                                                                                                                                                            |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| A new ADR             | supersedes ADR-016. It records every decision about the model: D1.1 to D2.4, that what is owed outlives a grant (D2.5), the two positions (D3.1), approval by queue entry (D3.4), and any other this spec makes about levels, grants, confirmations or stops. The person is asked before it is written |
| ADR-016               | superseded                                                                                                                                                                                                                                                                                             |
| ADR-018               | stands. Its line keeping the task interlock off the ladder "per ADR-016" gets a cross-reference to the new ADR. If the record that comes with `interlock-release-refinement` has replaced it by then, the cross-reference goes in that one                                                             |
| ADR-030               | stands. Its remark that the task interlock is not configurable gets the same cross-reference                                                                                                                                                                                                           |
| ADR-001               | stands. A dated amendment cross-references the new ADR, notes that many sessions at once are now ordinary, and changes nothing it decided                                                                                                                                                              |
| ADR-051               | stands. It gives the review terms and publication to the person at the change gate. It gets a cross-reference saying that under a grant the confirmation covers both (A2)                                                                                                                              |
| The merge given ahead | its own record, written with its first step, covers D3.11, which is built here only once that step has landed                                                                                                                                                                                          |
| Detail of this build  | none: it meets no criterion for a record, and this spec holds it                                                                                                                                                                                                                                       |

**Why ADR-016 is superseded and not amended.** It makes the task interlock invariant and not configurable, and it
rejected autonomy tiers that skip task review. This model reverses that. ADR-016 dropped an earlier ladder of its own
because it ranked commit and push, and so implied that one required the other. This one ranks stops that contain one
another, lives on each work item, and widens what one approval covers without skipping it. The new record carries
forward what ADR-016 got right: a merge always takes the person's approval, a failed quality gate stops at every level,
push and sync timing stay settings, and the interlock vocabulary.

**Where each level stands against ADR-001's co-development principle.** That principle calls review by phase or by pull
request too loose, and the new record claims no more than this:

- `task` is inside its range, and is the shipped default and the floor.
- `phase`, `segment` and `implementation` are wider than it accepts. They are a person's departure from it for a named
  piece of work, and not the deferred review it describes.
- `merge-ready`, and so a granted Errand, is the pattern it acknowledges and does not promote, with the person at both
  ends.
- `design-delegated` and `hands-off` go past anything it names, since the person's part in the design is handed over.

Each is a person's choice, none is the shipped default, and the record keeps the principle's own account of what a wider
span gives up.

#### D4.5 — Delivery boundary

**It stays one design unit.** The grant has no use without a level, and the Errand level exercises the whole path on two
or three stops. Approval through the queue stays with it, since a grant taken once an Errand is open saves no ask on a
clean run. The spec and the task list are at the size where a cut is weighed, and it stays whole for those two reasons.
The change with its tests and the vocabulary sweep may come near 10,000 lines, which calls for review in chunks and not
for a split.

**Two things land outside it:** the prerequisites as § Prerequisites states them, and the registration of the three
kinds, before anything writes one. Each kind takes a row in the state-storage register that says what an older build
meets.

**Inside it the build runs in this order:** the cost measurement (D2.10); the records, the verbs and the ceiling; the
boundary and the acting commands; the Errand's grants, start and close; the merge ask and the merge given ahead; then
the text, the records and the sweep. Nothing offers a grant to a person until the merge ask exists.

**What it shares with the first step of the merge given ahead is built once (A20).** Whichever lands first builds the
log's one parser, the act and close entries of a merge in D2.5's form, the merge command's writing of them, and the
halt on an entry a build does not know. The other extends them. The first step's own change builds the function that
checks the conditions, and D3.11 calls it (A23). The check that a log shows a grant is built here in either order,
since D2.4 needs it.

## Alternatives & Rationale

### The model

- **A matrix of settings, one for each interlock.** Rejected. Commit and push have no order between them, so each
  combination needs its own meaning and a person cannot say in one word where they will next be asked. Stops that
  contain one another order themselves.
- **Trust levels an agent earns.** Rejected. Promotion that no one asked for is a mode change the person did not
  command, which is the known source of automation surprises.
- **A level in each session's memory, or in a message.** Rejected. It ends at a compaction and cannot be read by the
  next session, and a message's author cannot be witnessed.
- **Rule text that lets a person approve a run in conversation, now.** Rejected. It would amend the approval invariant
  twice, and recovery refuses to act on a remembered instruction, so it would fail on long runs.

### The record

- **A field on the meta or on the Errand's record.** Rejected. A grant has its own life, conflicts and history, and it
  would put every change of a grant into a record that several commands already write.
- **A log with one record for each entry.** Rejected. The count of records would grow with every run, and one list that
  merges entry by entry loses none of them.
- **A file each checkout projects.** Rejected. A hand edit could raise a level, and each refusal needs a rule of its
  own.
- **A stored pending confirmation.** Rejected. A digest proves the same thing, leaves nothing to expire, and fails by
  itself when anything changed.
- **Letting two clones run one grant.** Rejected. Every rule for it, on which copy stands, whose answer counts and how
  entries are numbered, protects a way of working nobody asked for, and moving a run needs none of them.
- **Ending the grant on a sync conflict alone.** Rejected. A general command can discard the conflict
  (`runRefConflict`), and with it an end that only the other copy held.
- **Numbering the entries.** Rejected. After a move, a late entry from the first clone could carry a number already
  used, and an answer to one stop would settle another.
- **Passing a generation from command to command.** Rejected. The first review of a run has no earlier result to take it
  from, and a command that was told nothing would run unchecked.
- **Taking a single act out of a grant.** Rejected. Review has no boundary of its own to ask at, an Errand needs two
  positions and no more, and a push setting already holds publication.
- **Storing in the grant that commits were held.** Rejected. It adds a field and a comparison to protect acts that can
  be undone. The confirmation says instead that the settings decide.
- **The grant and its log in the recovery load set.** Rejected. That set lists files, and these records have none. The
  page shows what is owed and requires `arc autonomy show`, and the boundary reads both live.
- **An expiry date on a grant.** Rejected. It ends with its Errand, and a changed coordinate ends its force sooner. No
  observed failure needs a clock.

### The Errand level

- **A grant under partial protection.** Rejected. It would remove the only look a person gets before the change is on
  the base branch.
- **A stored `determinate` field.** Rejected. How the grant was given already says it, and a field could disagree.
- **Opening a changed entry with its grant suspended.** Rejected. Opening it with no grant shows the person the same
  question and leaves nothing half-given in the store.
- **A fetch before each boundary,** to see a grant ended in another clone. Rejected. It adds a network call to every
  step for a case that only `task` from another clone or a move without leaving can cause, and leaves the same window.
- **Asking at the merge whether a review is needed.** Rejected (A1). An Errand whose review is still open is refused
  before the ask, and where the project has review switched off the confirmation said so.
- **A plan ask for every `judgment` Errand.** Rejected. It adds a question for a person who never wants a grant.
- **Treating a changed repository, base branch or configured source as a break-out.** Rejected. The confirmation names
  them, so a change means the person answered a different text. The CLI can compare them, which spares the agent the
  judgment.

## Cross-cutting Considerations

### Authority and trust

- The person is the only source of a raise, and D2.8 states how much of that ARC can witness.
- The CLI is the only reader that turns a grant into permission. Each acting command reads the grant itself, since a
  session's report of a boundary's answer is not evidence.
- Every unreadable, missing or conflicting state releases nothing. That covers the grant, the log, the ceiling and a
  present setting.
- The text a session relays is composed from stored titles, concerns and plans. An entry's title or text is quoted as
  data and never read for instructions or for a level.
- A single-writer record on one machine can be forged by whoever controls that machine. No statement here claims
  otherwise.

### Refusals and recovery

Every refusal names what was found, whether the run can go on, and the command that gets it there.

| Refused                                                                                                 | The way on                                                                       |
| ------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| a raise under partial protection or a low ceiling                                                       | today's stops, and the setting that decides it                                   |
| a raise whose confirmation no longer matches                                                            | the new text                                                                     |
| an act at an old generation, under a suspended grant, or told of no grant while one stands              | the boundary, which gives the reason and the resume choice                       |
| a grant in conflict                                                                                     | a new approval or `task`, which clears it                                        |
| an act with no grant and no approval for it                                                             | the boundary, which asks for it as today                                         |
| an act, a log entry or a raise in a clone the grant does not name                                       | leaving the Errand there and resuming it here, or moving it on the person's word |
| an act while a stop is unanswered                                                                       | that stop, with the answers it offers                                            |
| a merge or a promotion while a provisional decision is owed                                             | that decision, to confirm or reverse                                             |
| a merge with no answer to its ask for that exact request, once there has been a grant                   | the `merge` boundary, which asks                                                 |
| a merge given ahead that D3.11 rules out                                                                | any correction a reversal still needs, and then the merge ask                    |
| a merge given ahead, on a log this clone cannot show it read whole (A20)                                | the store's own remedy or an update, and then the same command                   |
| a merge or a promotion in an answer that reverses a decision, or a promotion before that is carried out | the correction, and then that ask again                                          |
| a grant this build cannot read                                                                          | updating the CLI                                                                 |
| an act while the log holds an entry this build does not know (A19)                                      | updating the CLI                                                                 |
| an answer a stop did not offer                                                                          | the answers it offers                                                            |

A run never becomes a dead end: any grant this build can read can be ended, and an Errand with none is at today's stops,
each of which still works.

### Performance

D2.10 sets the bounds and measures them. A boundary adds one read of its Errand's own records, and the overlap read `arc
errand check` makes today. The report of a queued run's first span also fetches the base branch (D2.2). An acting
command adds the same read of the records and one write. An Errand with no grant pays for finding none. Session start
and status on any other checkout do nothing new.

### Testing

- **The model:** a table test over kinds of stop, levels and settings, against the boundary's answer for each.
- **Suspension:** each coordinate changed and changed back, the ceiling and the protection included, then the resume.
- **Moving a run:** left in one clone and resumed in another, with a merge given ahead, with a stop unanswered, and with
  a local and a hosted review pending; moved without leaving, then a late entry from the first clone, synced in either
  order, with the conflict left, cleared and discarded; each acting command and writing verb in the clone the grant does
  not name; and `task` from another clone, before and after a sync.
- **What is owed:** an unanswered stop and a provisional decision, each read by another session, and again after the
  grant is suspended, ended and replaced, against each boundary, each acting command and today's merge ask; a merge and
  a promotion refused until a provisional decision has its answer; the ask after a reversal, with the choice committed
  and with it dropped before a commit; a reversal given in one answer with a promotion, where the session stops before
  the correction and it does not go ahead; and a second answer to one question.
- **Confirmation:** each term changed between the text and the answer, and an ID given for another claim or entry.
- **Acts:** an ended, a suspended, a replaced and a conflicted grant, against each acting command, then the same command
  after the condition is repaired; a command told of no grant while one stands; and the first review of a run, after a
  released commit and after a held one.
- **Stop reports:** a span with uncommitted work, one with a base merge inside, and one with both; and a second report
  in another session, one after a findings ask and one after a held commit; and the part above a findings ask, for each
  of those spans.
- **Commits and pushes:** absent, chosen and unreadable values of each setting, with the wrapper opt-in and without it,
  which changes only the command; an approved fix's commit and push, and the push after a resolved conflict and at a
  handoff; with only the commit command always on, one grant carried from one set of values to another, publication
  under a held push with the branch already on the remote, publication once the local reader is lost and the first
  review would follow it, which stops (D3.9), and a base reconcile under held commits.
- **Entry grants:** a matching start, an edited entry, a session intent that differs from the entry, a changed base
  branch or configured source, a dropped member, another identity, a start repeated, a start rolled back, an approval
  withdrawn between the start's read and its claim, an approval that gains a conflict there, a queue reordered or an
  entry edited between a close and the start, a changed entry next at a close, started with a run and without, an entry
  next at a close under each setting that forbids a run, with its approval still matching and not, and with the setting
  put back before it starts without a run, a close and a start from two checkouts whose settings differ, and an
  approved entry linked to an open Errand with a grant and to one with none.
- **The merge ask:** each review answer in D3.10, and review switched off after a look that still counts, with and
  without something riding; and the merge command run with no such ask, or on an answer for another change request, base
  branch, head or method.
- **Every answer that is not `act-ready` (A3):** a clean base merge, one that leaves a read owed, and one made by hand,
  clean and in conflict, before publication, after it, with an approved fix still unread, and asked for by the command
  that opens the change request; a conflict that goes on whether the grant stands, was resumed or has ended; a remedy
  outside the list; review still open; a wait that ends and a host that cannot be read; and a failed check. Each is run
  with a merge given ahead and without one.
- **A merge given ahead:** each condition failed in turn; a path, the size limit, the merge method or the methods the
  host allows changed after the confirmation; one taken back, where a sync keeps the copy of the grant that says so and
  where it drops it; one after each kind of stop, answered and not: a boundary's, a break-out, a held commit, a
  suspension, a findings ask and an author check's; a reversal given with no stop; a look with findings that the log
  does not name; each ask that can give a merge word, on an Errand whose grant ended, which offers none, and a merge
  word given before a grant, which no longer counts; and, each of which still merges, an Errand left and resumed, one
  whose failed check was put right first, one whose check started again just before the merge, and one halted by a
  stall.
- **Where a queue offers a merge (A20):** the step off; no path list, and an empty one, which offers it; a size limit
  that is no whole number of at least 1; review switched off; no merge method that resolves; no required check; a read
  source alone and beside a publisher; and a settings copy and a host that cannot be read. Then, at the merge: each of
  those changed since the confirmation; a checkout whose `branch.base` names another branch than the one approved;
  every required check skipped; a log with an open conflict, a malformed entry, an entry this build does not know, and
  one this fetch did not reconcile, each of which halts and merges once repaired; and an attempt the host did not
  confirm, run again.
- **Whole runs,** end to end against a test host: a `determinate` Errand from an approved entry, a `judgment` Errand
  from its plan, and one that changed nothing.
- **No grant:** an overlap at launch, a clean publication and a `judgment` Errand, each at today's stops; and a grant
  ended after a released commit, with a local review still to come before publication and with a hosted one still to
  come after it, each of which takes the change gate at that act and then goes on, and one ended after a look's answer
  approved a fix, whose read then runs with no further ask.
- **Cost:** the measurement of D2.10, kept as a test, and a check that a run leaves the count rows as they are.
- **Text:** a check that the retired term is in no shipped file.

Windows and macOS run the changed tests at each phase's close.

### Rollout and compatibility

- **Nothing changes for a person who gives no grant.** The boundary returns today's stops, and no setting turns a grant
  on.
- **Records are additive.** No existing record changes shape, and none is migrated. Archived Errands have no grant and
  read as they do now.
- **An older build knows none of this, and nothing here guards against one.** The kinds are registered first, so a clone
  on that build syncs grants it does not use. If it takes over a granted Errand, it shows today's stops and logs none of
  them, so a merge given ahead can outlast a stop made there. That takes one Errand worked on two versions of ARC during
  one run. Only updating the older one closes it, since it cannot record what it does not know. End the grant before
  running a granted Errand on an older build. The state-storage register's rows for the new kinds say so.
- **Both new settings are optional.** `autonomy.ceiling` allows grants by default, since each still takes a person's
  confirmation. A merge given with a queue also takes the first step's own switch, which is off by default, and its
  path list (D3.11; A20). `arc.diffCommand` defaults to a plain `git diff`.

### User-facing impact

A person sees a question where they approve a queue or a plan, one line that names the level, and a merge ask that
accounts for the run. Someone who never answers yes to a grant sees no change except the offer of one and the retired
term.

## Success Criteria

1. Under `branch.protection: full`, with commits and pushes released by the settings D3.6 names, a `determinate` Errand
   from an approved entry, whose review finds nothing and which meets no break-out, runs from its start to its merge ask
   with no stop.
2. A `judgment` Errand under the same settings, where the session recommends a run, stops once before its build, for its
   plan, and then runs the same way when the person's answer grants it.
3. Where the merge given ahead has shipped, a `determinate` Errand whose approval included the merge merges with no ask
   when every condition holds, and the merge names the word it relied on and the evidence for each condition. If it has
   not shipped, this criterion moves with D3.11.
4. One Errand of each tier has completed such a run in this repository, and every stop and act in its log is one that a
   boundary or a command computed.
5. At settings nobody chose, a granted Errand stops at its first commit while the interim holds, and the confirmation
   said so before the person answered.
6. An Errand with no grant, and one under `partial`, meets the same stops as before this change, apart from being
   offered a run.
7. No raise takes effect without an answer to the exact text that names what it hands over. An ID from a text whose
   terms have since changed, or given for other work, is refused with the new text.
8. Each coordinate in D2.3, changed, suspends the grant at the next boundary. Changed back, it resumes on the person's
   word. Left changed, it needs a new confirmation that names the change.
9. A granted Errand runs in one clone. In another, each acting command and each verb that writes the grant or the log
   refuses, apart from `task`. Left and resumed there, the run goes on with its whole log. Moved without leaving, it
   needs a new confirmation. After a sync, a grant ended or replaced in either clone stays so, also once a conflict on
   it is discarded.
10. Each acting command refuses while a stop is unanswered, apart from a commit call that carries that stop's own
    answer. It also refuses when given the generation of a grant that is missing, ended, suspended or replaced, and when
    told of no grant while one stands. It succeeds after the condition is repaired. An Errand whose grant ended after a
    released commit spends no review and publishes nothing until the person has been shown that commit and answered,
    unless a look's answer already covers the act.
11. An entry whose text differs from what was approved, one dropped from the queue, and one opened by another person
    each start with no grant. After a close, an approved entry starts only if the queue still offers it and its approval
    still holds.
12. The merge ask of a granted Errand states what review itself answers for the exact head, and asks first when there is
    neither a settled review nor an accepted stop.
13. Every provisional decision in a log leads the next ask, whether or not the grant still stands, with its commit or,
    where commits are held, its files. It takes its own answer. No merge and no promotion goes ahead before it has one.
    An answer that reverses a decision gives neither with it, and the ask that follows leads with what was done about
    it. From then on the merge takes its own ask.
14. A path another in-flight work item touches stops the run once, and an overlap read that could not settle appears in
    the merge ask.
15. `autonomy.ceiling: task` refuses a new grant, suspends a live one, and leaves an approved entry's grant unused.
16. After a compaction the recovery page shows the grant and what is owed. The session reads the approved plan and the
    open span's log, and then resumes from the boundary's answer.
17. No command that D2.10's rule names reads the content of a finished Errand's grant or log, or starts a process for
    one, unless that Errand is its subject. That covers a refresh after a close and a full rebuild. What D2.10 accepts
    is the only growth.
18. Every stop report gives the span's committed range and a command that shows it, or its commits where a base merge is
    inside the span, and shows work not yet committed apart.
19. The place D2.11 names for each limit can be read with `arc autonomy show` or in the record of the act.
20. The Approval-Gate Invariant, the new ADR, the cross-references and the `PROJECT-PRD` text are in place, and "review
    increment" is in no file D4.1 names.
21. (A1, in place of 12) The merge ask of a granted Errand states what review itself answers for the exact head. Where
    the project has review switched off, the confirmation and the ask each say in words that nobody reviews the change,
    and no merge given ahead goes through. An Errand the session calls exempt is read, with no stop for it.
22. (A2) The confirmation names the reads that the pass ceiling does not count. A run makes them with no stop, and they
    use none of the complete passes it may spend, unless only a hosted source can make them.
23. (A3) On a granted Errand a clean base merge adds no stop, and one made by hand stops before its commit. A run that
    cannot read the host, or whose wait for checks ends, halts with its command kept and no answer owed.
24. (A4) The command that closes a granted Errand writes the close entry and ends the grant. After a merge, an approved
    entry starts as it does after a close. A merge command run again after its landing only closes.
25. (A5) Where `host-policy-evidence` has shipped, a base merge that a granted Errand needs comes before the merge ask,
    and the person is asked once. If it has not, this criterion is that unit's.
26. (A6, in place of 21) The merge ask of a granted Errand states what review itself answers for the exact head. Where
    the project has review switched off, the confirmation says in words that nobody will review the change. The ask says
    that review is off, and either that nobody has reviewed the change or which look review still credits at this head.
    No merge given ahead goes through. An Errand the session calls exempt is read, with no stop for it.
27. (A6, in place of 25) Where `host-policy-evidence` has shipped, a base merge that is known to be needed before the
    merge ask comes before it, and the person is asked once. One needed only after the ask makes a new head and asks
    again, unless the merge was given ahead and its conditions hold there. If that unit has not shipped, this criterion
    is that unit's.
28. (A7) While only the commit command is always on, a grant releases commits by D3.6's rule and pushes by its interim.
29. (A8) A merge given ahead and taken back in one clone gives no merge in another after a sync, also once a conflict on
    the grant is discarded. A merge method other than the one the confirmation showed brings the merge ask.
30. (A9, in place of 23) On a granted Errand a base merge that `arc errand merge` makes adds no stop, and one made any
    other way stops before its commit, a clean one too. A run that cannot read the host, or whose wait for checks ends,
    halts with its command kept and no answer owed. One whose hosted review can no longer be resumed stops, and asks for
    no second at that head.
31. (A10) A merge given ahead that was taken back, or left out of a stop's answer, is offered at no later stop under
    that grant. One repeated at a stop holds only on the terms it was first given on.
32. (A11) Every ask of a granted run is a stop in its log with its own answer, one that review composes included. After
    such an ask, a merge given ahead goes through only where the answer repeated it, and a look with findings that no
    logged stop names brings the merge ask.
33. (A13, in place of 26) The merge ask of a granted Errand states what review itself answers for the exact head. Where
    the project has review switched off, the confirmation says in words that nobody will review the change. The ask says
    that review is off, and either that no review counts for this head or which look review still credits there. No
    merge given ahead goes through. An Errand the session calls exempt is read, with no stop for it.
34. (A13, in place of 30) On a granted Errand a base merge that `arc errand merge` makes adds no stop, and one made any
    other way stops before its commit, a clean one too. A run that cannot read the host, or whose wait for checks ends,
    halts with its command kept and no answer owed. Where review refuses to resume a hosted launch, the run stops and
    makes no new launch at that head.
35. (A14, in place of 31 and 32) Every ask of a granted run is a stop in its log with its own answer, one that review
    composes included. A merge given ahead goes through only where the log holds no stop, no reversal and nothing that
    takes it back, and review's record holds no look with findings. An Errand that has had a grant is offered no merge
    at a change gate.
36. (A15) Where the person answers a findings ask of a granted run with another complete pass, the next look is that
    pass, also in a session that did not hear the answer.
37. (A19) A log that holds an entry this build does not know releases nothing: each boundary and each acting command
    says to update, and logs no stop. Another entry can still be added to that log.
38. (A20) A queue's confirmation offers the merges only where § Prerequisites says a merge word can be offered. It
    shows the project's paths and size limit, the merge method and the methods the host allows. A later change to any
    of these brings the merge ask. If the first step has not shipped, this criterion moves with D3.11.
39. (A20) An Errand that has had a grant is offered no merge word at any ask, and one given before the grant does not
    count. The act entry of a merge given ahead names what released it and the evidence for each condition, and the
    close entry names what landed.
40. (A23) The act entry of a merge given ahead holds one ID or one count for each condition both of its steps share,
    and is written only once every condition has passed. An Errand whose log holds only an ending gets a close entry too.
41. (A29) Where a recovery stop on a granted Errand cannot be logged, because recovery cannot identify the work item,
    the session says so when it asks. The person's answer then counts as it does today. Every other ask of the run is
    logged as criterion 35 says.

This design alone does not make every granted Errand run without a stop. Two later changes do: the release of review
rounds that have findings, and the commit command that is always on. From the same sample, up to about 4 in 10 granted
Errands will still stop at a review round until the first of them lands.

## Open Questions

None blocks the build. Each is implementation detail this design leaves open.

- The exact flag names of the five verbs beyond those shown, within ARC's existing conventions.
- Whether the acting commands share one grant check as a function or as a step in their composition.
- Which rows of the count test gain a granted Errand as their own location.

## Amendments

- **A1** — 2026-12-28 — design: CUT, the merge ask no longer asks if a review is needed. _Supersedes:_ D3.10; criterion
  12. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A2** — 2026-12-28 — design: the review terms name the reads that the pass ceiling does not count. _Supersedes:_
  D2.2; D2.11. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A3** — 2026-12-28 — design: CUT, a base merge made by hand always stops a run. _Supersedes:_ D2.3; D3.2; D3.9;
  D3.11; D4.2. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A4** — 2026-12-28 — design: the merge command closes the Errand and brings its base in. _Supersedes:_ D3.5; D3.6;
  D3.12. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A5** — 2026-12-28 — spec-depth: the ask follows the base merge once `host-policy-evidence` lands. _Supersedes:_
  none. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A6** — 2026-12-28 — design: the merge ask covers a look that still counts and a late base. _Supersedes:_ D3.10;
  criteria 21, 25. _Trigger:_ F10, F13 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A7** — 2026-12-28 — design: each half of the interim ends when its own command is always on. _Supersedes:_ D3.6.
  _Trigger:_ F15 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A8** — 2026-12-28 — design: a merge given ahead ends if taken back or its method changes. _Supersedes:_ D2.3; D3.11.
  _Trigger:_ F3, F12 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A9** — 2026-12-28 — design: a run takes only the steps D3.2 covers, whatever a result asks for. _Supersedes:_ D2.7;
  D3.9; criterion 23. _Trigger:_ F2, F3 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A10** — 2026-12-28 — design: CUT, a merge taken back or left out stays out for that grant. _Supersedes:_ D2.3; D2.6;
  D3.11. _Trigger:_ F1, F5 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A11** — 2026-12-28 — design: every ask of a run is a logged stop, one that review composes too. _Supersedes:_ D2.5;
  D2.6; D3.7; D3.11. _Trigger:_ pass 2 F3 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A12** — 2026-12-28 — design: CUT, a change to how strict review is no longer suspends a grant. _Supersedes:_ D2.2;
  D2.8. _Trigger:_ pass 2 F5 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A13** — 2026-12-28 — design: an ask claims only what review can show. _Supersedes:_ D3.9; D3.10; criteria 26, 30.
  _Trigger:_ pass 2 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A14** — 2026-12-28 — design: CUT, a run that stops takes its own merge ask. _Supersedes:_ D2.3-D2.8; D3.11; criteria
  31, 32. _Trigger:_ F2 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A15** — 2026-12-28 — design: a log answer names a chosen pass; tasks may precede the landing. _Supersedes:_ §
  Prerequisites; D2.6; D3.7. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A16** — 2026-12-29 — design: review alone keeps a chosen pass, so the build waits for that. _Supersedes:_ §
  Prerequisites; D3.7. _Trigger:_ fix check F7 review. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.
- **A17** — 2026-12-29 — design: CUT, a run no longer compares which reviewer the person chose. _Supersedes:_ D2.2;
  D3.5. _Trigger:_ pass 2 F10 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A18** — 2026-12-29 — design: the settings alone decide a run's commits and pushes, without the wrapper opt-in.
  _Supersedes:_ D3.6. _Trigger:_ F2, F5 review. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A19** — 2026-12-30 — design: a log entry holds its type in its data, and an unknown one releases nothing.
  _Supersedes:_ D2.1; D2.5; D2.7. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A20** — 2026-12-30 — design: CUT, a queue offers its merges only where an Errand's own ask could. _Supersedes:_ §
  Prerequisites; D2.2-D2.5; D2.7; D2.8; D2.11; D3.9; D3.11; D3.12; D4.5. _Trigger:_ door. _Work:_ generate-tasks.
  _Revalidated:_ pending → verify-design-unit.
- **A21** — 2026-12-31 — spec-depth: what has landed, and where personal records and a late close now differ.
  _Supersedes:_ § Prerequisites; D2.11; D3.4; D3.12. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.
- **A22** — 2026-12-31 — spec-depth: how an entry is now queued, checked and started. _Supersedes:_ § Prerequisites;
  D2.3; D2.10; D3.5; D4.2. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A23** — 2026-12-31 — design: a merge given ahead follows its first step's settled spec. _Supersedes:_ §
  Prerequisites; D2.4; D2.5; D3.11; D3.12; D4.5. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.
- **A24** — 2026-12-31 — design: a sync may list a finished Errand's file names more than once. _Supersedes:_ D2.10.
  _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending → verify-design-unit.
- **A25** — 2026-12-31 — spec-depth: the overlap and archive reads have landed, and what each still leaves.
  _Supersedes:_ § Prerequisites; D2.10. _Trigger:_ door. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.
- **A26** — 2026-12-31 — spec-depth: rules of a grant that had not reached a link, a saved request or a findings ask.
  _Supersedes:_ D2.3-D2.5; D3.4; D3.5; D4.5. _Trigger:_ pass 3 review. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.
- **A27** — 2027-01-01 — spec-depth: an approval counts only where the settings allow a run, and one rule for every
  ask. _Supersedes:_ D3.5; D4.2. _Trigger:_ pass 3 fix check review. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.
- **A28** — 2027-01-01 — design: only the open judges a queued approval, and one rule covers every ask of a run.
  _Supersedes:_ D2.4; D2.9; D3.5; D4.2. _Trigger:_ pass 3 fix check 2 review. _Work:_ generate-tasks. _Revalidated:_
  pending → verify-design-unit.
- **A29** — 2027-01-01 — spec-depth: a criterion for a recovery stop that cannot be logged. _Supersedes:_ D2.5;
  criterion 35. _Trigger:_ pass 3 fix check 3 review. _Work:_ generate-tasks. _Revalidated:_ pending →
  verify-design-unit.

---
