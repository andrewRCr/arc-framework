---
name: route-discovered-work
description: Decide disposition, home, integration, and re-triage for each discovered concern.
arc:
  methods:
    - classify-design-unit
related:
  - classify-design-unit
override-active: false
---

# Method: route-discovered-work

> - **Workflow:** [draft-design.md][draft-design], [create-spec.md][create-spec],
>   [activate-design-unit.md][activate-design-unit], [verify-design-unit.md][verify-design-unit],
>   [drain-inbox.md][drain-inbox], [run-errand.md][run-errand]
> - **When:** The drain classifies captures or re-triages picked backlog stubs, `arc-inbox` runs its route-now mode,
>   `run-errand` routes a concern discovered during an Errand, or the owner's planning pass clears inbound entries at
>   drafting's readiness exit or spec entry, and personal inbox captures naming the design unit at spec entry,
>   activation, or verification.
> - **Signature:** `route-discovered-work(entry, door, host?) → per concern, one outcome or an Owner-decided pair`
> - **Contract:** Decide disposition → homing → integration → re-triage. Decide only: callers execute outcomes
>   through verbs after their own interlock. Read lifecycle position, scope window, owner, and horizon advisory from
>   `arc status`, and design from `arc view`.

## route-discovered-work.override

[No override configured]

## route-discovered-work.default

| Input   | Kind     | Contents                                                                                             |
| ------- | -------- | ---------------------------------------------------------------------------------------------------- |
| `entry` | required | Capture, inbound entry, cascade item, or held concern, with `WU_Target` and `_Shapes:_` when present |
| `door`  | required | One door in the closed list below                                                                    |
| `host`  | optional | Incumbent design unit holding the entry; present only for re-triage                                  |

Return each concern's **outcome**, its **deciding test or own-work coverage**, and for `fold` or `hold`,
`_Shapes:_ <decision or section>`. Where the Errand line is unclear at an Owner stop, return the pair described below
with all four record answers.

Split an entry carrying multiple concerns, or a resolved part and a residual, by the anti-rider concern-identity
rule first. Give each part one outcome. A horizon advisory's separable part follows the same split.

When a design unit starts planning or activates, pull in items its own change already covers by that same-concern
test; these take no routing outcome.

At the ready-making owner's pass, first split and verify each entry as the still-live test requires. A live part
already covered by the host's own change is reconciliation of that change: return `fold <host>`, with **own-work
coverage** as its deciding reason and `_Shapes:_` naming the covered section, before the record-floor test. Sharing
a file or domain alone does not establish concern identity. Independent residuals and other concerns run the gate.

### Disposition gate

Apply these tests in order to each concern:

1. **Still live.** Verify against the current tree. `dismiss` a resolved or obsolete concern, naming what resolved
   it. Split partly resolved entries and run the residual through the gate independently.
2. **Errand-shaped stays an Errand.** Load [classify-design-unit][classify-design-unit] and apply boundary test 1.
   Touching load-bearing infrastructure is a review-lane signal, never a wrapper floor. An Errand-shaped concern
   returns `errand` whatever its target; show the four answers when proposing an unclear pair to the Owner.
3. **Coupling.** A design-unit home must name the decision or section the concern shapes as
   `_Shapes:_ <decision or section>`. Shared domain alone identifies a neighbor, never a home.
4. **Scope boundary.** Check the target's Out of scope, Won't Do, or Non-Goals. An exclusion defeats that candidate
   even when the concern shares its domain or names a decision there.

A live spec-worthy concern with no candidate passing tests 3 and 4 returns `new-stub`, provisional at the drain
unless the Owner commits at its interlock; on the fast path without commitment it returns `capture`.

Show a coupled target's listing-row `horizonAdvisory` verbatim at the door's Owner stop. It is advisory, never a
gate: the method evaluates no tier, priority, or horizon itself.

### Homing

Shortlist from the entry's `WU_Target` hint and the purpose rows of `arc status --project --json`. A hint is the
first candidate to check, never a destination decided by existence.

Validate at most three finalists with `arc view design --for <slug>`: map headings first, then read Purpose,
the scope boundary, and the named decision or section. For a routed-into target, also read its inbound list with
`arc inbox <list> --json` using the selector in the binding below for its pending count and oldest date.
Never infer lifecycle or owner from paths; use `arc status <slug> --json`.

Delegate pointed reads when they would flood context, under DEV-RULES' Sub-agent scope. They remain advisory until
the primary reads the named section. Give the reader no primary-side door or allowed-outcome set.

### Target lifecycle

Route a concern coupled to another design unit when it is raised, at the latest at the next report boundary, never held
for handoff or later; naming the owner without placing the concern is not a route. Read the target's position at that
moment, from the lifecycle position and `scopeWindow` that `arc status <slug> --json` reports, before proposing or
retaining any `fold` or `hold`, including own-work reconciliation, re-triage, and fallback holds. What the session
learned at its start is not a position. These rules govern the defaults below within each door's allowed outcomes.

- **`open`** (backlog or planning, a finished plan included): the door's outcomes apply. After its spec is approved,
  an addition costs an amendment and another review; name that cost at the door's Owner stop.
- **`gated`** (activated, before its verification phase): admit only what changes none of its pre-commitment text —
  no spec decision, goal, success criterion, or task phase; in practice, coordination on an interface it already
  exposes, or completing what its spec commits to. Route anything else out — `new-stub`, `hold` on a follow-on stub,
  `errand`, or `capture`, as the door permits — and carry admission as the alternative at the door's Owner stop. Only
  the Owner selects admission. The design unit's owner then writes a spec amendment through [amend-design][amend-design]
  or new tasks: `fold <design-unit>` at the owner's own door, otherwise `hold <design-unit>`, which its owner takes up
  from the inbound list.
- **`closed`** (verification phase onward, integrating included): takes no routed concern; route it out. Only the
  Owner can elect admission, through [amend-design][amend-design], which returns the work to its task loop; an
  Integrating unit is first withdrawn with `arc reopen`.
- **No window:** `arc status` names why; admit nothing until the target's session or owner confirms its position.

**Live target.** A design unit with a registered checkout (`worktreePath` in `arc status <slug> --json`) is live:
coordinate with its session by message beside the route. The message points the target's owner at the routed entry by
the ID `arc route` reports and adds no outcome of its own; a `closed` target takes no entry, so no message places a
concern there. A checkout usually, but not always, has a session working in it. Propose the message to the Owner, and
send it without asking only where the two sessions already have a conversation. Use the harness's session messaging
where it has one; otherwise give the Owner the message to relay. A message for the Owner to approve or relay ends the
turn it appears in: produce it when it is ready, then stop. Once it is sent or handed over, the Owner holds its
delivery, and the receiving session handles the concern as its own design unit's. Without a message, the entry waits in
the inbound list for its owner's next pass.

### Integration and re-triage

Subject to the lifecycle rules above, default to `fold` at the owner's own pass and where the binding permits an
Errand's route-to-home to weave into a backlog stub. Default to `hold` at the drain, on fast-path routes into another
design unit, and for a foreign owner. A started design unit takes no woven note from anyone but its owner. Carry-out
rules live in the binding below.

With `host`, apply own-work reconciliation above at the ready-making owner's pass; other concerns run the same
gate using the current home as incumbent: staying is `hold <host>`, folding is `fold <host>`, and leaving can name
another home, a new stub, an Errand, dismissal, or an owner rejection.

**Owner's planning pass:** fold or disposition every inbound entry at the pass that makes the draft
formalization-ready. It runs at drafting's readiness exit when inbound entries are the returned gap, and at
create-spec's entry check for arrivals while a ready draft waited. It takes every outcome except `hold <host>`
at that pass. Create-spec's entry check, activation, and verification also take each personal inbox capture naming
the design unit through this door; activation and verification exclude `hold <host>` too. Leave a compact dispositions
table in the draft for entries whose disposition no other record keeps: entry, outcome, fold location, and reason for
rejection or dismissal. Draft review reads the table; readiness checks only that nothing remains held. Retire the
table with the draft at create-spec. Activation and verification run after the draft is retired, so activation
records each rejection or dismissal, with its reason, in the notes companion, and verification in its verification
record's `_Captures:_` category. Row coverage is in the binding.

**Drain re-triage:** only backlog stubs may be groomed; only a started design unit's owner edits or removes its entries.
In the drain's one ask, offer each routed-into backlog stub already holding entries once, with the `retriage` offer from
`arc inbox <list> --json` using the selector in the binding below. Re-triage only targets the Owner picks, through that
door's bounded outcomes, with the same stops as the triage. Keep its dispositions in the drain's report, never the
target's draft.

**Cascade:** a design-unit cascade routes only when it names the decision it shapes in the affected design unit.
Never reopen that design unit's body mid-pass or route on shared domain alone.

### Outcome vocabulary

| Outcome              | Meaning                                                                                              |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| `fold <design-unit>` | Weave into that design unit's body                                                                   |
| `hold <design-unit>` | Hold as an inbound entry in that one design unit                                                     |
| `new-stub`           | Mint a design unit through `arc stub`, with a design carrying the concern and a one-sentence Purpose |
| `errand`             | Run as an Errand or defer by the door's route                                                        |
| `capture`            | Capture with home undecided (`WU_Target: TBD`)                                                       |
| `dismiss`            | Resolved or obsolete; name what resolved it                                                          |
| `reject`             | Declined on design grounds; state the reason                                                         |

A hold names one design unit, never a group of owners.

### Doors and Owner stops

| Door                              | Allowed outcomes                                                                                           | Owner stop                            |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Drain, routing a capture          | All except `reject` and `capture`; `fold` only for a trivially additive, on-topic note into a backlog stub | The drain's one ask, as below         |
| Drain, re-triaging a backlog stub | `dismiss`, `errand`, `hold <other>`, `new-stub`, `hold <host>`                                             | The same                              |
| Fast path                         | All except `reject`; `fold` only into the session's own design unit; `capture` only without commitment     | Proposal before route-now             |
| Errand route-to-home              | Fast-path outcomes, subject to the binding                                                                 | Errand's proposal before routing      |
| Owner's planning pass             | All; at the pass that makes the draft ready, exclude `hold <host>`                                         | Owner's pass                          |
| Cascade at draft close            | `hold <other>`, `new-stub`, `errand`, `capture`, `dismiss`                                                 | Captures reach the Owner at the drain |

**The drain stops only for what needs a person.** [Drain-inbox § 3][drain-ask] first sets aside what never goes ahead by
itself, such as a queued entry or one that still carries `Hold`. Of the rest, an `errand` whose four record answers are
clearly No goes to the project inbox, and a `hold` with at least one clear Yes to a design unit that clearly owns it,
without asking, when the answers match how the entry was filed. For a started unit its window must be `open`; for one
nobody has started, nothing may be lost by waiting. Every other outcome stops, and § 3 lists the usual ones. Under
`pm.mode: external` nothing new joins the project inbox: that `errand` goes where the project's convention says.

Each Owner stop shows the outcome, `_Shapes:_`, any pair, and the coupled target's horizon advisory before a write.
Cascade sweeps what was not routed when raised; it has no new stop and captures its routes, an `errand` as a `§ Errand`
capture. The drain places its `errand` as above. At the other doors, an `errand` approved at the stop and not run now is
decided work: it goes to the project inbox, as the binding's capture vehicles say.

**Unclear Errand line:** at a door with an Owner stop, return both `errand` and the design-unit candidate with the four
record answers; the Owner picks there. Cascade instead returns `capture` for the drain to decide.

Any other caller takes a listed door; adding a door changes this list. A planning-kickoff or activation sweep
pulls in its change's same concern without the gate, uses the owner's-pass door for anything else it brings in,
and carries out anything for a sibling through the binding.

A `fold` outside the door's set becomes `hold` on the same design unit. A held entry the door may not fold or reject
stays `hold <host>`. At the ready-making owner's pass, fold or reject instead of leaving an entry held.

### Fast-path judgments

Gate before minting. A `new-stub` may not invent commitment, priority, a `Class` estimate from
[classify-design-unit][classify-design-unit], a legible slug, origin, or dependencies. Its design carries the concern
and opens with a one-sentence Purpose. Carry out minting through the binding below.

### Binding: carrying out outcomes

- **Inbound entries:** a design unit's inbound list, read with `arc inbox <list> --json`. Anyone adds an entry, and
  anyone moves one out of a backlog stub's list; only a started design unit's owner moves one out of its list, and only
  the unit's owner edits its list's file. A `hold` into a started design unit is an entry like any other, which its
  owner takes up; admitted Active entries take the amendment or task route above.
- **Routes:** `arc route <id> --from <list> --expected-version <version> --to <destination>` moves a listed entry,
  with the ID and version `arc inbox <list> --json` reports; `arc route --to <destination>`, with the entry on standard
  input, adds a new one. The selectors `personal` and `project` are reserved for the inboxes. For a work item, use its
  slug or UID, and use its UID for reads, `--from`, and `--to` if its slug is reserved. `--section` names the personal
  inbox's `Errand` or `Work Unit` section. An added entry is always a new one: the verb stamps its `_Id:_` and
  `_Created:_`, and drops any ID, date, capturer, or hold its text brings. The verb also writes `_Routed from:_` into an
  inbound list, and drops fields the destination does not take.

  Give a `hold` its confirmed `_Shapes:_` in the move itself, with `--shapes`. Add `--decided` to each move and edit a
  person answered about at an Owner stop, and to no other, since it restarts the entry's review. `already-home` is a
  completed route. If a refusal names a newer version, re-list the source, compare the entry with what was decided about
  it, and reconsider the route before retrying. Several moves go in one request, with `arc route --file`.
- **Changes in place:** `arc entry edit <id> --in <list> --expected-version <version>` changes an entry's labels, its
  opening sentence or its whole text, and `arc entry split <id> --in <list> --expected-version <version> --file <parts>`
  puts several entries in its place. Anyone may do so in the project inbox, each person in their own inbox, and only the
  owner in a design unit's list.
- **Folding:** the entry moves first, so that nobody can start it as an Errand while its text is worked in. Move it to
  the design unit's list, where the unit's owner folds it, or the drain folds its trivially additive note. List it again
  there, since a move gives it a new version, and decide it again if it no longer says what was decided. Work its text
  into the draft, spec or task list and save. A save can succeed and still leave an edit unstored, so confirm that
  `arc status --json` shows a ready projection with no `files` or `copies` entries for that record, and that the record
  holds the text with no unresolved ARC conflict block. Only then remove the entry from that list as `folded`. Copy
  nothing from an entry whose move is refused: someone changed or started it, or it is queued. If the removal finds the
  entry gone, its text may now be in two places: name both, or say that the second is not known, and ask which one keeps
  it. Where the save refuses because the draft is another person's, leave the entry on their unit's list for them to
  fold, and say so. A concern in the session's own design unit that was never captured has no entry to move.
- **Queued entries:** `entry-queued` refuses to move or remove a personal entry that waits in its person's Errand queue,
  and listing the entry again changes nothing. Ask that person: leave it queued and pause this pass, or take it off with
  `arc errand queue set`, as [drain-inbox § 6][drain-queue] shows, and then read the entry again.
- **Removal:** a moved entry has already left its list. Remove an entry from any list with
  `arc entry remove <id> --from <list> --expected-version <version> --as <kind> --reason <text>`. The kind is `done` for
  what is already resolved, `declined` for what will not be done, `folded` for a fold or a mint, and `duplicate` when
  another entry covers it. The reason says why, or where the content went, in one line of at most 300 characters. When
  another entry covers this one, also name that one with `--kept <list>:<id> --kept-version <version>`. An entry of a
  shared list cannot go in favor of a personal one, which its readers cannot see. The outcome `removed` completes the
  removal, and so does an `entry-gone` that names no new home and no text you folded. On `changed-entry`, re-list the
  entry and compare its current content with any fold or mint already applied, then seek a disposition for the remaining
  work. Anyone removes from the project inbox and from a backlog stub's list, each person from their own personal inbox,
  and only the owner from a started design unit's list or an Errand's description.
- **Dispositions table:** no other record keeps an owner's-pass disposition, so give every entry a row.
- **Drain writes:** each is a store write from any checkout, with no branch or pull request. The store's history
  records what moved where, with a routing receipt for each move into or out of an inbox, never the target's draft. A
  later move deletes a receipt that is over 30 days old, once its entry is no longer open. The drain's counts are shown,
  never compared; the re-triage offer is the one the listing reports.
- **Route-now and an Errand's route-to-home:** the session carries out its own confirmed route with these verbs and
  `arc stub`; no Errand carries it. An Errand's route-to-home may also weave a `fold` into a backlog stub's draft,
  saved with `arc save`.
- **Survivors:** an inbox row carrying `survivor` was edited after it was routed. Look for the entry with the same ID at
  `survivor.home` before anything else. The drain carries an edit only on the person's answer.
    - **It is there:** if the carry would drop an already routed concern, preserve the held entry and confirm how to
      reconcile it with the Owner. Otherwise carry through the move form to its named home, with no `--section` unless
      that home is a personal inbox, where the copy's section is needed. Add `--home-version <version>`, the version
      that home lists the entry at, so that the carry replaces only the copy you compared. An Errand, or a started unit
      that someone else owns, keeps its copy and takes the edit as a new entry that cites it: report the ID the result
      gives.
    - **It is not there, or you cannot read that list:** the row may be the only copy of the edit. Ask whether to keep
      it. To keep it, add its text as a new entry with `arc route --to <destination>`, find that entry in a listing, and
      only then remove the row at its version, as `folded` with the new entry as `--kept`. If you cannot tell whether
      the new entry landed, leave the row. Remove it with nothing added only when the person drops the edit.
- **Mints:** create the design unit first, then move its entries into its list, and write into its draft only what
  arrived. It stays when none of them arrives.
- **Capture vehicles:** a deferred route is a pre-routed capture with `WU_Target` and `_Shapes:_`. A deferred `errand`
  goes by whether a person approved it:
    - **Approved for later,** it joins the project inbox. Look there first for an entry that covers it, with
      `arc inbox project --json`. One that has an entry, in any list, moves by its ID, with
      `arc route <id> --from <list> --expected-version <version> --to project --decided` and its `--kind`, `--area` and
      `--opening`, and `--waits-on` when it waits for something. One that has none is added with
      `arc route --to project --decided`, on the form that `arc route --to project --template` prints. Under
      `pm.mode: external` it goes where the project's convention says, and an entry it had is removed as `folded` once
      that place holds it.
    - **Not approved,** it is an Errand capture.

  A concern that has no entry yet is added with `arc route --to personal --section <"Work Unit" | Errand>`. One that has
  an entry, in any list, moves by its ID, since adding it would leave a second copy:
  `arc route <id> --from <list> --expected-version <version> --to personal --section <"Work Unit" | Errand>`. The same
  move, to `Work Unit`, takes back an inbound entry whose home is undecided again. A personal entry that names a design
  unit it no longer belongs to also drops the name, with `arc entry edit` and `--clear WU_Target`. `fold` into the
  session's own design unit and an `errand` run now execute directly. An Errand starts from an entry only while an inbox
  holds it, so one to run now from a design unit's list moves first: to the project inbox, as one approved for later
  does, or to the personal inbox's `Errand` section under `pm.mode: external`. List it there, check that it still says
  what was decided, and start it through [run-errand][run-errand] at the ID and version listed. Every new capture gets
  the full gate at the drain; pre-routed values are first candidates, and disagreements enter its routing plan.
- **Cascade vehicles:** `hold <other>` and `new-stub` are pre-routed captures.
- **Minted design:** carry slug, commitment, priority, Class, and origin through
  `arc stub <name> --commitment ... --priority ... --class ... --origin ...`; dependencies have no CLI option and
  go into the minted meta's `Depends On`. Write a `draft-*` beside the minted meta, carrying the concern and opening
  with a one-sentence Purpose, and save it with `arc save`. Name it through `arc stub --design`, which records only
  the reference.

---

[amend-design]: ../workflows/arc/supplemental/amend-design.md
[classify-design-unit]: classify-design-unit.md
[draft-design]: ../workflows/arc/draft-design.md
[create-spec]: ../workflows/arc/create-spec.md
[activate-design-unit]: ../workflows/arc/design-unit-lifecycle/activate-design-unit.md
[verify-design-unit]: ../workflows/arc/design-unit-lifecycle/verify-design-unit.md
[drain-inbox]: ../workflows/arc/supplemental/drain-inbox.md
[drain-ask]: ../workflows/arc/supplemental/drain-inbox.md#3-ask-once
[drain-queue]: ../workflows/arc/supplemental/drain-inbox.md#6-queue-what-runs-next
[run-errand]: ../workflows/arc/supplemental/run-errand.md
