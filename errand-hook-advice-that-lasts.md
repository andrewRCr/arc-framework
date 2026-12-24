## Description

### `[ ]` **Stop telling teams to add their checks to hook scripts that an update replaces**

- _Created:_ `2026-12-23`
- _Id:_ `129d2858`

- _Kind:_ Fix
- _Area:_ Checks and hooks

- _Observation:_ the shipped `githooks/README.md` (§ Hook Manager Compatibility) says a project without a hook manager
  may "add custom checks directly to the hook scripts in this directory". `init-recipe.json` classes those scripts as
  Framework, so every `arc update` replaces them. A team's own check, for sensitive files say, silently stops running;
  the summary gives only a count.

- _Approach:_ change the advice to one that lasts: adopt a hook manager, or declare the check in `arc-checks.yml`
  where that fits. Also decide whether an update should name a Framework file it replaces that someone had edited. The
  wording alone is small and should land before the first public release.

- _Confirmed in the source:_ the README's sentence and the recipe's class.

- _Captured during:_ a read-through of installation and updates. Read in the code on 2026-12-23, not reproduced:
  reproduce it before fixing.
