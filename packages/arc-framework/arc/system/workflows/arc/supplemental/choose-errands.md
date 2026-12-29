---
purpose: Offer a person five to ten project inbox entries that have just been checked against the code, and queue the ones they pick.
audience: agent
---

# Workflow: Choose Errands

Turn the project inbox into a short list for one session. Run it when a person asks what to work on next, from the
Errand picker's "Pick from the project inbox", or from the end of [housekeeping][drain-inbox]. It writes nothing before
the person picks, and it saves no change to an entry.

## 1. Take the candidates

Read `arc inbox project --json`, narrowed with `--area` or `--kind` when the person named one, and
`arc errand queue --json`. If a read is refused, surface the condition and apply its remedy before going on.

Take each entry whose `status` is `ready` and that is not in the queue. That includes one whose `wait` names only things
that are over: show its whole wait line, since the words outside the backticks may name something ARC cannot check. Every
other status, and an entry with `setApart`, is not a candidate.

## 2. Shorten the list

Prefer, in this order:

1. a defect that still bites, named with who it bites;
2. work that something else waits for;
3. a group that one Errand could clear together, offered as one candidate that lists its entries.

Keep a few more than ten, since the next step drops some.

## 3. Check each against the code

Check that each candidate is still true and still open. These lookups only read, so they can run side by side. Count
the answers against the candidates, since a lookup can come back short, and repeat any that is missing.

Drop a candidate that is no longer true, and recommend removing its entry, with what you found. Leave the removal to the
person.

## 4. Let the person pick

> [!IMPORTANT]
> `workflow-interlock`: Stop before any write. Present five to ten candidates, or all of them when fewer are left, and
> the entries you recommend removing; await the person's picks, in the order they want them, before queuing.

Give each candidate its ID, its opening sentence, the reason it is on the list, and a rough size. For an entry with no
opening sentence, draft one and say that it is a draft. Do not save it: that would edit an entry that someone else may
be starting.

## 5. Queue the picks

Under any `pm.mode` but `external`, add the picks to the end of the queue in the person's order. Read
`arc errand queue --json` again just before the write, keep the members it lists, and pass its `version`, which is
`null` when there is no queue yet. Give each pick the `version` that was listed when it was shown:

```json
{"schemaVersion":1,"expectedVersion":"<queue-version>",
 "members":[{"inbox":"personal","id":"<queued-id>"},
  {"inbox":"project","id":"<picked-id>","expectedVersion":"<shown-version>"}]}
```

Write it with `arc errand queue set <file | ->`. For a refusal:

- `queue-changed`: another session changed the queue. Read it again, add the picks to what it lists now, and set again.
- `entries-refused`: nothing was written. `left` names each pick that could not join. Show the person the current text of
  one that changed before queuing it at the version found, and queue the others without it.
- `queue-conflicted`: two clones changed the queue differently. Show the person both versions of each conflict, and set
  the order they choose with each conflict's `id` in `settles`.

Under `pm.mode: external`, queue nothing. Start a pick by name instead, one at a time, as below.

Remove an entry the person agreed to remove with
`arc entry remove <id> --from project --expected-version <shown-version> --as <done | declined> --reason <text>`.

## 6. Start, or stop here

When the person wants to start now, hand the first pick to [`run-errand`][run-errand] in launch mode, with `fromInbox`
as `project:<id>`, `expectedVersion` as the version that was shown, and any `isolate` this workflow was given. Otherwise
the picks wait in the queue, and `arc-session --errand --next` opens the first that is ready. Report what was queued, in
order, what was removed, and what was left and why.

---

[drain-inbox]: drain-inbox.md
[run-errand]: run-errand.md
