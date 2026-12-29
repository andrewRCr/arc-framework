# ADR-051: Land Changes Through One Head-Bound Sequence

## Status

Accepted (2026-12-26)

Delivered with the change that completes `review-orchestration-right-sizing`. It displaces, for a singleton and an
Errand, parts of ADR-029's second and fifth items and of ADR-034's 2026-09-10 amendment; each carries a dated annotation
saying so. A stack member moves onto this record's rules with `delivery-rebuild-continuity`, and `partial-errand-review`
reviews an Errand that has no pull request. The launch's record kind was registered in `main` ahead of its first write,
on 2026-12-16. Under ADR-047, a notice at this change's merge asks sessions in the middle of a review to settle it
before they take the new build.

## Context

ARC holds that a reviewer is never the author, that a change lands only on the Owner's approval of an exact head, and
that a red check is never reported green. The machinery that had grown around those rules, from verification to the
merge, cost far more than the rules do.

Three records described one change: the design unit, its Git head, and a **Candidate**, an attestation of what had been
verified. Each move of the head advanced the Candidate, dropped an accepted stop, and could raise a question nobody was
well placed to answer: does an earlier review still cover this head? The agent recommended an answer and the Owner
confirmed it. On one landing, four of 33 asks were of that kind, and three of them waited from ten minutes to four
hours. A clean landing stopped three times, and one of those stops, the verification report, carried no decision.

The same question was also answered wrongly in one case. The proof compared the change's own diff from the current merge
base. Where the base takes part of a change and then reverts it, that merge base moves past the loss, so the review
reads as covering content that would no longer land.

A **singleton** is a design unit delivered as one pull request. A **stack member** is one deliverable of an ordered
delivery. An **Errand** is a small change outside a design unit; under full branch protection it has a pull request. A
**look** is one review activity that returns a result, and a **read** is a look made by a fresh evaluator. The
**criteria read** checks a design unit's success criteria, and the **code read** reviews the change. An **accepted
stop** is the Owner's decision to end review short of its bar.

### Alternatives considered

**What binds review.**

- **A lighter Candidate for the singleton.** It stays a third identity whose advance drops accepted stops. Review
  progress bound to a head, and the approved record of each fix, already hold what it was needed for.
- **A record of verification at a head.** A record the session writes about its own verification attests nothing. The
  merge gate's result for the tree, the host's checks and the closed verification task already exist.
- **No witness for the criteria marks where no criteria read ran.** It would except one case from the rule that
  verification binds to an exact head.

**What decides whether a review carries.**

- **The change's own diff from the current merge base,** or overlap measured from it. Both read a commit the base took
  and reverted as covered.
- **An accepted proof that the change's own contribution is unchanged.** It shows what the change adds and not what
  would land.
- **Sorting by who moved the head.** No proof shows who did, and content is what a review covers.
- **A head that passes the comparison becoming the next starting point.** Taken step by step, the comparison accepts
  what it refuses end to end.
- **Keeping the first read's base and adding each later read's difference.** It asks again without end about a conflict
  already read, cannot record a path restored to its first value, and credits a reader with a deletion it never saw.
- **For a hosted read, crediting the base at the request or at completion, or saying what the read covered where the
  base moved under it.** ARC cannot see which diff a provider read, and either base credits content a reviewer may not
  have been shown.
- **No coverage from any hosted read.** It would end review for a project with only hosted sources.

**How review ends and what it asks.**

- **The two reads in series.** Rework that would waste the code read is uncommon, and series makes every landing wait.
- **The criteria read folded into the code read, or offered.** It has nearly always found a gap of a kind the code read
  does not look for, and the offer was a stop with no decision in it.
- **One combined count of both reads' findings.** Nearly every landing would miss the bar on its first look.
- **No accepted stop before a first pass where review is required.** It leaves no way out when no reviewer can run,
  since the session may never skip a review by itself.
- **Ending an accepted stop on any later commit.** An edit and its revert leave the same content.
- **Approving by exception,** with only the exceptions put to the Owner. In a replay of one landing every look still
  held a decision only the Owner could make, so it removes no ask.

## Decision

We will land a singleton and an Errand through one sequence in which review, verification and merge each bind to an
exact head, and a review carries to a moved head by comparing content.

### What must hold

1. Review, verification and merge each bind to an exact head.
2. A reviewer is never the author, and the session verifies every finding against source.
3. Declining, deferring or regrading a finding, and stopping short of convergence, are the Owner's.
4. Landing needs the Owner's approval: a merge, of that exact head; a push straight to the base branch, under the
   project's push interlock.
5. A red gate is never reported green.
6. The session never judges whether a check applies to its own commits.

### The sequence for one change

The gates and the author's own check run at the finished head. Two fresh reads of that head follow, locally and before
publication: the criteria read and the code read. A hosted code read needs the pull request, so it reads the published
head instead. An Errand has no criteria and gets the code read alone. One ask covers both reads' findings; then come the
approved fixes, and the read each one calls for. Publication opens the pull request, for people and CI. The merge of the
exact head follows the checks on it, and the archive follows the merge with no approval of its own.

### Who decides

- **The CLI** decides which look comes next, what a recorded approval already covers, whether a review carries, what is
  read when it does not, and the next command.
- **The agent** verifies findings and proposes dispositions, writes the text, and resolves a base conflict that is not a
  design question once a design unit's review has settled and the host's admission evidence is complete. Any other
  resolution, an Errand's included, goes to the Owner before its commit.
- **The Owner** decides the review terms, once; each look's dispositions; leaving the terms by another complete pass or
  an accepted stop; publication; and the merge.

### The rules

1. **No Candidate and no verification record.** A singleton's and an Errand's review binds to the head alone. The merge
   gate's result for the head's tree, the host's checks at the published head and the closed verification task witness
   verification.
2. **The CLI binds the head once, at the launch.** The launch is the command that admits a look. It records the head,
   the design it hands out, each success criterion's identity and mark, and every read it admits, skips or leaves owed.
   It runs even where no read can, so the author's marks always have a witness. The session never types a head.
3. **The verification report is not a stop.** It arrives in the publication ask. An unmet criterion still stops where it
   is found, and verification that changed tracked files still needs its commit approved.
4. **The criteria read runs by default** and stays its own lens. Where no fresh reader can run, the author's marks are
   the only verification, and the ask says so.
5. **Each look that leaves something to decide ends in one ask.** It carries both reads' dispositions and what follows
   the fixes. The review terms are shown once, at a gate that already exists: the last task approval for a design unit,
   the change gate for an Errand.
6. **Each approved fix gets the read the comparison calls for.** A code fix the comparison carries owes none. A criteria
   finding's fix always goes back to the criteria reader where one can run.
7. **A lane ends by itself when its bar is met:** a complete pass with no critical or major finding, and clean reads of
   its fixes. Each read counts its own findings, so a criteria gap does not fail a clean code read. At the last allowed
   pass an unmet bar offers another complete pass or an accepted stop. Where a change is routed for incremental review
   the lane also closes once its fix reads converge, and the ask shows what the complete pass found. One cause drawing
   findings in three consecutive looks stops, whatever was approved in between.
8. **An accepted stop binds to content.** It survives the fixes approved with it and any base movement after which the
   head would still land what it accepted, and it ends at a difference. Given with fixes, it accepts them unread and the
   criteria unconfirmed for them. It may be given before any pass, at any level of obligation, and is always recorded as
   accepted risk with the Owner's reason.
9. **A look counts only where a launch names it.** Older review records stay readable as history and count for nothing
   here, so a review under way when a unit takes this build starts over. The launch's record kind is registered in the
   base branch before anything writes one, so updating the CLI is always the way back for an older checkout.

### When the head or the base moves

A concluded code read or an accepted stop leaves a **starting point**: a diff base and a head. Just before every act
that publishes or lands, ARC re-applies that change onto the base branch's observed tip and compares the resulting tree
with the one the current head would land there. Equal trees carry the review. A difference, or a conflict in the
re-application, gets a fresh read of exactly that, conflicted paths included. A comparison that cannot run is neither.
No one judges a head covered and no verdict is stored. A hosted read becomes a starting point only where nothing ARC
observed at its request and its completion shows the base moving under it.

A merge approval binds the head, the target, the merge method and the host's merge policy. The base moving does not by
itself undo it, but a difference found late stops the merge until it is read.

The rule has four limits, each accepted as it stands. The base branch's own CI run after the landing is what guards
them, and it tests content without knowing whether anyone read it.

1. Content the starting point's diff base already held counts as the base's, so if the base later drops it, or undoes an
   edit a fix also made, no reader is shown it.
2. Where Git combines two edits cleanly and wrongly, both trees agree and the review carries.
3. The host can land a tree local Git did not compose, as when it replays commits under a rebase.
4. A hosted reviewer can have read against a base that neither observation saw, when the base or the pull request's
   target moved and came back between them, or the provider started before it was asked.

Two races remain in the seconds between ARC's last observation and the host's merge: the base can move, and the pull
request can be retargeted. A later check does not close them.

## Consequences

### Positive

- A clean landing asks for two review decisions, publication and merge for a singleton, the change gate and merge for an
  Errand. A commit or push stop the project keeps is its own.
- Nobody is asked whether a review still covers a moved head. It carries, or what is unread is read.
- A commit the base takes and then reverts after the last read is read, where the earlier proofs carried it.
- An accepted stop holds through the movement it accepted, so it is given once.
- Singletons and Errands share one set of rules.

### Negative

- Two models exist until a stack member moves onto this one. It keeps the Candidate, its stored applicability choices
  and its own asks until then.
- Every design unit pays for a criteria read, and each fix that changes what would land pays for a read.
- A project with only hosted sources pays a metered complete pass, or takes a stop, for each fix and each difference.
- After a fix is read, the author marks every criterion again, since no one says which ones the fix could affect.
- A finding posted on the pull request after an accepted stop is not taken in. The Owner sees it there, and may ask for
  another complete pass.
- A session in the middle of a review when it takes this build redoes that review.

### Risks

- The four limits and two races can let content land that no reader saw. How often is not measured. A project that lands
  by rebase, whose host composes merges differently, or that runs no CI on its base branch is the most exposed.
- Under a stop given with fixes, only the session's records say the head holds just those fixes. The ask names that as
  part of the risk accepted.
- The merge gate checks the checkout's files, not the commit. It is matched to the head's tree, but an edit made while
  it runs is not seen, so a local pass can name content the head does not hold. The pull request's checks and the base
  branch's run catch that.

**Amendment (2026-12-29):** [ADR-054](adr-054-use-the-host-merge-verdict.md) governs merge approvals outside stacked
deliveries. An approval binds the pull request, its target branch, the exact head and the chosen merge method. It also
binds the design unit's record, lifecycle version and saved review settlement, or the Errand's claim and lane. ARC asks
again when one of these changes, when the saved settlement no longer matches its target or when the host forbids the
chosen method. A policy change that still permits the chosen method leaves the approval in force.
