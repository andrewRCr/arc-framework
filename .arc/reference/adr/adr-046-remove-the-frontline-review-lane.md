# ADR-046: Remove the Frontline Review Lane

## Status

Accepted (2026-12-15)

Delivered with the change that removes the lane (`frontline-lane-removal`). ADR-045, delivered in the same change,
carries the rule under which the lane's stored records stay readable.

The accepted losses under Consequences that concern leftover work rest on two facts the Owner confirmed on 2026-12-11:
nobody had installed ARC beyond its own projects, and this repository had no other clone. `project-manager.ARC` watches
for a change in either; if one comes, those losses go back to the Owner.

## Context

ARC's review gate had two lanes. The standard lane carries the review a change owes, from a local evaluator or a hosted
one. The frontline lane was an optional, advisory review before publication, run with `arc review frontline resolve`
and `arc review frontline run`. Its only source was `coderabbit-cli`, a local CodeRabbit run, and its method,
`code-review-frontline`, shipped off.

Once the standard lane can run a local evaluator before publication, a frontline pass is one more pass at the same
point: at most a slot for a second model. The lane still cost every reader of the review gate. Thirty-seven source files
and 43 test files were named for it, 117 other source files mentioned it, and every standard request carried a flag for
it.

Removing the lane is not only deletion. Stored review records are suspended work that a newer build resumes: they hold
requests replayed as command input, saved next actions, replay tokens, and routing requirements compared with fresh
routing. The store has no version boundary, so an older and a newer build meet over the same records. In this
repository, every standard-lane record held at most one trace of the lane, the request flag; only the lane's own
records, 15 outcomes, 8 evidence records and 19 decisions, held more, and no live unit had a frontline finding,
response or saved step.

### Alternatives considered

- **Keep the lane for a second model.** No project asked for a second reviewer on one change, and the lane's machinery
  is the cost the change exists to remove.
- **An inert lane:** remove what starts frontline work, keep every continuation, and delete the rest later. It keeps
  most of the code.
- **Carry frontline work through the upgrade.** That keeps the lane's response, retry and settlement code.
- **Count leftover frontline work as done.** That needs exceptions in four places, and a record no build acts on would
  still read as settled.
- **Stop on unresolved frontline findings.** A stop that holds needs a check on at least four merge paths and a
  permanent command.
- **Rename the lane field now that one value remains.** Records, requests and results carry it; renaming it touches
  about 200 source files for no change in behavior.

## Decision

We will remove the frontline review lane, and nothing replaces it.

- **What goes.** Both `arc review frontline` commands with their help, request schemas and result envelopes; the
  `frontline` half of `--lanes` and the lane value `frontline` in every live request; every frontline state, action and
  payload in what a command returns; the `coderabbit-cli` source and its provider; the settings
  `review.frontline_sources` and `review.frontline_max_passes` and the Git config key `arc.frontlineSources`; the
  `code-review-frontline` method; routing's frontline activity and action; and the lane's admission, run, retry, skip,
  phase, follow-up, response and outcome-store machinery. The standard lane's hosted sources, `coderabbit-pr` and
  `codex-pr`, stay.
- **The lane field keeps one written value.** Records, requests and results keep `lane`, `arc review lane read` and
  `--lanes` keep their names, and `standard` is the only value a new build writes. The field is kept for a later lane.
- **Leftover frontline work stops with one shared error.** Where surviving code meets a stored frontline record it would
  have to act on, it stops; it never skips the record or counts it as standard-lane work. That covers a Candidate's
  frontline response or fix, a superseded Candidate whose responses only a frontline producer accounts for, a frontline
  producer with competing approved roots and no selector, `arc review respond` and `arc review reduce` on frontline
  input, root repair for a frontline producer, a saved checkpoint step at `arc integrate merge`, checked across the
  whole plan before its first action runs, and `arc attest` carrying forward a frontline step, which stops before it
  writes anything. Each command reports the error under its own error code with one remedy: "This unit has frontline
  review work, and this ARC version has no frontline lane. Finish the unit, through its merge, on an ARC version that
  has the lane.", saying "Errand" for "unit" for an Errand. A checkpoint whose merge the host already completed records
  its landing link and is not refused. The stop covers records a build with the lane writes and acts on. A record
  pairing fields no build pairs on its own, such as a standard request with a frontline ceiling or source, a standard
  response whose approved set carries a frontline binding, or a version-one standard policy with a frontline action,
  is outside the stop. No build writes one, and where a stored one fails is not promised.
- **The merge checks for leftover work.** At the removal's merge, every live unit's stored records, the saved
  checkpoints and the clone's machine-local review state are read, replay tokens and saved boundary actions decoded, for
  frontline findings, approved frontline responses, saved frontline steps, tokens with a frontline part other than a
  skip, a frontline producer with competing approved roots and no selector, and the routing reason
  `frontline-inactive`. A reason known to be present is the search's control. Store refs that only `origin` holds are
  named, not read, and a failed listing is reported as failed. Anything found goes to the Owner before the merge.

## Consequences

### Positive

- The review gate has one lane to read, configure and test, and one review a change owes.
- Live input and command results admit the standard lane only, so a request cannot name a lane that does not exist.
- A unit with leftover frontline work stops with a remedy that says where to finish it, rather than failing to parse.

### Negative

- No second model reviews one change. This is reconsidered when a project asks for one.
- A unit with leftover frontline work stops on the new build with one shared error, not a message for each command, and
  is finished on the older build.
- A frontline producer with competing approved roots and no selector stops on the new build. A selection the older
  build made is read as stored, and the new build grants nothing from it. Where every competing root carries performed
  work, the older build stops too, as it does today: `arc store repair-review-roots` answers `policy-blocked`, and the
  unit needs the separate reconciliation that answer names.
- A review started where the frontline method was off meets the existing mismatch refusals, whose remedies do not name
  the older version, and is finished there.
- A status read of a saved frontline step shows it as stored, or fails where the result is validated.
- Store refs that only `origin` holds are named by the merge check, not read.

### Risks

- A frontline finding that appears after the merge check, or after the check has read its unit's ref, is neither shown
  nor blocking. Only an older build can still make one.
