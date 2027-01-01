# ADR-056: Evaluate ARC With On-Demand Trials

## Status

Accepted (2026-12-31)

Delivered with the change that adds the evaluation harness (`workflow-eval-harness`).

## Context

Most of ARC is text that a model reads and acts on: workflows, methods and rules. The CLI has tests, and the text has
lint. Nothing showed whether a session that reads the text does what it asks, how often it does, or what it costs. So a
change to a workflow was judged by reading it.

A trial can show some of this: an agent gets a job, works on it under one version of ARC, and what it did is scored.
Trials differ from tests in ways that shape the design:

- **They vary.** The same job can end differently, so one trial says little.
- **They cost.** One review of a real plan took between 1.1 and 2.4 million tokens, most of them read again from the
  cache.
- **They run an agent unattended,** with a shell, on a person's machine and subscription.
- **They are easy to read as one hopes.** The person who writes ARC's text also writes the job, the mark and the
  account of the result.
- **A small job can end before the part under test has anything to do.** The harness's practice project has under sixty
  lines of code and one user. A design conversation there can find nothing to settle, and then a plain agent does as
  well as ARC. That is a fact about the job.

Alternatives considered:

- **Another runner,** as each stood on 2026-12-31. `claude plugin eval`, in Claude Code from 2.1.269, runs a session
  with nobody to answer it, and its documentation says that it has no graders in custom code. The Superpowers project's
  harness (`superpowers-evals`, commit `f993ea5`) is close in purpose, and no license was found for it. Inspect AI
  0.3.299 documents API keys and cloud providers. Its source also takes a bearer token, but nothing in the pages read
  says that a Claude subscription works.
- **A runner of our own.** It would repeat what Coder Eval already does: drive the coding tool, play a simulated person
  and record the conversation.
- **The runner's container mode.** Rootless podman refused its network setup, and each trial would by default have got
  a copy of the configuration folder with the sign-in in it.
- **Trials on the machine's own sign-in.** They would share a writable folder with every other session on the machine.
- **Trials in CI, or on a key billed by the token.** Spending would then follow from a push and not from a choice.
- **Marks stated in the design.** A mark can be written well only after a rehearsal shows what the job does.
- **Faults planted in a small project as review cases.** Every reviewer found them, plain agents included.

## Decision

We will evaluate ARC with trials that a person starts, on a harness in `evals/`.

1. **A result can call for a fix. It can't call for a cut, and it proves nothing about work of another size.** A part
   that fails in every repeat is broken and gets fixed. A tie, a loss or a win on the practice project is a lead. A
   review of a real plan or change can improve the reviewer's brief and never retires it. Whether a part is needed or
   worth its cost is a question for cases from real work.
2. **Plain agents price ARC. They are not opponents.** They run beside it on the same job, with the same permission to
   act, to show what a part changes and what it costs.
3. **Rules come before trials.** Each scenario's mark, rule, scorer and answer key is fixed by a reviewed commit before
   the first trial that counts under it. A rehearsal may come first and never joins a result. A mark or rule that
   changes after its results were seen turns those results into leads. The account lists every departure.
4. **A run is built from the commit under test.** The CLI is packed from that commit and installed as a user would
   install it, so text that isn't merged can be tried. Each trial records the commit of its build and that of its
   scenario's files.
5. **Coder Eval 0.12.20 is the runner, and the whole tool set is pinned.** It is open source, plays a simulated person
   and runs on a Claude subscription. A lock file fixes the runner, its SDK and the coding tool inside that SDK, each
   with its hash. The runner's own feature is used wherever it has one. The harness adds what it lacks: the boundary, a
   stop and a token cap over a batch, a check on what the simulated person says, a judge that needs no API key, and the
   build from a commit.
6. **Runs are on demand.** Each has a token cap and a person's yes. They use the person's subscription, through a token
   made for trials, with every tool at its default reasoning level. Nothing runs in CI or on a schedule.
7. **A trial stays inside its boundary.** A sandbox gives it an empty configuration folder and hides every home but the
   pinned tools. Its only way out is a filter that lets through the model's hosts. The agent and the simulated person
   each get a box of their own inside it, so the agent can't read the facts that the person holds. Tools that act on
   the account are removed, and a call to a tool outside the approved list voids the attempt. So does a file that holds
   the token.
8. **Each run is read by itself, and every run but a rehearsal is published.** Trials of different models, levels or
   tool versions never share a figure. A dropped run is published as counts, with the reason. A script works out every
   figure in an account from the tables beside it.
9. **Review cases are this project's own first reviews.** A case is a pull request or a plan as it stood when it was
   first reviewed. Its key holds the faults in that text that a complete review found, the first one or a later one, and
   that were accepted. Each key is audited by one rule before a batch uses it. What a review finds outside the key is
   counted apart and never scored as wrong.
10. **Nothing in `evals/` ships, and no `arc` command depends on it.**

## Consequences

### Positive

- A question about ARC's text can be put to a trial, on any commit, by adding a folder.
- A result can be checked by someone who didn't run it, from the rule's commit to the last figure.
- A result can't quietly remove a part of ARC. That takes evidence from real work and a decision of its own.
- A trial can't reach the person's sign-in, their other repositories or their account.

### Negative

- Few questions get answered. Three trials show only a large difference, and a result holds for one coding tool, one
  model and one reasoning level.
- Cases from real work are scarce, and a person has to prepare and check each one. The practice project can't take
  their place.
- Nothing checks ARC from release to release. A change that makes it behave worse goes unnoticed unless someone runs
  the job that would show it.
- The boundary works on Linux only.
- Published tables remain after a trial's records are gone, so a later question about what an agent said can't always
  be answered.

### Risks

- The runner calls itself beta, and its file formats may change. Only the harness's own code reads them, and a small
  script that drives the coding tool directly is the fallback.
- The keys lean toward ARC, because past reviews used ARC's brief and found what it asks for.
- The token for trials lasts longer than a normal sign-in, and no documented way to revoke one was found. A trial can
  send it only to the model's hosts.
- A trial can still read files outside the homes and send them to the model.
