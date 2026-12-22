# ADR-052: Review Code Locally by Default

## Status

Accepted (2026-12-21)

Delivered with the change that makes local review the shipped default (`local-review-default`).

## Context

ARC holds that a reviewer is never the author of the change it reviews. Its standard review is the code review that
holds a change to that rule, and `review.standard_sources` is the ordered list of who may run it. A list can name
`delegated-agent`, a local evaluator that works in a fresh context before a change is published, or a hosted provider,
`coderabbit-pr` or `codex-pr`, which reviews an open pull request.

ARC shipped that list empty, and an empty list owes no review. A new install therefore got no review by anyone but the
author until someone configured a source, so the rule held only where a project had already chosen to apply it.

`delegated-agent` is the one source that needs no provider and no pull request. [ADR-045][adr-045] keeps its evaluator a
non-author: the evaluator discloses what it loaded, and ARC refuses to record a run by the change's author, or one the
author's reasoning reached unless the Owner accepts it.

An empty list also did not fully mean off. ARC would still prepare a local pass on request, reported a review as owed on
an Errand's status while its review step reported none, and rejected a request that carried an earlier attempt.

Alternatives considered:

- **Keep the empty default and document how to turn review on.** The rule stays unmet wherever nobody reads the
  document.
- **Ship a hosted provider as the default.** It needs an account, a repository integration and a pull request, so a new
  install cannot rely on it.
- **Let a session skip a code review when no evaluator can run.** A delegated planning review may be skipped with a
  note. Code review differs, because the code under review is the session's own: the author would be judging whether a
  check applies to its own work.
- **Let a review already recorded run on after the list is emptied.** That needs a test of what a change has recorded,
  and an interrupted preparation and a pass inherited from an earlier version of the change each fall on both sides of
  any simple one.
- **Keep preparing local passes on request while review is off.** A pass started that way needs its own path through
  findings, fixes and later passes, on design units and Errands alike.

## Decision

We will review code locally by default, with an evaluator that is not the author.

1. **The default is `[delegated-agent]`.** It applies to a new install and to a configuration that does not name
   `review.standard_sources`. It reviews a design unit delivered as one change, and a changed Errand under
   `branch.protection: full`.
2. **Hosted review is an opt-in.** ARC never assumes a hosted provider. A project adds one to the list itself.
3. **Code review has no session skip.** When no fresh context can run the evaluator, the review is still owed, and the
   session reports that it could not run. Turning review off is the project's decision, made with
   `review.standard_sources: []`, and never the session's.
4. **An empty list means off, for design units and Errands alike.** No standard review is owed, and ARC admits no new
   local pass. Preparing one is refused with a message that names the setting.
5. **A review under way keeps the stops ARC already computes for it.** Where a stop observes the review, the work waits
   for it to be run, cancelled or answered. Where none does, the review ends unfinished. A design unit that holds a
   stored hosted reservation keeps the sources it reserved.

## Consequences

### Positive

- A new install gets a review by someone other than the author before publication, with nothing to configure.
- Off has one meaning, one setting and one owner, and every command that reads the list agrees on it.
- A project without a hosted provider meets the same rule as one that has one.

### Negative

- Every design unit and every changed Errand under `full` protection costs a local review. What that costs a typical
  project in time and tokens is not measured.
- An Errand under `partial` protection, the shipped value, is not reviewed: it commits to the base branch with no branch
  or claim for a review to bind to.
- A local review cannot cover a private delivery plan's members before publication. Such a project is stopped before its
  first review and told which two settings work.
- Local review looks up the branch's pull requests, so a project whose origin names a repository needs a reachable
  origin and an authenticated `gh` earlier than publication did.
- A project that kept the shipped empty list can gain local review when ARC's files are updated, with no notice.

### Risks

- A review under way can be lost when the list is emptied, where no stop observes it: an Errand's review, or a design
  unit's review prepared in another clone. It takes a project emptying the list during a review.
- When the configuration file cannot be read, ARC applies its defaults, so review is on for that command even where the
  file turns it off. The error favors a review the project did not want over a missing one it did.

---

[adr-045]: adr-045-keep-local-evaluators-non-authors-by-disclosure.md
