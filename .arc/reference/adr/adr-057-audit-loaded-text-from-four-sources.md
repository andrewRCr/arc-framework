# ADR-057: Audit Loaded Text From Four Sources

## Status

Accepted (2026-12-31)

Delivered with the change that adds the evaluation harness (`workflow-eval-harness`).

## Context

ARC loads its rules when a session starts, so that nothing depends on the agent noticing that it should look something
up. The session pays for that text on every model call. So each passage raises a question: would the agent do the right
thing without it?

[ADR-056][adr-056] gives ARC a harness that can answer part of that. It runs a job with a passage in place and with it
cut, and compares what the agent did. Such a trial is good evidence in one direction only:

- **A loss shows that the passage is needed.** In one job, a session opens on a handoff that names a commit the branch
  does not have. With the full text, none of ten opening reports left the disagreement out. With two passages cut, nine
  of ten did.
- **No loss shows little.** Ten clean trials without a passage still allow it to be missed about one time in four. A
  short, fresh session is also the easiest condition that a model gets, and the coding tool's own instructions may say
  the same thing.

This is how mutation testing reads a mutant that survives: a removal that no test notices shows a gap in the tests, not
code that is safe to delete.

ARC's strategy for procedure text had called evals the type system of judgment prose. A type checker can show that a
kind of error is absent. A trial can show only that an error is present, and only for the model it ran on.

Alternatives considered:

- **Cut a passage after enough clean trials.** The number needed to rule out an occasional miss is out of reach, and
  each new model starts the count again.
- **Compare the full text with one trimmed version over every job.** It was planned at 25 trials and never run, because
  a pilot and a control showed that its jobs could not register a loss.
- **Let a line printed by the CLI stand in for a passage.** It was tried on the two passages above. Most reports passed
  the line on, and only one session in ten looked at Git, where every session with the full text did.
- **Leave the loaded text unexamined.** Then it only grows, and nobody can say which parts carry weight.

## Decision

We will judge whether a loaded passage is needed from four sources, taken in this order. No single one clears a cut.

1. **Records of real sessions.** Does the situation arise in real work, and what happened when it did? This costs no
   trial. It can't show that the passage caused what happened.
2. **A screen.** Three trials ask whether an agent gets it wrong without the passage. Any wrong one keeps the passage.
   Three clean ones make it a candidate to cut and no more.
3. **A retest in real context,** for a passage whose loss would be costly. This is not built. Until it is, such a
   passage stays loaded.
4. **A cut with a named tripwire.** The cut's row in the coverage map names the failure that the passage prevented and
   where it would show. The passage comes back the first time it does.

These rules go with them:

- **A comparison decides that a passage is kept, never that it goes.** It runs ten trials with the text and ten
  without, after a gate of three with it. Its table for reading them is fixed beforehand. Two passages cut together are
  kept together until they are split.
- **A clean result on the practice project is a lead.** The case for a cut comes from records of real work.
- **A rule that guards something irreversible rests on neither prose nor a trial.** It belongs in the CLI or in a hook.
- **The coverage map says what is known.** It has a row for each passage of the files it covers, with one of four
  states: assigned, shown to fail without, could not register, or untested. A passage with no row is untested. No state
  says that a passage is safe to cut.
- **Evals are not a type system for prose.** They are the only instrument that tests judgment text. They run when a
  person asks, and a change that has none is not blocked.
- **The harness makes no cut.** It names candidates. Whoever owns what a session loads decides.

## Consequences

### Positive

- Nobody can shorten ARC's rules on the strength of a clean run, which is the easiest result to get.
- A passage that is shown to be needed has evidence that a later edit has to answer.
- What isn't known is visible. Most passages start as untested, and the map says so.

### Negative

- Loaded text shrinks slowly. No passage is cut by the change that sets these rules, and most have no evidence yet.
- Every result ends with its model. After a change of the default model, a screen has to be run again before anything
  is cut on it, and someone has to notice.
- The map covers part of the text that a session loads, and a person mends it when that text moves.

### Risks

- A rule may be held up by a second copy, in a hook, a skill's description or the coding tool's own instructions. A
  screen would then call the passage a candidate although only the copy makes it look so.
- A tripwire works only if someone connects the later failure with the cut.

---

[adr-056]: adr-056-evaluate-arc-with-on-demand-trials.md
