---
purpose: Execute an Errand outside any design unit end to end as a re-enterable Launch → Execute → Integrate lifecycle dispatched by arc-session — one atomic concern, single session, no task list.
audience: agent
arc:
  methods:
    - code-review
    - route-discovered-work
    - classify-design-unit
    - assess-parallel-fit
    - classify-review-risk
    - commit-format
    - pull-request-format
    - commit-footer
---

# Workflow: Run Errand

**Session-init entry:** Launch receives `mode: "launch"`, an optional `seed` or `fromInbox`, and `isolate`. Use the seed
as the concern and pass a supplied `fromInbox` selector unchanged to adoption, with the `expectedVersion` and
`fromOffer` that came with it. Resume receives `mode: "resume"`, `subjectKind`, `subjectKey`, and `generation` for the
exact checkout session-init selected.

An **errand** is one **atomic** concern: an indivisible unit of work bounded to one session. It is entered warm through
the `arc-errand` skill, cold through `arc-session`, or handed over by [`drain-inbox`][drain-inbox] or
[`choose-errands`][choose-errands]. [§ Errand Work Class][errand-class] sets its boundary with design units.

It is typically one review increment, often one commit, with no task list or `process-task-loop`. A full-mode
interruption or review tail retains the exact identity and checkout; partial mode must complete, promote, or explicitly
abandon in the current session.

Every state-touching Errand command uses `--json`. For `open` / `materialize`, consume `operation`, `subject`, the
non-null `allocation` and its exact `checkoutPath`, optional `parentCheckoutPath`, identity/origin settlement
evidence, `nextOffer`, and `recommendedPromptText`. For `link`, require `allocation: null`, no parent checkout, and
consume the exact updated subject and identity/origin evidence. For terminal `close` / `abandon` / `leave` results:

- On `applied` / `idempotent`, consume `operation`, `subject`, `generation`, `checkoutPath`,
  `parentCheckoutPath`, `settlement`, `nextOffer`, and `recommendedPromptText`. Close and leave name the continuation
  in `restorationCheckoutPath`. Only an absence-proving `idempotent` result may have null `subject` and `generation`.
- On `confirmation-required`, bind the named `operation`, exact `subject`, `generation`, `checkoutPath`, and
  `destructiveEffect`; surface the effect and the retry command from `recommendedPromptText`, then stop. On explicit
  approval, invoke only that verb-owned retry.
- On `refused` / `error`, render `recommendedPromptText` and stop.

Promotion is one write owned by [`init-design-unit`][promote-errand]. Continue only from the exact `subject` and
`generation` with `settlement.state: settled`. Render `recommendedPromptText` and stop on `confirmation-required`,
`refused`, or `error`.

Never reconstruct allocation, terminal authority, preservation, cleanup, or continuation from Git branch shape.

When an `open` / `materialize` result asks for directed-command confirmation, confirm that this session can
run subsequent commands at `allocation.checkoutPath`. If it cannot or the capability is uncertain, recommend a cold
session at that checkout and stop before execution.

## Launch

1. **Check the entry, then classify — errand vs. design unit.** However the work was chosen, check the entry against the
   code first. When it is already resolved, open no Errand: show what resolved it and ask to remove the entry with
   `arc entry remove`, as `done`. A queued entry comes off the queue first. Then apply
   [classify-design-unit][classify-design-unit] boundary test 1. Show all four record answers for the Owner's call only
   when one is Yes. Confirm the work is a single **self-evident** concern fitting one session. Route work with a design
   worth recording, or that needs a durable cross-session plan, through [`init-design-unit`][init-design-unit]. A
   determinate sweep stays an errand however many commits, or in-session passes, it takes.

2. **Check for foreign overlap — apply [`assess-parallel-fit`][assess-parallel-fit] (overlap read only).** Run the
   overlap check against the paths the errand will touch:

   ```bash
   arc errand check --target <path>... --json
   ```

   Apply the method's overlap read (the rubric and the all-owner gate: foreign-owned → coordinate). **Advisory, never a
   gate:** surface any overlap, coordinate or sequence after the other unit integrates, then proceed.

3. **Open or resume the Errand checkout.**

   - **Launch mode:** invoke `arc errand open <slug> --intent <text> --json`. Pass a supplied `fromInbox` unchanged as
     `--from-inbox <personal|project>:<id>`. For the queue's offer, add `--expected-version <version> --from-offer`; for
     an entry picked from a listing, the version alone; for one the person only named, neither. Render
     `recommendedPromptText` and use `allocation.checkoutPath`. A warm entry preserves the session home and its
     design-unit checkout.
     - **Full protection:** allocate the free primary or a transient and mint the v3 identity. The opening batch moves
       the entry into the description and takes its member off the queue.
     - **Partial protection:** occupy the safe free primary without a branch or portable identity. The inbox entry
       stays until close. If the queue write that follows is refused, the Errand stays open: take off the member the
       error names, and go on.
     - **Either mode:** the start refuses an entry that changed since that version, and takes its own member off the queue
       even when it was re-ranked. Under partial protection it last checks before taking the checkout.
   - **Isolate posture:** when the session was started with `--isolate`, or the developer asks to keep the primary free,
     add `--isolate` to this and every later `arc errand open` the session makes. Each Errand then gets its own
     transient checkout; partial protection refuses it.
   - **Resume mode:** consume only the exact current checkout, `subjectKind`, `subjectKey`, and `generation` selected
     by session-init. Do not open or materialize another checkout here.

   **When a start ends `refused` or `error`, read `entryRecovery` first.** Without it, a refused start took no entry.
   Follow its remedy:

   - `offer-changed`: show the current offer, if there is one, and start it only when the person accepts it.
   - `changed-entry`: check the entry again as step 1 does. Show the person what changed in one they picked, and start
     at the version found only when they choose it again.
   - `entry-gone`: go by the home named, or find why with `arc entry removals <id>`.
   - `entry-held` or `entry-in-flight`: name the Errand that holds it, and ask before continuing there.
   - `entry-not-held`: the entry is back in its inbox. Follow the remedy.
   - `entry-moved`, or `entry-held` for an edit that came back: it may be the edit's only copy. Settle it as [the
     routing binding][route-discovered-work] says for survivors.

   **With `entryRecovery`, the entry had moved.** Put the cause right first, then:

   - `returned`: the entry is back in its inbox and off the queue. Start or queue it again.
   - `retained` with `residue`: a checkout or marker stayed behind. Follow its remedy and open the same Errand again.
   - `retained` with `returnRefusal`: the Errand keeps the entry. Open the Errand again by its name alone, without
     `--from-inbox`. An abandon refuses until it has a branch.

   In Launch mode, run later commands from `allocation.checkoutPath`; in Resume mode, stay in the selected checkout.
   Retain `parentCheckoutPath` when present as the warm-return parent; terminal results own restoration.
   Under full protection, read the Errand's description as its goal with `arc inbox <list> --json`, where `<list>` is its
   slug, or for `personal` or `project` its UID. Under partial protection, use the inbox origin entry when one was
   adopted, or the seed or intent agreed at launch for a direct Errand.

4. **Late inbox adoption, when needed.** If an in-flight ordinary full-mode Errand acquires a matching capture after
   open, run `arc errand link <slug> --from-inbox <personal|project>:<id> --expected-version <version> --json`, with the
   version you compared. It refuses by the codes above. It moves that entry into the Errand's description, takes its
   member off the queue, and adds the one exact origin back-pointer an otherwise linkable v3 claim takes. Partial
   mode refuses, as do conflicts; never edit the identity or inbox by hand.

## Execute

Honor the [Review-Increment Invariant][dev-rules-arc]: each review increment's change **accumulates uncommitted**, is
**reviewed once at its gate**, and is committed only **after** approval.

**A merge approved ahead.** Where this checkout's `merge.given_ahead` is `true`, or this Errand was ever offered one,
run `arc errand merge-word ask <slug> --at <change-gate | findings | author-check | other> --json` before any ask about
the Errand, [code-review][code-findings-round]'s included, or result that stops for the person. Skip it for a stop that
only holds a commit or push, one whose own step merges the base in, and a wait that ends `pending / await`. On
`offered`, show `offerText` unchanged with the ask; on a failure, repair that first. Only an answer that gives the merge
in words, as `yes, and merge` does, leads to the printed `give` step, run when its text says. To take it back, run
`arc errand merge-word withdraw <slug> --json`.

**Extended errand (the exception).** A _determinate_ concern too large to review in one window may be staged into a
**bounded few in-session passes** — but only when it crosses **neither floor** (no design to author, no durable
cross-session plan). Propose the split and get approval first; then run each pass as its own increment, tracked
in-session only, never a task list.

**Spec-worthy → promote.** Once any answer in [classify-design-unit][classify-design-unit] boundary test 1 flips Yes,
stop and continue through the [Promote Errand path][promote-errand], which owns the floor judgment, generation-checked
conversion, and capture settlement. Do not promote inline.

**A discovered concern** runs the Errand route-to-home door before placement:

**Method fire-point** · [route-discovered-work][route-discovered-work]:

```yaml
route-discovered-work:
  entry: the concern discovered during the Errand, with any WU_Target and _Shapes_
  door: errand route-to-home
```

> [!IMPORTANT]
> `workflow-interlock`: Stop before routing the discovered concern. Show the outcome, `_Shapes:_`, any unclear pair
> with its four record answers, the coupled target's horizon advisory verbatim, and any message to a live target;
> await approval before carrying out that route through the method's binding.

Carry out the confirmed route through the method's binding, which writes the store and never this Errand's change: a
`fold` into a backlog stub, `hold <design-unit>`, or `new-stub` lands directly, with any live target's confirmed message
beside it; `errand` runs now or waits where the binding says; `capture` has its home undecided; `dismiss` writes
nothing.

**Explicit abandon.** On explicit direction to discard a safely preserved generation, invoke
`arc errand abandon <slug> --json`. A full identity and its local review tail abandon only when the verb proves
provenance, cleanliness, exact refs, and host disposition. A partial Errand abandons only while its clean primary is at
the freshly pushed base. On full abandon, an entry held by another open Errand stays with that holder. Report each
holding Errand and entry ID given in `recommendedPromptText`. Returnable entries go back to the project inbox or the
abandoner's personal inbox if they came from there. Other returnable entries go to the abandoner's personal inbox. A
partial abandon leaves its entry in the inbox. Neither puts it back on the queue. Consume the typed terminal result
above with `subject.kind` for the exact full or partial authority and `settlement` for the return disposition.

Run each review increment:

1. **Build** the change and request `arc check increment` once over its final edits.

   > [!IMPORTANT]
   > `workflow-interlock`: Stop after the change is complete and its gates pass. Surface the diff and verification
   > status; await approval before committing. For the final increment, approval also releases into Integrate. Under
   > full protection, show the review terms with it: the sources in the order `review.standard_sources` gives them, or
   > that review is off; whether Ship's Step 1 makes the review required; a fresh read of each approved fix; and the
   > ceiling on complete passes from `review.standard_max_passes`. Say that approval also publishes the Errand, and which
   > applies: once its local review is clean, before its review where that runs on the pull request, or with review off.

2. **Commit** on approval — load [commit-format][commit-format] for the message and
   [pull-request-format][pull-request-format] for its decision guide in both protection modes. The change carries a
   `standalone (...)` context footer (no design unit owns it):

   > [!CAUTION]
   > `commit-interlock` release — commit as `taskCommit` (the gate above precedes the commit; a determinate
   > increment that spans several commits releases them together):

   ```text
   <type>(<scope>): <errand summary>

   - <what changed, and why it matters>
   - <a qualifying decision: the choice, the alternative it beat, and why>

   Context: standalone (<kind>)
   ```

   Record each qualifying decision from that guide as one plain-prose body bullet: the choice, the alternative,
   and why, without a Markdown descriptor. Omit decision bullets when none qualify. The final trailer block holds
   only `Context:`; partial protection records decisions in the commit only.

   See the [`commit-footer` method][commit-footer] for the `standalone (...)` parenthetical set.

## Integrate

The Errand's tracked changes, if any, are ready; now ship and clean up. Integrate branches on protection mode.

For a full-protection Errand with no tracked change, skip Ship and invoke `arc errand close <slug> --json`
directly. The verb completes only when the checkout is clean and the Errand branch, local base, and freshly fetched
remote base all name the same exact head. Any tracked change continues through the ordinary PR path below.

### Ship — full protection

Review comes before the push. A local source reads the local head; a hosted source reads the pull request once it is
open. Pass `--json`, where it is offered, to every review and landing command whose result a step reads, retries and
printed commands included. Follow each result by [code-review § Following a printed step][code-printed-step]; these
steps add only what an Errand decides, supplies or stops for. Request gates through `arc check` with no forced run, so a
pass for the same content counts. Save each result as it arrives, for [the landing report](#complete).

1. **Compose the review request** at the committed head, before any push. Judge the change by five facts:

   - `contentKind`: `documentation` or `code-bearing`.
   - `reviewRisk`: `routine` or `sensitive`, by the method below.
   - `changeDeterminacy`: `atomic`, as every Errand is.
   - `ownership` of what it changes: `self`, `foreign`, `mixed`, `ownerless`, `not-applicable` or `unknown`.
   - `surfaceAuthority`: `ordinary`, `design-authority`, `constitutional`, `unverifiable-derived` or `unknown`.

   **Method fire-point** · [`classify-review-risk`][classify-review-risk]: Load and apply it to set `reviewRisk`.

   **Author check.** A `code-bearing`, `sensitive` or unclassified change takes [code-review's author
   check][code-author-check] first, over the aggregate diff against the base branch with this Errand's verification and
   `standalone (code review)` context. Its findings need approval before any fix. Commit the approved fixes, leave them
   unpushed until Step 3, and judge the facts again at the new head.

   No command supplies the first request, so compose it whole. Every later one is a request a command printed, or this
   one with the changes these steps name:

   ```json
   {
     "schemaVersion": 1,
     "lane": "standard",
     "target": { "repository": "<owner>/<name>", "pullRequest": null, "headSha": "<head-sha>" },
     "standardReview": {
       "obligation": "<required | recommended>",
       "reasons": ["<reason>"],
       "retrigger": "<full-final | incremental>",
       "count": 1,
       "rubricVersion": "standard-review/v1",
       "rubricDigest": "sha256:cea850203b3e821cc9f81563b30d01c91a2cc85832fd2edff8b4a1da7dae6295"
     },
     "completedPasses": 0,
     "attempts": []
   }
   ```

   The facts give `standardReview` its `obligation`, `retrigger` and `reasons`:

   - `sensitive`: `required` and `full-final`, for `sensitive-change-set`.
   - `routine` and `documentation`: `recommended` and `incremental`, for `reviewed-routine-documentation`.
   - `routine` and `code-bearing`: `recommended` and `incremental`, for `routine-code`, `atomic-determinate` and
     `atomic-softened`.

   For a `routine` change, two facts raise that and each adds its reason:

   - An owner who is `foreign` (`foreign-owned-artifact`), `mixed` (`mixed-ownership`) or `unknown`
     (`unknown-ownership`) makes it `required`.
   - A `design-authority` surface (`design-authority`), a `constitutional` one (`constitutional-surface`), or any other
     that is not `ordinary` (`unverifiable-derived-surface`) makes it `required` and `full-final`.

   An Errand is always read whole, never in chunks. Add these only where they apply, and keep them on later requests:

   - `invocation: { "mode": "force", "sourceId": "<source-id>" }`, for a configured source the Owner chose. Give each
     `arc review status` call `--source <source-id>` to match. Drop a forced hosted source once a fix or a difference
     owes a read, which a local source takes where one can run.
   - `localCodeReaderUnavailable: true`, when the configured local reader cannot run.

2. **Review the local head.** Send the request to `arc review resolve - --json`.

   - `ready / local-prepare`: run [code-review's local operation][code-local-operation]. Its `routingFacts` are the five
     facts. Its launch is a `follow-up` with empty `marks`, since an Errand has no criteria.
   - `awaiting-change-request / open-change-request`, or `no-op / none` where review is off: go to Step 3. Review being
     off is not a clean result.
   - **Findings:** run [code-review's findings round][code-findings-round] with this Errand's verification and
     `standalone (code review)` context. Its one ask also carries publication. Commit the approved fixes unpushed; each
     gets its read at the fixed head. A fix that grows past its approval goes back to the Owner: approve the wider fix,
     reject or defer the growth, or take the [Promote Errand path][promote-errand].
   - `approval-required / obtain-ceiling-override`: use [code-review's ceiling override][code-ceiling-override].
   - **No reader can run, or the Owner would end review:** use [code-review's stop line][code-stop-line], before any
     pass too. Never skip a review yourself.

   Once a read has concluded, Steps 3 and 5 say what the head still owes, so don't resolve the lane again to find out:
   it offers another pass whether or not one is owed. In each later request, `completedPasses` counts the concluded
   reads, and `attempts` holds the `attempt` a hosted result returned at this same head, so a moved head starts with
   none.

   After an interruption, run the last printed command again, or `arc review local resume -` for a suspended local read.
   The Errand's branch, pull request and recorded reviews are its whole state. Never reconstruct it from prose, or
   invent design-unit state for it.

3. **Publish the Errand.** Publication is already approved: by the change gate, or by the ask of a look that had
   findings. Don't ask again here.

   Load [pull-request-format][pull-request-format] before composing the title or body. Follow its title rule and shared
   body guidance, including target-project prescriptions and qualifying decisions, and write each to a file outside the
   checkout. Send the request with `"errandAct": "push"` to `arc review resolve - --json`. `act-ready / push` prints the
   command that opens the pull request; give it the two files. It first returns the push this head needs:

   > [!CAUTION]
   > `push-interlock` release — `workflowPush`: the printed push. Where it runs the release wrapper, first confirm that
   > the branch is still at the printed head.

   Its `retry` then opens, reopens or reuses the pull request under the project's merge lock. Never create one by hand.
   `merged-at-head / complete` enters Complete. From here every request carries the pull request's number. Publish each
   later head through this step too.

   `closure-open / finish-review`, here or in Step 5, names what the head still owes: a read, an unfinished response, or
   another pass the Owner chose. Where it names `arc review local prepare` without printing its input, run that read as
   Step 2 does. A read that only the pull request can run takes Step 4. Then run the printed return.

   A `base-reconcile-owed` blocker says how to bring in the base first, usually a merge to run by hand. Stop before
   committing any hand-resolved base conflict in Steps 3, 5, or 6:

   > [!IMPORTANT]
   > `workflow-interlock`: Stop before committing the resolution. Show it, and each alternative you set aside with why
   > it is strictly worse. Await approval, which also publishes the merge once its review is settled.

   Commit the approved resolution as `taskCommit`. Reinstall the project's dependencies when the merge changed them, and
   request `arc check new-head --from <pre-merge head> --json`. Then run this step again: it names any read the merge
   owes, which comes before the push where a local source can run it.

4. **Enter the open PR.** Take this step only when the push result named `deferredSources`, or when Step 5 owes a
   hosted read. Otherwise skip the opening's continuation and go to Step 5.

   Before spending a hosted pass on a branch already behind its base, read `arc base drift --json`. Keep `clean` and
   regenerable-only drift silent and surface substantive or uncertain interaction as review context. This read is
   advisory only: it authorizes no merge, commit, push, or target recomposition.

   The opening's continuation, or Step 5's, prints the hosted request; where Step 5 only names the read, resolve the
   lane at this head to get it. Send the request whole, with its vehicle and launch, and finish it by [code-review's
   hosted await and settlement][code-hosted-await-and-settlement]. Its findings take an ask of their own through the
   [findings round][code-findings-round], then the remaining [hosted settlement][code-hosted-settlement]. The pull
   request must already be at the head a request names, so where a recorded fix prints its hosted request directly, push
   the checked fix first:

   > [!CAUTION]
   > `push-interlock` release — `workflowPush`: `origin <branch>`.

   Any other change to the head, such as a CI repair, is a new increment: take it through Execute's gate, then Step 3.
   The commands compare what would land and say what a moved head owes. Never judge that yourself.

5. **Settle the final head.** First run `arc review merge-method resolve --base <branch>` for the target branch. On
   `blocked / stop`, show the approver the printed instructions and stop. Only a person adds a pull request to a merge
   queue or marks it ready on GitHub, here and below. Otherwise send the request with `"errandAct": "merge"` to
   `arc review resolve - --json`.

   An Errand is exempt from design-unit composition products. **Never infer that exemption from absent or malformed
   design-unit state** · `[invariant]`; a missing or contradictory Errand identity stops.

   On `merge-not-ready`, follow its action.

   - `reconcile-base`, `reconcile-regenerable`, or `stop` with a base-merge command: run the printed command without a
     merge approval. Follow Step 6's base-merge results.
   - `await`: run the printed `--for-merge` wait, then send the merge act again using its `retry`. If the wait ends
     with a check still unfinished, show the approver its printed instructions and stop.
   - `retry`: send the merge act again using its continuation.
   - Other `stop`: surface and follow the printed findings, then use the continuation to send the act again once the
     findings clear. If it supplies `release`, offer that command to lift the draft lock so a reviewer can be asked.
     Run it only on the approver's direction.

   Inspect the pull request's unresolved conversations before the ask. Obtain Owner direction before dismissing a review
   that requested changes, requesting another from its author, or settling a thread outside ARC's own review. To dismiss
   a review service's review, pass `{ "schemaVersion": 1, "target": <target>, "review": <blocking review> }` to
   `arc review hosted dismiss - --json`. Use the exact target and the finding's `blockingReviews` entry unchanged. The
   command refuses a person's review or one whose service still has an unresolved thread.

   On `act-ready / merge-given`, the person approved this head ahead: take its request past the interlock to Step 6. Ask
   only on `act-ready / request-approval`. It prints the merge request for the exact claim, pull request, and head. It
   reports the last observed base as `baseTipSha`.

> [!IMPORTANT]
> `integration-interlock`: Stop after the exact Errand merge request is settled. Surface the request, exact head,
> verification, approved responses already performed, proposed final dispositions, and base freshness. Show
> the act's verdict and any note. Name the last observed base OID as freshness evidence; it can still move. Describe any
> overlap from the base merge. State that completed responses are not re-approved at this gate. Say what review covered:
> a clean result, review off, or the risk the Owner accepted, which is never a clean result. Under an accepted stop,
> later findings stay outside ARC's review. Approval covers the exact request and its bounded wait. It applies remaining
> dispositions and channel settlement, releases the draft lock, and authorizes the exact-head merge. A redirect may
> select another complete review pass or release-only for asynchronous host review or later manual merge. Close with
> `Approve (or redirect)?`.

**Another complete pass** is recorded with
`arc review status --target <targetRef> --additional-pass '<authorization>' --json`. Pass
`{ repository, headRef, headSha }` as JSON for `<targetRef>`. The authorization holds
`target: { repository, pullRequest, headSha }`, `lane: "standard"`, `completedPasses`, `nextPass` (one more, or the
number a refusal names), and `basis: { "kind": "producer", "producerId": <closure.creditedLook.producerId> }`. After an
accepted stop that no read followed there is no `creditedLook`: give
`basis: { "kind": "accepted-stop", "decisionKey": <closure.acceptedStop.decisionKey> }`. The pass is then owed at every
head until it concludes or an accepted stop names it. Return to Step 5, which prints it.

After approval, apply the approved final dispositions and channel settlements. An explicit release-only redirect
composes `releaseRequest` with `schemaVersion: 1`, the absolute checkout path as `treeRoot`, the exact approved PR as
`target: { repository, pullRequest, headSha }`, and the strict Errand identity as
`vehicle: { kind: "errand", slug }`. Pass `releaseRequest` as JSON stdin to `arc merge lock release -` and stop after
`released / proceed` or `no-lock / none`; `blocked / stop` renders its typed reason and stops.
This separate operation authorizes no merge.

6. **Run the approved terminal operation.**

   ```bash
   arc review checks await \
     --repository <approvedTarget.repository> \
     --pull-request <approvedTarget.pullRequest> \
     --head-sha <approvedTarget.headSha> --for-merge --json
   ```

   On `settled / complete`, pass the approved request unchanged to `arc errand merge <slug> - --json`.
   For any other result, surface its evidence and end the attempt. Inspect any attached failure logs and report
   retrieval failures. If the result shows a change that ends the approval, such as a new head, return to Step 5.
   Otherwise keep the approved request. Follow the wait's remedy when supplied, then repeat the wait on that request. For
   a missing review, here or in the merge's result, Step 5's merge act can offer to lift the draft lock.

   Surface the merge result's `state`, `nextAction` and `detail`.

   - `merged / complete` enters Complete.
   - A merge `retry` keeps the approval. Clear the reported condition and run the printed command. For
     `review-closure-open`, finish the review by Step 2 or 4 first.
   - `invalidated / request-approval` ends the approval. If the change it names is undone, such as a target branch put
     back, send the same request again. Otherwise return to Step 5 for a fresh request and approval.
   - A `given-ahead` request's `request-approval` takes its printed step instead, then Step 5's ask.
   - `reconcile-base`, `reconcile-regenerable`, and `conflict / stop` with a `continuation` of kind `remedy` invoke
     the supplied remedy to merge the base locally. Take the merged head back to Step 5 for fresh approval.
   - Other stops surface their explanation and end the attempt.

   Dispatch that base merge's own result:

   - `merged / run-quality-gates` — when `dependencyChange` is not null, reinstall the project's dependencies first.
     Then run its continuation, the check of the merged head, take that head through Step 3, and return to Step 5.
   - `skipped-clean / continue-reconcile`, `base-moved / rerun-checkpoint`, `head-moved / rerun-checkpoint`, and
     `head-contained-by-base / rerun-checkpoint` return to Step 5 without gates or push. After an approval,
     `base-moved / rerun-checkpoint` sends the approved merge request again instead.
   - `conflict / stop` with a `remedy` leaves the merge in progress. Resolve the named paths, stop as Step 3 says before
     committing, then run the remedy, with `localCodeReaderUnavailable: true` where the configured local reader cannot
     run. Its `merged / run-quality-gates` also names the `review` the resolution owes. Run a `local-read` by its printed
     prepare after the check and before the push. For `push-for-hosted`, push the checked head under the push interlock,
     then run its continuation for the hosted request. `accepted-stop` takes
     the [stop line][code-stop-line]. Publish a head not yet pushed by Step 3, then return to Step 5.
   - Any other `conflict / stop` or `blocked / stop` renders the supplied explanation and stops.

7. **Leave at a terminal session exit or before a genuine blocking-Errand detour.** When the session is ending with
   the merge tail unresolved, or work is moving machines, invoke:

   `arc errand leave <slug> --state awaiting-merge --json`. Do not leave merely because the change request is open,
   checks or owner review are pending, or for ordinary next-Errand queue advancement. Otherwise retain the owning
   session and continue to Complete when the host reports the merge.

   When another Errand must land before the current one can complete, first checkpoint a clean pushed head. Leave
   the current Errand as `awaiting-merge` when its PR exists, or as `paused` before PR creation; consume the returned
   restoration checkout, then open the blocker there. Never open a different Errand from an active transient. After
   the blocker lands, resume only the original exact identity through its owning open or materialize driver.

   If the session is ending before PR creation, commit and push the checkpoint first, then use `--state paused`. That
   push takes its own push interlock. It opens no pull request and settles no review, so a resumed Errand starts at the
   review its head still owes. Partial mode and unpushed or unproven heads refuse. Post-leave work resumes only through
   the identity's owning open or materialize driver; never use the checkout closed by `leave` as a re-entry surface.
   Consume the typed terminal result above; its exact `subject` / `generation`, checkout paths, and identity-tail
   `settlement` are the sole preservation and restoration evidence.

### Ship — partial protection

The Errand is a direct base-branch commit on the configured base. Push that head to `origin` through the project's
normal gates before `arc errand close <slug> --json` can release its occupancy and remove its originating capture.

Follow a `preservation-unproven` refusal's branch, push, and retry instructions. For a gate failure reproduced on
base, use a passing project-supported runtime or environment where available. If that cannot clear the gate, follow
[DEV-RULES.ARC § Quality gate failure][dev-rules-arc]: a `fix-now` approval must explicitly cover the prerequisite
repair within the occupied partial Errand, as a separately approved commit with normal checks. Then perform the
normal gated push and retry close. A `defer` decision leaves the Errand open; retain its occupancy and capture.

Partial protection cannot pause, await merge, materialize, or hand off; completion must release the exact partial
role before the session can leave.

### Complete

Under full protection, `arc errand merge` closes the Errand it lands once the host confirms the landing commit. Follow
the result's `close`: `closed` is done, so run no second close, and relay its `notice` where it has one. Otherwise
finish Step 6's `merged / retry` first. Then return to the `parentCheckoutPath` retained at launch, or to the primary
checkout when there was none. That is the `restorationCheckoutPath` below, and `arc errand next --json` there supplies
`nextOffer`, `leftOut` and `skipped`.

On exact no-tracked-change proof or a merge made outside this workflow (full), or final commit (partial), invoke
`arc errand close <slug> --json` and consume the typed terminal result above. Its exact `subject` / `generation`,
checkout paths, and `settlement` are the sole closure evidence.

- **Full protection** — nothing leaves an inbox here, since the start already moved the entry into the description. A
  foreign checkout requires the exact generation returned by the verb's confirmation result; no bypass overrides
  preservation or host/base evidence.
- **Partial protection** — the verb removes the origin entry at the version observed at open. An entry edited since
  stays, and is reported.

**Report the landing** from the results you saved and this session's transcript. Count each measure's `identity` once,
and give an unavailable one its reason in place of a zero. A partial Errand has no review or merge result, so it reports
the transcript's measures and marks those about reviews as not applicable.

- From results: a merge approval asked again (`approvalAskedAgain`, plus any that Step 6's wait ended, which no result
  counts), an overlapping reconcile (`overlappingReconcile`), base merges between two fix rounds
  (`baseMergesBetweenFixRounds`), and the minutes of each local `arc check new-head` run on a tree that the merge's
  `hostRuns` says the host also checked.
- From the transcript: machine waits, commands and repeats, output size, head changes after review, complete against
  partial passes, Owner asks by kind with release stops apart from review decisions, attended time, and any ask shown
  twice.

Report each supplied `leftOut` and `skipped` queue member by inbox and entry ID with its reason and remedy. Report
these diagnostics even when `nextOffer` is null. A member under `finished`, here or in the merge's `close`, was done with
this Errand.

When the current conversation has already agreed one exact next Errand, that named target takes precedence over
`nextOffer` and needs no additional completion offer. From `restorationCheckoutPath`, check its entry as Launch step 1
does, confirm a branch-safe `<slug>` and run
`arc errand open <slug> --from-inbox <personal|project>:<id> --expected-version <version> --json`, with the version it
was shown at, or no version for one the person only named. Consume the allocation as the new locus. Stop if the target
is missing or ambiguous.

Otherwise, offer only the entry in `nextOffer`: the first in the queue that is ready now that this Errand has ended.

On acceptance, check the entry as Launch step 1 does, derive and confirm a branch-safe `<slug>`, and run
`arc errand open <slug> --from-inbox <nextOffer.key> --expected-version <nextOffer.version> --from-offer --json` from
`restorationCheckoutPath`. Consume the allocation as the new locus. On decline, return to the restoration checkout. If
the destination is absent, resolve it through `arc locus` before continuing. Never substitute or reorder the queue.

**Post-leave merge.** If the merge lands after the session ends, the [finalize pass][finalize-pass] or next session
re-enters through the identity's owning open or materialize driver, then invokes `arc errand close`. Exact replay is
idempotent and may return the queue's next offer.

---

[assess-parallel-fit]: ../../../methods/assess-parallel-fit.md
[classify-review-risk]: ../../../methods/classify-review-risk.md
[finalize-pass]: ../session-lifecycle/session-handoff.md#same-session-finalize-pass
[dev-rules-arc]: ../../../../system/rules/DEV-RULES.ARC.md
[drain-inbox]: drain-inbox.md
[choose-errands]: choose-errands.md
[init-design-unit]: ../design-unit-lifecycle/planning/init-design-unit.md
[promote-errand]: ../design-unit-lifecycle/planning/init-design-unit.md#promote-errand-to-design-unit-path
[commit-format]: ../../../methods/commit-format.md
[commit-footer]: ../../../methods/commit-footer.md
[errand-class]: ../../../../reference/strategies/arc/strategy-work-organization.md#errand-work-class
[route-discovered-work]: ../../../methods/route-discovered-work.md
[classify-design-unit]: ../../../methods/classify-design-unit.md
[pull-request-format]: ../../../methods/pull-request-format.md

[code-printed-step]: ../../../methods/code-review.md#following-a-printed-step
[code-author-check]: ../../../methods/code-review.md#author-check
[code-ceiling-override]: ../../../methods/code-review.md#ceiling-override
[code-findings-round]: ../../../methods/code-review.md#findings-round
[code-hosted-await-and-settlement]: ../../../methods/code-review.md#hosted-await-and-settlement
[code-hosted-settlement]: ../../../methods/code-review.md#hosted-settlement
[code-stop-line]: ../../../methods/code-review.md#stop-line
[code-local-operation]: ../../../methods/code-review.md#local-operation
