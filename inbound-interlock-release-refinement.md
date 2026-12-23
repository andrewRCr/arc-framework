# Inbound

## Inbound

### `[ ]` **Streamline the release wrappers into the level's commit boundary: the decision and the starting design**

- _Shapes:_ `Purpose and the whole direction: the streamlined commands, what goes, the order and the interim`
- _Created:_ `2026-12-23`
- _Id:_ `35dda44c`

- _Observation:_ the release wrappers are kept and streamlined, decided on 2026-12-23 in `autonomy-levels`'
  draft-design after a comparison of three answers (stay as they are, streamline, none) that an independent reader
  checked against the code. `arc release commit` and `arc release push` become always on with a fixed grammar: a commit
  takes a message (`-m`, a file or standard input) and the task IDs to close, takes an amend of an unpushed commit and
  refuses one of a pushed commit; a push takes no arguments; no Git flag passes through. What they check before Git runs
  stays. Six things go, each recorded as a cut with what is lost: the opt-in and the per-machine marker, the three
  routing tags and `releaseRouting`, the interlock check (`checkInterlock`), the wrappers' audit entries, the
  pass-through of Git flags, and most of first-time setup (the allow rule and one watched call stay). The decision, the
  cuts, the comparison of who holds each need, what dropping them whole would have needed, and the evidence (70 refusals
  in about 3,100 wrapped calls, each harness's approval default, the files that name the wrappers) are in
  `draft-autonomy-levels.md` § The commit boundary and the release wrappers.
- _Approach:_ start this unit's design from that section. This unit owns the change to the two commands, to setup and to
  the workflows and rules that carry the routing tags, and the record that supersedes ADR-017 (ADR-018's half on wrapper
  authorization goes with it; ask for the number first). `autonomy-levels` owns what the boundary owes a level: the
  continue-or-stop answer before the commit, the close in the same call, the generation written by the command, and the
  refusal when a grant is missing, stale or suspended. Order: after `review-orchestration-right-sizing`, which rewrites
  the workflows holding most of the routing tags; project inbox `8d5686fc` (the amend refusal) lands before this starts;
  one Errand ahead of the prerelease takes the wrapper step out of first-time setup, and this change puts the allow rule
  and its watched call back. If this has not landed at the first public release, the wrappers ship as they are and a
  grant requires the opt-in until it does. First size: 6 to 10 of the person's hours, in no plan yet.
- _Captured during:_ `autonomy-levels` draft-design, the release-wrappers decision, 2026-12-23
