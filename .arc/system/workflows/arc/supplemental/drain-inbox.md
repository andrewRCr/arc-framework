---
purpose: Triage the personal inbox by command, asking a person once and only for decisions, then review the project inbox's due entries ten at a time, check the project's order of work and the person's own, and hand chosen work to run-errand.
audience: agent
arc:
  methods:
    - route-discovered-work
    - assess-parallel-fit
---

# Workflow: Drain Inbox

The body of the `arc-housekeep` skill. It has three steps: a **triage** that gives each entry of the personal inbox its
place, a **review** that asks a person about project inbox entries nobody has answered about for a while, and a check of
the **direction**, the project's order of work and the person's own, which repairs names and clears what has shipped by
itself and asks once about the rest. What each place means is in [Session Operations Strategy][places] § INBOX.USER, and
what a direction document holds is in [Planning Module Strategy][direction] § Direction.

Housekeeping places work and never runs it. Work the person wants now goes to [`run-errand`][run-errand] once
housekeeping has finished. Every write is one store write from the checkout in hand; no branch, pull request, or merge
carries it.

Run it between design units, or during one when captures have built up. Commands refuse an entry that another session
changed, moved or started after it was read, and a personal entry that is in its person's queue, so other sessions can
keep capturing and starting work meanwhile.

## Triage

### 1. Read the inbox

Read `arc inbox personal --triage --json` once. It returns:

- `undecided`: the entries to place, each with its `version`, which every write takes, and its `pastRemovals`. An entry
  that was removed before and has come back needs the reason it went.
- `setApart`: entries that no triage places yet, each with its reasons.
- `queue`: the person's Errand queue, with its `version` and `conflicts`. A member with `gone` has left its inbox, and
  `gone` says where it went, when that is known. When its `state` is `refused`, ARC cannot tell which entries are
  queued: put the repair in the ask, carry it out before any move, then read this again and leave what is queued.
- `units`: each design unit the entries name, under `items`, with its owner, its state and its `scopeWindow`.
- `warnings`: what could not be read. Draw no conclusion about it.

If the read is refused, surface the condition, apply its remedy, and read again. Run a remedy that only reads at once.
One that writes belongs in the ask (§ 3).

Settle what is set apart by its reason:

| Reason      | What to do                                                                                                                                                      |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `queued`    | Leave it, whatever other reason it has: the person has chosen it. Place it again only when they ask, and take it off the queue first                            |
| `in-flight` | Leave it with the Errand named, whatever other reason it has: that Errand works from it, and takes it out when it closes                                        |
| `survivor`  | It was edited after it moved. Compare it with the copy at `home`, and put it in the ask with what a carry would add or drop, or that you can read no copy there |
| `conflict`  | Give the reason in the report, with `arc status --conflicts`, which lists each open conflict                                                                    |
| `malformed` | Repair the line the reason names in the inbox's file when the meaning is plain, save with `arc save`, and read the list again; otherwise ask                    |

### 2. Plan a place for each entry

This pass writes nothing.

**Method fire-point** · [route-discovered-work][route-discovered-work], for each undecided entry:

```yaml
route-discovered-work:
  entry: each undecided entry, with its WU_Target and _Shapes_ when present
  door: drain, routing a capture
```

- **Check each entry against the code first.** These lookups only read, so run them side by side. Count the answers
  against the entries, since a lookup can come back short, and repeat any that is missing.
- **Answer the method's four record questions for every entry,** one filed as an Errand included.
- **Under `pm.mode: external`,** decided work goes where the project's convention says, which takes the project inbox's
  part in this plan. Nothing new joins the project inbox.
- **For the project inbox,** compare the entry with those in its area that `arc inbox project --json` lists, and with
  the open Errands whose descriptions are under `.arc/active/in-flight/errands/`. That folder holds everyone's only when
  `git config arc.inflightView` prints `all`. Otherwise it leaves out other people's and paused ones, so say in the ask
  and in the report that those were not compared. Two that describe one thing are a duplicate to merge. Then choose its
  `Kind`, its `Area` and any `Waits on`, and write the one sentence that says what goes wrong and for whom.
- **For a design unit nobody has started,** ask what waiting costs and what the unit is waiting for. When the entry
  cannot wait, and the part that hurts now passes the method's test for an Errand by itself, plan a split: that part
  becomes an Errand, and the design question goes to the unit. When no part does, ask whether to plan the unit sooner.
- **For a new design unit,** group the entries that share one concern. Settle its commitment level, priority and cohort,
  and its `Class` when it is planned, which `arc stub` requires.
- **For work worth running now,** collect the paths it would touch and apply
  [`assess-parallel-fit`][assess-parallel-fit] (the overlap read only). An overlap is advice for the ask, never a reason
  to stop:

  ```bash
  arc errand check --target <path>... --json
  ```

### 3. Ask once

First set aside what never goes ahead by itself, whatever its answers. A queued entry stays where it is until the person
asks. An entry that still carries `Hold`, and every late edit, go on the second list. Never remove a late edit before
the person answers: it may be the only copy of its text.

Then sort the rest into two lists.

**Goes ahead without asking:**

- a move to the project inbox, when all four record questions are clearly No and the entry was filed as an Errand;
- a move to a started design unit that clearly owns the entry, when at least one of the four is clearly Yes, the entry
  was filed as spec-worthy, and the unit's `scopeWindow.window` is `open`. When it is `null`, run the command its `ask`
  gives, which reads the window from the unit's checkout. With no `ask`, give its `reason` and put the move on the
  second list, until the unit's session or owner confirms its position;
- a move to a design unit nobody has started, by the same test, when you can say why nothing is lost by waiting.

**Stops for the person: everything else.** The usual ones are:

- a decision, an unclear home, a new design unit, a split, or a fold;
- what becomes of the entries that still carry `Hold`, asked once about them as a group;
- a decline, a removal for any other reason, or a merge of duplicates;
- an entry for an unstarted unit where waiting costs something, or you cannot tell. The person may waive this one for a
  named unit during this triage;
- a queue conflict, a damaged queue to replace, or a queue member to drop because its entry has gone;
- a late edit, with what its carry would add to the copy at its home or drop from it, or that you can read no copy
  there;
- a message to a live design unit's session;
- entries worth running now.

Carry out the first list (§ 4), then put the second to the person. When they asked to see every move first, put both.
Then nothing on the first goes ahead before they answer.

> [!IMPORTANT]
> `workflow-interlock`: Stop before carrying out anything on the second list. Put all of it in one ask, grouped by
> design unit or by cause, each with your recommendation, its evidence, the four answers where the line between an
> Errand and a design unit is unclear, and any horizon advisory verbatim; await the person's answers before writing.

In the same ask, for each backlog unit that receives an entry and already held some, show the `retriage` offer that
`arc inbox <list> --json` reports, with the unit's UID as the list when its slug is `personal` or `project`.

### 4. Carry it out

Write by command, in sets where the command takes one. Mark with `decided` each move and edit the person answered about,
and no other: it is what restarts an entry's review.

**Moves** go in one request, `arc route --file <file | ->`:

```json
{"schemaVersion":1,"entries":[
 {"id":"<id>","from":"personal","expectedVersion":"<version>","to":"project","kind":"Fix","area":"<area>",
  "opening":"<one sentence>"},
 {"id":"<id>","from":"personal","expectedVersion":"<version>","to":"<unit>","shapes":"<decision or section>",
  "decided":true}]}
```

Just before a move to a design unit, started or not, read `arc status <slug> --json` again, and put the entry in the ask
when the unit's window is no longer `open`.

**Edits** use `arc entry edit --file <file | -> --json`, with `in` for the source list. For **removals** use
`arc entry remove --file <file | -> --json` with `from`, one list to a request, each with `as` and `reason`. A set that
exits 1 with `state` `refused` wrote nothing: apply its remedy and send it again. Otherwise it landed except for the
entries marked `left`, each with a reason and a remedy. When only the entry's version changed, compare it as it is now
with what you judged: go again at the version found if the plan still holds, and otherwise plan it again. Take one the
person answered about back to them.

- **A split** replaces the entry where it is, with
  `arc entry split <id> --in <list> --expected-version <version> --file <file | -> --json`. Then each part moves by its
  own ID and version.
- **A new design unit** is created first with `arc stub`, as the method's binding says, and takes its entries by moves
  marked `decided`. It stays even when none arrives.
- **A fold** moves the entry to the unit's list first. List it again there, since a move gives it a new version, and
  plan it again if it no longer says what was decided. Then work its text into the draft, run `arc check increment`,
  save with `arc save`, and confirm that `arc status --json` shows a ready projection with no `files` or `copies` for
  that record, and that the draft holds the text with no unresolved ARC conflict block. Only then remove the entry from
  the unit's list as `folded`.
- **A merge** edits the entry that stays first, with the text of both (`text`). Then remove the other as `folded`, with
  `kept` as the one that stays and `keptVersion` as the version the edit returned. If the edit is refused, remove
  nothing. An entry of the project inbox or a unit's list cannot go in favor of a personal one: move that one first.
- **A late edit** the person wants carried moves to its `home`, with `homeVersion`, the version its copy is listed at
  there. When they release a queued one, take it off the queue first, with a queue set of its own, written as § 7
  shows. An open Errand, or a started unit that someone else owns, takes the edit under a new ID: report the one the
  result gives. With no copy there, carry out the person's answer as the method's binding says for survivors.
- **An entry placed outside ARC,** as decided work is under `pm.mode: external`, stays until its new home holds it. Then
  remove it as `folded`, with that home's name or link in the reason.
- **An entry the person leaves** stays as it is, undecided, and comes up at the next triage.
- **A message** to a live unit's session goes out once its entry has arrived, by the method's § Live target.

**A backlog unit's own list**, when the person took up its offer or asks for it, goes through the same plan, lists and
ask:

```yaml
route-discovered-work:
  entry: each entry in the backlog unit's list
  door: drain, re-triaging a backlog stub
  host: the backlog unit
```

An entry there counts as filed spec-worthy, so one whose four answers are all No goes in the ask. Anyone moves or
removes an entry of a backlog unit's list. Only its owner edits or splits one there, so ask them.

## Review

### 5. Review the project inbox

Read `arc inbox project --review --json`. When its `state` is `refused`, it says nothing about the list: surface the
condition and apply its remedy as § 1 says, then read again. `malformed` names each entry that ARC could not read.
Repair it as § 1 says and read again, and name in the report any you could not. `entries` holds what to ask about, in
the order to take it. When there is nothing, go on to the list's size, below.

Take ten at a time. Check each against the code, and recommend by the first row that fits:

| The entry                                                          | Recommend                                         |
| ------------------------------------------------------------------ | ------------------------------------------------- |
| Is no longer true                                                  | Remove, as `done` or `declined`                   |
| Waits on something still open                                      | Keep: nobody could have chosen it                 |
| Waited on something now over                                       | Keep and clear the wait: this is its first chance |
| Waits on something unknown                                         | Ask what it waits for now, then as above          |
| Is a decision with one answer you can defend                       | That answer                                       |
| Protects something you can name, such as a defect that still bites | Keep, and say what                                |
| Is none of these                                                   | Decline                                           |

> [!IMPORTANT]
> `workflow-interlock`: Stop before keeping, changing or removing any of the ten. Present each with its opening sentence,
> its age, any past removal, your recommendation and its evidence, and say how many remain; await the person's answers
> before writing.

- **Keep** with `arc entry edit --file <file | -> --json`, `decided` set. Add an `opening` when the entry has none, and
  clear a wait that is over with `"clear":["Waits on"]`.
- **Remove** with `arc entry remove --file <file | -> --json`, with the kind and the person's reason.
- **A decision they make** goes into the entry: edit it with the answer in its text and the kind it has now, `decided`
  set. Remove it as `done` when the answer leaves nothing to do, or move it when the answer sends it elsewhere.
- **One they do not answer** stays due. Nothing leaves without an answer.

Go on to the next ten while entries remain that this run has not asked about, or until the person stops. Ask about each
at most once in a run.

`entries` with the `group` `not-due` are there because the list is past half of the most it can hold (`size`). Once the
due ones are done, go on with them the same way until the list is back under half, the person stops, or all have been
asked about; read `--review` again to see its size. When it is still over half then, or was with nothing to ask about,
say so and name the largest entries of the whole list, which `arc inbox project --json` gives.

## Direction

### 6. Check the order of work

Read `arc direction --json`, then `arc direction --personal --json`: the project's order, and the person's own. This
step passes over a document whose `kind` is `absent`. When a read is refused, surface the condition, take its remedy as
§ 1 says, and go on with the other document. In this step a remedy that writes joins the ask below.

**Repair the names that the records settle,** without asking. For each name that a flag is about, run
`arc direction check <name> --json` for the project's order, and `arc direction check <name> --personal --json` for the
person's own. When its `answer` has a `repair`, `order.entries` gives each entry that holds the name and its new `Work`
line under `work.after`. Leave each entry with `work.after: null` or a conflict out of the request and include it in the
ask. An entry with several such names gets one line with all their repairs. If there are edits, send each entry once,
in one request for each document, by `arc entry edit --file <file | -> --json`:

```json
{"schemaVersion":1,"entries":[
 {"id":"<id>","in":"project-direction","expectedVersion":"<version>","work":"<names>"}]}
```

`<names>` is what the line holds after its label: names in backticks, with a comma between two. The person's own
document is `personal-direction`. § 4 says what to do about a refusal or an entry marked `left`.

**Then clear what has shipped,** without asking. Run `arc direction tidy --json` once: it goes through both documents
and takes out each entry whose named design units have all shipped. When it exits 1, a document or an entry in it was
not updated. Include a conflict that blocks tidy in the ask below. Handle other remedies as above, and run tidy again
once they are done.

**Ask once about the rest.** Read both documents again. When no flag is left and no `confirmation.due` is true, go on to
§ 7. Otherwise recommend an answer for each flag:

| Flag                                                  | Recommend                                                                                                                      |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| A name that means several units, or a cohort          | The unit or units that the entry's text means                                                                                  |
| A name whose record cannot be read or is missing here | The remedy that `answer` gives, under `gaps` for a missing one                                                                 |
| Any other name                                        | The unit that has the work now, the line without the name, or no entry                                                         |
| `outcome-empty`                                       | Remove it as `done` when what it wanted is reached. Otherwise keep it, and add the entry it lacks                              |
| `by-passed`                                           | The outcome's new date, or its removal when it is reached                                                                      |
| `unit-in-no-entry`                                    | An entry for the running unit, with its outcome, its place and the reason, or its name in an entry that already wants the work |
| `work-on-outcome`                                     | The names in an entry beneath the outcome, and `Work` cleared from it                                                          |
| `outcome-field-on-entry`                              | The field on the outcome when it belongs there, and cleared from the entry                                                     |
| `conflict`                                            | The text to keep, from the two versions that its remedy shows                                                                  |
| `order-unconfirmed`                                   | Whether the order still holds, as below                                                                                        |

For each document whose `confirmation.due` is true, the ask also shows the whole order, as `arc direction` prints it
(with `--personal` for the person's own), and asks whether it still holds. Keep the version printed with it.

> [!IMPORTANT]
> `workflow-interlock`: Stop before any other change to either document, and before confirming either order. Put
> everything in one ask, the project's order first and then the person's own: each flag with what it is about, your
> recommendation and its evidence, and each order that is due; await the person's answers before writing.

Carry out the answers in this order:

- **Confirm** each order that still holds, before any other answer changes its version:
  `arc direction confirm --expected-version <version> --json`, at the version you showed, with `--personal` for the
  person's own. `changed-document` means that the order is no longer the one they saw: show it as it is now, ask about
  that alone, and confirm it at the version shown then. When their answer changes the order, make that change first,
  then show the result and confirm it the same way.
- **Edit** with `arc entry edit --file <file | -> --json`, as above, with `work`, `why`, `by`, `doneWhen`, `clear`, or a
  place (`before`, `after` or `under`). **Remove** with `arc entry remove --file <file | -> --json`, `from` the
  document, with `as` and the person's reason. `decided` has no use here.
- **Add** an entry with `arc route --to <direction> --under <outcome>`, the entry on stdin.
  `arc route --to <direction> --template` prints its shape, and `--before <id>` or `--after <id>` gives another place.
- **Settle a conflict** in the document's file, as its remedy says. Then check the names still flagged on that
  document again, repair the entries that now have replacements as above, and run `arc direction tidy --json` again.
- **Leave what they do not answer.** It comes up at the next housekeeping.

The person's own order belongs to them. Show it to them, and unless they ask, put nothing from it in the project's
document, in a reason given there, or in any other shared record or message to anyone else.

## Close

### 7. Queue what runs next

Write the queue only when it changes: work the person chose to run, a conflict they settled, or a member to drop. Read
`arc errand queue --json` just before the write, keep its members in order, and add each chosen entry once at the end.
To drop a member because its entry had gone, first read the triage again, and keep the member unless it still has
`gone`. Under `pm.mode: external` only a personal entry joins:

```json
{"schemaVersion":1,"expectedVersion":"<queue-version>",
 "members":[{"inbox":"personal","id":"<queued-id>"},
  {"inbox":"personal","id":"<new-id>","expectedVersion":"<entry-version>"}]}
```

Set it with `arc errand queue set <file | ->`. `expectedVersion` is `null` when there is no queue. An entry that joins
carries the version it was listed at, and a member already there needs none.

- `queue-changed`: another session changed the queue. Read it again, make the same change to what it lists now, and set
  again.
- `entries-refused`: nothing was written, and `left` names each entry that could not join. Take one whose text changed
  back to the person.
- `queue-conflicted`: two clones changed the queue differently. Set the members as the person settled them. `settles`
  names the `id` of each conflict they decided and no other: take one they have not seen, or whose versions changed,
  back to them. One that gives a `reason` in place of two versions is repaired first, by its own remedy.
- **A damaged queue** is replaced only on the person's answer. Read it again first: if it now lists, or is refused at
  another `foundVersion` or with other `conflicts` than they decided, take it back to them. Otherwise pass that
  `foundVersion` as `expectedVersion`, and give every member its entry's version. `settles` follows the rule above.

### 8. Report and hand on

Report in one place:

- each move made without asking, with its four answers and whose list it joined, and for an unstarted unit why nothing
  is lost by waiting;
- what the person decided, and what was done about it, with each message sent;
- what was left, and why: entries still undecided, queued, in flight or malformed, and every refused write;
- for a fold or a merge whose last removal was refused, the two places that now hold the text, or that the second is not
  known. Ask which one keeps it. When the entry that was to stay has changed or gone, say that the other keeps its
  place;
- for a new design unit, any entry that did not arrive, and for one left empty the `arc abandon <slug>` command;
- the review's four reports, from `reports` and `setApart`: how many entries arrived and left, and since when, if the
  list is too young for the full period; the person's entries that someone else declined, with the reason; how many wait
  on unstarted units, with the oldest one's age; and those set apart. When one is `null`, give the warning that says
  why;
- for each order of work, the names repaired and the entries that left without asking, what the person decided, whether
  the order was confirmed, and each flag that is left, with why;
- each `plan.scratch.advisories` row of `arc user reconcile-references --json` whose `reason` is `ended`: these are
  ended design units' scratch folders, which session start leaves out.

Then offer [`choose-errands`][choose-errands], and hand on the work the person chose to run now. Each goes to
[`run-errand`][run-errand] in launch mode, with its qualified ID as `fromInbox` and its version, one at a time, and the
session returns here for the next. Or they stay queued, and `arc-session --errand --next` opens the first that is ready.
Housekeeping does not wait for an Errand.

---

[places]: ../../../../reference/strategies/arc/strategy-session-operations.md
[direction]: ../../../../reference/strategies/arc/strategy-planning-module.md
[run-errand]: run-errand.md
[choose-errands]: choose-errands.md
[route-discovered-work]: ../../../methods/route-discovered-work.md
[assess-parallel-fit]: ../../../methods/assess-parallel-fit.md
