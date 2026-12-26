# Local lint rules

Module-local architecture predicates and the file-level doc comment check run through ESLint using its parsed
TypeScript source.

`arc/ref-completed-failure` checks `.ts` modules under `src/lib/store/ref/` for exit-code decisions without proof of
completed Git failure through the canonical `isCompletedGitFailure` import. It follows direct `const` projections and
single-return helpers, reporting the offending operand through ESLint.

Architecture bans live in the ESLint configuration as one table. Rooted directory scopes use
`**/*.{ts,tsx,cts,mts}`; exact files express narrower scopes and exceptions. Composition partitions those anchors
without enumerating current source files, so future modules receive every matching row's rules.

Three predicates are ratchets rather than fail-closed bans. `store-raw-state` keeps the raw state helpers — meta
parsing, shared meta line reading, and kind registrations, the lifecycle indexes, state-ref tree access, the Candidate
and transition record stores, the Git transition-record enumeration, the Errand record snapshot and transaction, and the
inbox writer — inside `lib/store/`. `surface-names` keeps the literal surface names and path fragments inside the layout
resolver. `work-unit-paths` keeps layout-resolver calls for work-unit state inside `lib/store/`: work-unit artifacts,
containers, and placement roots, cohort documents, and the Candidate, integration-boundary, and transition records. A
call whose address kind the linter cannot read counts, and so does passing the resolver or a layout namespace on, or
loading the layout module by require or a dynamic import. Their existing violations are recorded in `eslint-
suppressions.json` as a floor, and rerouting a caller shrinks it toward zero. Suppressions are counted per file and rule
rather than per site, so each ratchet reports under its own rule ID, `arc/store-raw-state`, `arc/surface-names`, or
`arc/work-unit-paths`, and a floor never covers a violation of another predicate in the same file. A violation that
raises a file's recorded count fails lint; one that replaces a fixed violation of the same rule in the same file keeps
the count and passes unseen, as it does for the size limits recorded there. A ratchet counts only the sites it names: a
module that wraps a helper or the resolver passes what it reads to its own callers uncounted.

`arc/module-doc-comment` requires each `src/` module to open with a `/**` doc block describing its purpose: one among
the comments before the module's first token, after any shebang. `eslint-plugin-jsdoc`'s `require-jsdoc` covers the
exported functions; the plugin's own file-overview rule is not used because it demands an `@file` tag. A module whose
first statement carries its own doc block passes, since nothing in the comment tells the two apart. Modules and
exported functions that predate both rules are recorded in `eslint-suppressions.json` as a floor.

`arc/comment-final-period` holds the house comment style's final periods: a comment of one sentence or a fragment ends
without a period, and one of several sentences ends each paragraph with one. A doc block's description and each of its
tags are judged apart; consecutive own-line `//` comments form one comment, and a trailing one stands alone. Fenced code
and list items are fragments, a code span or link never ends a sentence, and a period after `e.g.`, `i.e.`, `etc.` or
`vs.` ends none. Directive comments, such as `@ts-expect-error`, `eslint-disable` and triple-slash references, are
skipped. The rule runs only on the files `eslint.config.js` lists as following the style. An area's sweep adds its files
there and switches on ESLint's `capitalized-comments` for them. To scan other files, name the rule on the command line
from this directory: `npx eslint --rule '{"arc/comment-final-period": "error"}' <paths>`.

`arc/time-limit-class` holds every limit a test declares to a named class: a case's, suite's or hook's own limit, any
`timeout` or `timeoutMs` property or parameter default, and the argument of `AbortSignal.timeout`. A limit passes as a
call to `timeLimit` or a name, and fails when it holds a numeric literal outside such a call, following names declared
in the same file. Pass `{ timeout: timeLimit("<class>") }` to `vi.waitFor`, `vi.waitUntil` and `expect.poll`.
The rule requires a timeout property in an object literal and accepts options passed as another expression.
Tests are linted without type information, so a helper's limit parameter is typed `TimeLimit` and the
test type check rejects a bare number passed to it. A limit a test checks goes through `unscaledTimeLimit`, which the
rule reports anywhere, under the rule's disable comment with its reason after `--`. `arc/time-limit-disable-reason`
reports such a comment with no reason, since a directive suppresses every report of the rules it names. A number
exported from one module and used as a limit in another, and an inline watchdog timer, pass both checks. Both rules run
on every test file under `__tests__/`.

`npm run -s comment-style:check -- <base>`, run from the repository root, checks that a sweep restyles comments and
nothing else. It compares the working tree with the merge base of `<base>` and HEAD. Code tokens must match, read from
the parsed syntax tree so text inside a template or regular expression stays code, and so must the places a line break
separates two tokens, since adding one after `return` ends the statement. Directive comments must match
exactly, and so must a doc block's tag names, types and declared names; its wording may change only in case and final
periods. A `//` comment may be rewritten. Changed words that name an identifier anywhere in the repository are listed
for a person to read. The check reads TypeScript and JavaScript only, so shell scripts and Git hooks are checked by hand.
