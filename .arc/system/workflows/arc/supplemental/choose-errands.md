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
`arc errand queue --json`. If a read is refused, surface the condition. Run a remedy that only reads at once. One that
writes waits for the person's answer: replacing a damaged queue loses their order, so stop, and repair it only as
[housekeeping § 7][drain-queue] says. Then read both again and take the candidates from what they list now.

Take each entry whose `status` is `ready` and that is not in the queue. That includes one whose `wait` names only things
that are over: show its whole wait line, since the words outside the backticks may name something ARC cannot check. Every
other status, and an entry with `setApart`, is not a candidate.

## 2. Shorten the list

Prefer, in this order:

1. a defect that still bites, named with who it bites;
2. work that something else waits for;
3. a group that one Errand could clear together, shown together.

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

A group is only a way to show entries, since an Errand starts from one. Give the ID and version of each entry in it.
When the person picks the group, ask which entry starts it, and for each other one whether it is queued next or stays
where it is. The start of each checks it against the code again, so one that the first Errand cleared is then offered
for removal.

## 5. Queue the picks

Under any `pm.mode` but `external`, add the picks to the end of the queue in the person's order. Read
`arc errand queue --json` again just before each write. Keep the members it lists, in their order, and append only the
picks it does not list. An ID can be queued once: when it lists a pick's ID from the other inbox, ask which of the two
they mean. Pass its `version`, which is `null` when there is no queue yet, and give each pick the `version` that was
listed when it was shown:

```json
{"schemaVersion":1,"expectedVersion":"<queue-version>",
 "members":[{"inbox":"personal","id":"<queued-id>"},
  {"inbox":"project","id":"<picked-id>","expectedVersion":"<shown-version>"}]}
```

Write it with `arc errand queue set <file | ->`. For a refusal:

- `queue-changed`: another session changed the queue. Read it again, add the picks to what it lists now by the same
  rule, and set again.
- `entries-refused`: nothing was written. `left` names each pick that could not join. Queue the others without it. Check
  one that changed again as §§ 1 and 3 do, show the person its current text, and queue it at the version found only when
  they pick it again.
- `queue-conflicted`: two clones changed the queue differently. Show the person both versions of each conflict, and set
  the order they choose. `settles` names the `id` of each conflict they decided and no other. One that gives a `reason`
  in place of two versions is repaired first, by its own remedy.

Under `pm.mode: external`, queue none of them, since only personal entries join the queue there. Start a pick by name
instead, one at a time, as below.

Remove an entry the person agreed to remove with
`arc entry remove <id> --from project --expected-version <shown-version> --as <done | declined> --reason <text>`.

## 6. Start, or stop here

When the person wants to start now, hand the first pick to [`run-errand`][run-errand] in launch mode, with `fromInbox`
as `project:<id>`, `expectedVersion` as the version that was shown, and any `isolate` this workflow was given. When that
pick was left out, ask which of the others starts instead. Otherwise the picks wait in the queue, and
`arc-session --errand --next` opens the first that is ready. Under `pm.mode: external` no queue holds them: give the ID
of each pick not started, which the person can name to start it later. Report what was queued, in order, what was
removed, what was left and why, and what becomes of each other entry of a group.

---

[drain-inbox]: drain-inbox.md
[drain-queue]: drain-inbox.md#7-queue-what-runs-next
[run-errand]: run-errand.md
