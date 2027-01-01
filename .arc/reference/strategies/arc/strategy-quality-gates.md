# Strategy: Quality Gates

Operator guidance for declaring project checks and choosing their deadlines. The check declaration lives in
`.arc/system/arc-checks.yml`; the verb's help and emitted remedies cover selection, reuse, and execution.

## Place checks by deadline

Assign each check to the earliest event before which its failure must be resolved. Keep the commit gate fast enough
for regular commits; put broader verification at push and the complete project suite at the merge quality gate.
The project decides which checks meet each deadline from its actual dependencies and measured costs.

Place a related-tests check at the push gate, with the merge quality gate's whole-suite run catching what the import
graph misses, unless changes often reach tests through inputs no import graph shows; then a whole-suite check holds
the push gate, and the related-tests check has no gate and declares `increment: true` and `widen: false`, so
`arc check increment` runs it as feedback over only the increment's changed files.

## Declare the inputs the check depends on

Include the source, configuration, dependency, and runtime inputs whose changes can alter the result. Inputs that
are too broad spend time on unrelated changes; inputs that omit a dependency can reuse a result that no longer covers
what the check examines. Choose scope from the check's real dependencies rather than its command's name.

Choose the commit-fix behavior to match the project's staging practice: automatic restaging or a failed hook that
leaves rewrites for the person to stage. Other verification requests run fix-capable checks as checks and report
rewrites as failures.

## Let a check settle a file both sides change

Some tracked files collect a line from each of many separate changes, such as a list of file hashes. Two branches that
share nothing else then both change that file, and the second one to merge stops to take in the base first. A check that
proves such a file right can vouch for it:

```yaml
checks:
  lint:hashes:
    command: [npm, run, -s, "lint:hashes"]
    gate: commit
    reads_index: true
    settles_overlap: [generated/hashes.json]
```

When a check vouches for every file that a branch and its base both changed, ARC has Git combine the two in a private
index and runs the check there, without touching the checkout. If Git combines them cleanly and the check passes, the
merge goes ahead as if the two shared no file. Otherwise it stops as it would without the check, and `arc base drift`
says why.

The declaration on the base branch decides which files count, so an entry takes effect once it has landed there. Every
check that vouches for a shared file must pass. The check's code comes from the branch's checkout, so the branch must
declare it exactly as the base does, and the checkout must have no uncommitted changes. A check that fixes files or
declares `environment_inputs` cannot vouch for one. Vouch for a file only where the check reads the file and everything
that makes it right from the index; a check that reads the working tree would judge the branch alone. ARC cannot tell
which files hold a check's code, so have the check fail when its own code differs from the index.

## Configure machine-local execution

Keep project commands ordinary. A machine may configure a check-runner executable and literal arguments in the flat
`checks.runner` key of its operating-system home file, `~/.arc/config.yml`:

```yaml
checks.runner: ["team-check-runner", "--profile", "development"]
```

A bare executable resolves through PATH; a relative executable with a directory component resolves from the machine
file's directory. Arguments receive no shell, environment-variable or tilde expansion. The setting has no project
YAML or Git-config override. Remove the key to disable it; repair invalid configuration before retrying.

Eligible checks opt in independently in the project declaration:

```yaml
checks:
  typecheck:
    command: ["npm", "run", "-s", "typecheck"]
    mode: project
    runner: true
    environment_inputs:
      CHECK_MODE: value
      CHECK_WEIGHTS_FILE: file
```

`runner` defaults to false and names no provider. Without a configured adapter, eligible checks retain native
execution without source capture or adapter preparation. Keep fixers, index certifiers, selection checks and builds
that update the caller checkout native; the first three cannot opt in. A configured adapter owns preparation,
admission and compatible placement or fallback. ARC does not bypass it for local execution when it cannot run.

Declare explicit scalar inputs as `value` and regular-file inputs as `file`. Capture occurs at actual dispatch, before
probes and commands, including native CI execution after artifact delivery. Unset, empty and nonempty bindings remain
distinct. File bytes are frozen and rebound to owned copies; paths do not define their identity. Reserved Git repository
selectors and derived `ARC_CHECK_*` channels cannot be explicit inputs. Forecast exposes names/kinds without values.

The adapter receives fixed source, bindings and planned invocations. Native statuses retain their meaning. Known
runtime qualification enables reusable lookup; unknown runtime can execute compatible work but cannot reuse or publish
passes. Even a reusable hit prepares and releases a context. Dependency preparation and resource policy belong to the
adapter, so measure their actual cold, warm and hit costs when choosing a machine setup.

After transport loss, keep retained inputs and use the adapter's plan-UUID recovery instructions to inspect and settle
ownership before removal or an explicit fresh retry. A cancellation acknowledgement alone proves no settlement. Never
infer completion from diagnostic output or launch replacement work while ownership remains uncertain.

The CLI package's [adapter guide][adapter-guide] specifies the complete wire contract and canonical encoding vectors.
Its `examples/check-runner/` directory ships an independent Node executable with configuration, limits and recovery
instructions; implementations in other languages need no Node SDK or framework-private imports.

## Opt in to native shard playback

Ordinary execution keeps one unsharded native command, with existing file batching where needed. On an eligible
check whose native command already supports sharding, opt its declared matrix into a configured runner:

```yaml
runner: true
shards:
  routed: true
  count: 2
  argument: "--shard={index}/{count}"
```

Shard metadata alone creates no local fan-out; CI keeps its declared matrix. ARC submits the complete routed plan
once when the adapter advertises `runGroup`, or replays the same planned invocations as mandatory serial singles.
A basic adapter therefore pays native shard overhead without parallel gain. Freeze explicit values and any native
partitioner's duration/weights file for every sibling; declare the latter as a `file` input.

Reusable evidence belongs to the whole parent, with known runtime coverage for every expected invocation and normal
closure. Ordinary failure does not suppress remaining planned diagnostics. Missing work cannot pass, and a completed
failure survives beside incomplete work. Honor native no-evidence and proved empty-share contracts; a native
controller-close failure still fails the check. Qualify native membership against an unsharded baseline for each
supported execution profile, and measure complete execution costs before claiming improvement. Unmeasured
deployments gain no implied qualification or speedup.

## Check state where it is edited

Git and index enumeration omit ignored projected state. Disk globs can still read those files: a per-clone
`.git/info/exclude` entry affects Git, but a tool's glob or ignore-file reader may never consult it. A disk glob can
therefore include protected files or files holding conflict markers that the editable selection excludes, and a fixer
that globs from disk rewrites projected files, which write-back keeps as hand edits.

Give each Markdown tool exactly the paths it should read: Git's list for repository content, and the editable
selection for projected state. Disable the tool's own glob expansion and ignore-file filtering for supplied operands;
use its literal-path syntax so brackets, spaces, and other filename characters cannot widen the request. Verify the
recipe by running the real tool over admitted and excluded fixtures, including ignored files.

Declare read-only state checks with `mode: selection` and omit `gate`. The commit hook checks links only in the Markdown
a commit stages, which never includes projected state, so link targets in state are checked only where the shipped link
validator is declared as a selection check. It accepts explicit filenames and checks a record's links to tracked files
for existence:

```yaml
checks:
  lint:state:links:
    command: [bash, .arc/system/.internal/scripts/validate-links.sh]
    mode: selection
    inputs: ["**/*.md"]
```

`arc check increment` and `arc check segment` run selection checks as feedback over files changed since the last save.
A named run such as `arc check run lint:state:links` checks the whole editable selection; `--changed` limits it to
changed files. These checks run without cached passes, never certify a Git-backed gate, and do not decide whether
state may be saved. Record-write validation owns state validity. An unavailable selection reports its reason; repair
the selection and retry the same request.

Keep fixing on demand over the authorized lint corpus, with write-authority and configuration validation before any
rewrite. A selection check is a read, so automatic fixer recipes do not belong in it.

## Handle failures at the caller's boundary

Follow [DEV-RULES.ARC][dev-rules-arc] § Quality gate failure. The result distinguishes failed enforcement from
feedback; a skipped check is never a pass. Workflow checks report their result before their existing approval gate.

---

[dev-rules-arc]: ../../../system/rules/DEV-RULES.ARC.md
[adapter-guide]: https://github.com/andrewRCr/arc-framework/blob/main/packages/arc-framework/README.md
