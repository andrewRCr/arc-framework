## Inbound

### `[ ]` **Find what leaves `.arc/user/README.md` ignored after the hand migration, failing its install's first commit**
- _Shapes:_ `§ 2.7 The import (the hand migration and the refusal's remedy) and Success Criterion 9`
- _Created:_ `2026-12-03`
- _Id:_ `bcc95649`

- _Observation:_ the 2026-12-02 runtime check of the hand migration on a scratch project found the installed
  pre-commit link check (`validate-links.sh --staged`) refusing `AGENT-BRIEF.CONTRIBUTOR.md`'s link to `user/README.md`
  as an ignored path. A fresh `arc --no-input init --tools ""` alone does not reproduce it: the install ignores only
  `.arc/user/*/`, `git check-ignore` reports `.arc/user/README.md` as not ignored, and the link check raises no
  ignored-path error. The likely source is an ignore rule the migrated project already carries, such as one covering
  all of `.arc/user/`, which the fresh install leaves in place.

- _Approach:_ reproduce on the hand migration's scratch project. If a pre-existing ignore rule hides
  `.arc/user/README.md`, the migration steps or the refusal's remedy can say to narrow it before the install's commit.

- _Captured during:_ `adopter-install-authority`'s fold of inbound `68a0714a` (2026-12-03), which split this part
  out; the entry's links to eight files the install leaves out fold into that unit.

