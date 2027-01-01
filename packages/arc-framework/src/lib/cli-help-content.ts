/** Help-only descriptions, examples, and display order; registrations own command syntax. */

import { COMMAND_SUMMARIES } from "./cli-help-summaries.js";

/** Presentation for one registered command. */
export interface HelpPage {
  readonly summary?: string;
  readonly purpose?: string;
  readonly examples?: readonly (readonly [string, string])[];
  readonly notes?: readonly (readonly [string, string])[];
  readonly optionGroups?: readonly (readonly [string, readonly string[]])[];
}

/** Task groups keyed by namespace path, with help-only member ordering. */
export const HELP_GROUPS: Readonly<Record<string, readonly (readonly [string, readonly string[]])[]>> = {
  "": [
    ["Inspect work and context:", ["status", "agenda", "view", "active", "locus", "inbox", "log", "recover"]],
    ["Plan and organize work:", ["start", "stub", "promote", "demote", "rename", "cohort", "decompose", "set-class", "set-priority", "set-stage", "finalize", "repoint-design"]],
    ["Run and resume work:", ["activate", "deactivate", "pause", "handover", "resume", "materialize", "reopen", "abandon", "task", "design-unit", "attest", "candidate"]],
    ["Review and land work:", ["review", "publish", "integrate", "merge", "base", "delivery", "release", "archive", "teardown"]],
    ["Run errands and synchronize:", ["errand", "autonomy", "route", "entry", "handoff", "edit", "save", "sync", "user"]],
    ["Set up and maintain ARC:", ["init", "join", "editor", "update", "health", "diff", "selection", "check", "config", "schema", "store"]],
  ],
  review: [
    ["Choose review work:", ["pre-publication", "resolve", "changeset", "lane", "adversarial"]],
    ["Run and respond:", ["launch", "hosted", "local", "respond", "reduce", "stop", "terminus"]],
    ["Check readiness:", ["status", "readiness", "checks", "change-request", "merge-method"]],
    ["Show findings:", ["report"]],
  ],
  user: [
    ["Prepare an identity:", ["add"]],
    ["Maintain references:", ["reconcile-references"]],
  ],
  errand: [
    ["Find and open work:", ["queue", "next", "check", "open", "link", "materialize"]],
    ["Pause and finish work:", ["leave", "merge", "close", "abandon", "promote"]],
  ],
  release: [
    ["Commit and push:", ["commit", "push"]],
    ["Configure and inspect:", ["status", "opt-in", "opt-out", "setup"]],
  ],
  delivery: [
    ["Prepare and transfer plans:", ["entry", "plan", "authoring", "eligibility", "compose", "transfer"]],
    ["Publish and inspect:", ["publish", "native", "position", "checks"]],
    ["Refresh and repair:", ["refresh", "review-fix", "reconcile", "rewrite", "rematerialize", "top-remedy"]],
    ["Land and clean up:", ["land", "teardown", "closeout"]],
  ],
};

const requestNotes: HelpPage["notes"] = [["Input and output:",
  "Provide exactly one JSON request file, - for stdin, or --schema. "
  + "Schema discovery prints the registered schema and referenced definitions.\n"
  + "JSON result output is automatic; --json is unsupported. Request facts must describe the actual target and state.",
]];

const readingRequestNotes: HelpPage["notes"] = [["Input and output:",
  "Provide exactly one JSON request file, - for stdin, or --schema. "
  + "Schema discovery prints the registered schema and referenced definitions.\n"
  + "The result reads first: its state, what it means and its next command line, with any carried stdin inlined; a "
  + "refusal or a stop prints on stderr. --json prints the one JSON result on stdout instead, with the same exit "
  + "status. Request facts must describe the actual target and state.",
]];

const requestSourceNotes: HelpPage["notes"] = [["Input and output:",
  "Read one JSON request from a file or - for stdin. The command result is JSON; no --json flag is needed.",
]];

const automaticRequestPaths = [
  "errand queue set",
  "handoff write",
  "candidate applicability resolve",
  "merge lock resolve",
  "merge lock hold",
  "merge lock release",
  "delivery authoring locate",
  "delivery authoring rematerialize",
  "delivery authoring rebind",
  "delivery closeout",
  "delivery entry inspect",
  "delivery checks observe",
  "delivery eligibility prepare",
  "delivery eligibility close",
  "delivery publish",
  "delivery native observe",
  "delivery native link",
  "delivery native unlink",
  "delivery native land-select",
  "delivery native land-prepare",
  "delivery native land-submit",
  "delivery native land-status",
  "delivery native land-release",
  "delivery refresh plan",
  "delivery refresh execute",
  "delivery refresh adopt",
  "delivery review-fix continue",
  "delivery review-fix plan",
  "delivery review-fix publish",
  "delivery review-fix acknowledge",
  "delivery position",
  "delivery land prepare",
  "delivery land apply",
  "delivery reconcile",
  "delivery rewrite",
  "delivery rematerialize",
  "delivery teardown",
  "delivery top-remedy"
] as const;

/** Intentional command presentation, independent of grammar and output behavior. */
export const COMMAND_HELP: Readonly<Record<string, HelpPage>> = {
  ...Object.fromEntries(Object.entries(COMMAND_SUMMARIES).map(([path, summary]) => [path, { summary }])),
  ...Object.fromEntries(automaticRequestPaths.map((path) => [path, {
    summary: COMMAND_SUMMARIES[path], notes: requestSourceNotes,
  }])),
  "edit": {
    summary: COMMAND_SUMMARIES["edit"],
    purpose: "arc edit opens the file for editing, not an editor. The file stays writable until arc save lays it read-only again.",
    examples: [["arc edit <archived-file>", "Open an archived file for an in-place correction"]],
  },
  "store repair-review-roots": {
    summary: COMMAND_SUMMARIES["store repair-review-roots"],
    notes: requestNotes,
    examples: [
      ["arc store repair-review-roots --schema", "Read the preview/apply request schema"],
      ["arc store repair-review-roots preview.json", "Preview an exact owner's producer before choosing a root"],
      ["arc store repair-review-roots - < apply.json", "Apply an explicit choice using its fresh preview basis"],
    ],
  },
  "errand merge": {
    summary: COMMAND_SUMMARIES["errand merge"],
    notes: [["Input and output:", "Read the exact approved merge request from a JSON file or - for stdin. "
      + "Use --json for the typed result; otherwise render the terminal outcome and continuation guidance."]],
  },
  "": {
    purpose: "Plan, run, review, and land development work with ARC.",
    examples: [
      ["arc status --project", "See project work"],
      ["arc start my-work", "Start a planned design unit"],
      ["arc view tasks --current", "Display the current task"],
    ],
    notes: [["Learn more:", "arc <command> --help — Read command-specific help\n"
      + "arc review <command> --help — Read help within a namespace\n"
      + "Docs: https://github.com/andrewRCr/arc-framework#readme\n"
      + "Issues: https://github.com/andrewRCr/arc-framework/issues"]],
  },
  "status": {
    summary: "Inspect work, project, and session state",
    examples: [
      ["arc status my-work --json", "Inspect an existing design unit as JSON"],
      ["arc status --project", "See the project work list"],
      ["arc status --session-init --json", "Read session initialization context"],
    ],
    optionGroups: [
      ["Work views:", ["--project", "--user", "--conflicts"]],
      ["Session context:", ["--session-init", "--session-handoff", "--recover"]],
      ["Refresh:", ["--fetch", "--local", "--no-fetch"]],
      ["Context writes:", ["--write-compaction-seed"]],
      ["Options:", ["--json", "--help"]],
    ],
    notes: [
      ["Defaults:", "Without a slug or mode flag, inspect identity, configuration, active work, and checkout projection.\n"
        + "Bare status, slug queries, and the user, project, and conflict views read local store state by default. "
        + "Use --fetch to pull remote state first.\n"
        + "Session initialization follows session.remote_sync for store pulls even with --local or --no-fetch. "
        + "Add --json for JSON output."],
      ["Choose one:", "A slug, --project, --user, --conflicts, --session-init, --session-handoff, or --recover. "
        + "These modes are mutually exclusive."],
    ],
  },
  "inbox": {
    summary: COMMAND_SUMMARIES["inbox"],
    examples: [
      ["arc inbox personal", "List your personal inbox"],
      ["arc inbox project --kind Fix", "See which project fixes are ready, and what the others wait for"],
      ["arc inbox personal --target my-unit --json", "List your entries that name a design unit"],
      ["arc inbox personal --triage --json", "Read everything a triage plans from"],
      ["arc inbox project --review", "See which project entries are due for an answer, in the order to take them"],
    ],
    notes: [
      ["The project inbox:", "Counts by area and kind, with the age of the oldest entry in each. The entries that need a decision, then those due for review, "
        + "then the ready, the waiting and those whose wait needs a look, grouped by the areas in inbox.areas. Last come the entries set apart, each with why: in flight, edited after it moved, or in conflict. "
        + "An age counts from the day a person last answered about the entry, or else from its capture, and a review is due after inbox.review_after_days. "
        + "--area and --kind narrow all of it, in JSON too, and match a label exactly."],
      ["The triage read:", "The undecided entries, each with its past removals from either inbox. The entries set apart, each with why: queued, in flight, edited after it moved, in conflict, or malformed. "
        + "Your Errand queue, with where each member went whose entry is gone. Each design unit an entry names, with its owner, state and scope window. "
        + "The search for past removals covers two periods of inbox.review_after_days."],
      ["The review read:", "The project entries that nobody has answered about for inbox.review_after_days, each with its past removals from either inbox over two such periods. "
        + "First those more than 30 days overdue or without a date, then the others you captured, then the rest, each oldest first. "
        + "Past half of the most the list can hold, those not due yet follow, closest to their review first. "
        + "It leaves out the entries set apart, and one in your Errand queue that arc errand next would not pass over. --review goes with --json alone."],
      ["Its reports:", "How many entries arrived and left in the last 30 days, or since a younger list was first saved. The entries you captured that someone else declined in that time. "
        + "How many entries wait on design units that nobody has started, with the age of the oldest. The entries set apart, each with why."],
    ],
  },
  "route": {
    summary: COMMAND_SUMMARIES["route"],
    examples: [
      ["arc route 1a2b3c4d --from personal --expected-version <v> --to project", "Move an entry"],
      ["arc route --file moves.json", "Move several entries in one write"],
      ["arc route --to project < entry.md", "Add a new entry"],
      ["arc route --to project --template", "Print the entry's shape there"],
    ],
    notes: [
      ["Several at once:", "The request is {\"schemaVersion\": 1, \"entries\": [{\"id\", \"from\", \"expectedVersion\", \"to\", ...}]}, and - reads standard input. "
        + "Each entry takes section, homeVersion, kind, area, waitsOn, shapes, opening and decided, as the options of a single move do. "
        + "They move in the order given, and a request adds no new entry. "
        + "Entries that cannot move are named and left, the rest land, and the exit code is then 1."],
    ],
  },
  "entry": { summary: COMMAND_SUMMARIES["entry"], notes: [["Related:", "arc entry edit --help, arc entry split --help, arc entry remove --help, arc entry removals --help"]] },
  "entry edit": {
    summary: COMMAND_SUMMARIES["entry edit"],
    examples: [
      ["arc entry edit 1a2b3c4d --in project --expected-version <v> --kind Fix", "Label an entry"],
      ["arc entry edit 1a2b3c4d --in personal --expected-version <v> --clear Remind", "Drop a field"],
      ["arc entry edit 1a2b3c4d --in project --expected-version <v> --text merged.md", "Replace everything below the fields"],
      ["arc entry edit --file edits.json --json", "Edit several entries in one write"],
    ],
    notes: [
      ["What it changes:", "Only what you name. A new text leaves the heading and the fields as they are. An entry that changed since you listed it is left as it is, with the version found. "
        + "Anyone edits the project inbox, each person their own inbox, and the owner a design unit's list or an Errand's description."],
      ["Several at once:", "The request is {\"schemaVersion\": 1, \"entries\": [{\"id\", \"in\", \"expectedVersion\", ...}]}, and - reads standard input. "
        + "Each entry takes kind, area, waitsOn, shapes, opening, decided, text and clear, a list of fields. "
        + "Entries that cannot be edited are named and left, the rest land, and the exit code is then 1."],
    ],
  },
  "entry split": {
    summary: COMMAND_SUMMARIES["entry split"],
    examples: [["arc entry split 1a2b3c4d --in project --expected-version <v> --file parts.md", "Put the parts in the entry's place"]],
    notes: [
      ["The parts:", "Two or more Markdown entries, each under its own ### heading, and - reads standard input. "
        + "The entry's ID stays on the part that carries its _Id:_ line, or on the first when none does, and the others get new ones. "
        + "Every part keeps the entry's Created, Captured by and Reviewed. All of them land, or none does."],
    ],
  },
  "entry remove": {
    summary: COMMAND_SUMMARIES["entry remove"],
    examples: [
      ["arc entry remove 1a2b3c4d --from personal --expected-version <v> \\\n      --as declined --reason \"Not worth it\"", "Remove an entry and say why"],
      ["arc entry remove 1a2b3c4d --from project --expected-version <v> \\\n      --as duplicate --reason \"Same bug\" \\\n      --kept project:5e6f7a8b --kept-version <v>", "Keep the other entry"],
      ["arc entry remove --file removals.json --json", "Remove several entries from one list"],
    ],
    notes: [
      ["Why it goes:", "--as is declined, folded (its content is now in a design unit or another entry), duplicate or done. --reason is one line of at most 300 characters. "
        + "A duplicate names the entry that stays with --kept and --kept-version, and so does a folded entry when its text went into another one. arc entry removals finds the reason later."],
      ["What is left alone:", "An entry that changed since you listed it or that has left the list for an open Errand, one in your personal inbox that waits in your Errand queue, and one whose --kept entry changed or has gone. "
        + "Anyone removes from the project inbox or a backlog design unit's list, and only the owner from any other design unit's list or an Errand's description."],
      ["Several at once:", "The request is {\"schemaVersion\": 1, \"entries\": [{\"id\", \"from\", \"expectedVersion\", \"as\", \"reason\"}]}, with kept and keptVersion where they apply, and - reads standard input. "
        + "All entries come from one list. Those that cannot be removed are named and left, the rest go, and the exit code is then 1."],
    ],
  },
  "entry removals": {
    summary: COMMAND_SUMMARIES["entry removals"],
    examples: [
      ["arc entry removals 1a2b3c4d", "Find why an entry was removed"],
      ["arc entry removals --since 2026-01-01", "List every removal from a date on"],
    ],
    notes: [
      ["What it covers:", "The project inbox, every design unit's list, and your own personal inbox. "
        + "An ID is unique only within one list, so one ID can return several entries.\n"
        + "An entry deleted by hand in its file has no recorded reason. "
        + "Ended design units whose history is not in this clone are named beside the results."],
    ],
  },
  "review resolve": {
    summary: "Resolve the next review-policy action",
    purpose: "Resolve the next configured review-policy action from a JSON request.",
    examples: [
      ["arc review resolve --schema", "Inspect the accepted request schema"],
      ["arc review resolve request.json", "Resolve a valid request file"],
      ["cat request.json | arc review resolve -", "Read a valid request from stdin"],
    ],
    notes: [
      ["Input and output:", "Supply exactly one request source or --schema. A request must match the schema, "
        + "and its facts must describe the actual review target and review state.\n"
        + "The result reads first, with its next command line; --json prints the review-policy result as JSON."],
      ["Related:", "arc review --help"],
    ],
  },
  "review changeset resolve": { summary: COMMAND_SUMMARIES["review changeset resolve"], notes: requestNotes },
  "review launch": { summary: COMMAND_SUMMARIES["review launch"], notes: readingRequestNotes },
  "review stop": { summary: COMMAND_SUMMARIES["review stop"], notes: readingRequestNotes },
  "review hosted await": { summary: COMMAND_SUMMARIES["review hosted await"], notes: [...readingRequestNotes, ["Timing:",
    "timeoutSeconds defaults to review.hosted_await_timeout_seconds and initialPollIntervalSeconds to "
    + "review.hosted_await_initial_poll_interval_seconds. A request above the 1800-second timeout or 60-second "
    + "interval limit waits at the limit, and the result's diagnostics name what the call used."]] },
  "review reduce": { summary: COMMAND_SUMMARIES["review reduce"], notes: readingRequestNotes },
  "review respond": { summary: COMMAND_SUMMARIES["review respond"], notes: readingRequestNotes },
  "review report": { summary: COMMAND_SUMMARIES["review report"], notes: [...requestNotes, ["Scope:",
    "Renders planning, criteria and standalone code-review findings. It stores nothing; arc review respond renders and "
    + "records a recorded code review's findings."]] },
  "review hosted request": {
    summary: COMMAND_SUMMARIES["review hosted request"],
    examples: [
      ["arc review hosted request --schema", "Inspect the accepted request schema"],
      ["arc review hosted request request.json", "Submit a valid request file"],
    ],
    notes: readingRequestNotes,
  },
  "review adversarial": { summary: COMMAND_SUMMARIES["review adversarial"], notes: [["Related:", "arc review adversarial record --help"]] },
  "review adversarial record": { summary: COMMAND_SUMMARIES["review adversarial record"], notes: readingRequestNotes },
  "review lane": { summary: COMMAND_SUMMARIES["review lane"], notes: [["Related:", "arc review lane read --help"]] },
  "review lane read": { summary: COMMAND_SUMMARIES["review lane read"], notes: readingRequestNotes },
  "review readiness": { summary: COMMAND_SUMMARIES["review readiness"], notes: readingRequestNotes },
  "review hosted settle": { summary: COMMAND_SUMMARIES["review hosted settle"], notes: readingRequestNotes },
  "review hosted dismiss": { summary: COMMAND_SUMMARIES["review hosted dismiss"], notes: readingRequestNotes },
  "review local prepare": { summary: COMMAND_SUMMARIES["review local prepare"], notes: readingRequestNotes },
  "review local attest": { summary: COMMAND_SUMMARIES["review local attest"], notes: readingRequestNotes },
  "review local cancel": { summary: COMMAND_SUMMARIES["review local cancel"], notes: readingRequestNotes },
  "review local resume": { summary: COMMAND_SUMMARIES["review local resume"], notes: readingRequestNotes },
  "review terminus accept": { summary: COMMAND_SUMMARIES["review terminus accept"], notes: requestNotes },
  "review": { summary: COMMAND_SUMMARIES["review"], notes: [["Related:", "arc review resolve --help"]] },
  "user": { summary: COMMAND_SUMMARIES["user"] },
  "errand": { summary: COMMAND_SUMMARIES["errand"], notes: [["Related:", "arc errand open --help"]] },
  "release": { summary: COMMAND_SUMMARIES["release"], notes: [["Related:", "arc release commit --help"]] },
  "delivery": { summary: COMMAND_SUMMARIES["delivery"], notes: [["Related:", "arc delivery plan --help"]] },
  "start": {
    summary: COMMAND_SUMMARIES["start"],
    examples: [
      ["arc start my-work", "Start an existing planned target"],
      ["arc start fresh-work --new", "Create and start a new target"],
      ["arc start my-work --here", "Start the planned target in this checkout"],
    ],
    notes: [["Example context:", "my-work denotes an existing planned target; fresh-work denotes a new target. "
      + "--here uses the current checkout instead of the default isolated worktree."]],
  },
  "view": {
    summary: COMMAND_SUMMARIES["view"],
    purpose: "Display a work artifact for a person from the current ARC work context.",
    examples: [
      ["arc view tasks --current", "Display the current task"],
      ["arc view spec --for my-work", "Display a named design unit's spec"],
    ],
    notes: [["Example context:", "The current task requires a work context with a task list. "
      + "my-work denotes an existing design unit with a spec."]],
  },
  "errand open": {
    summary: COMMAND_SUMMARIES["errand open"],
    examples: [
      ["arc errand open my-fix", "Open an isolated atomic concern"],
      ["arc errand open my-fix --from-inbox personal:1a2b3c4d", "Adopt an existing personal inbox entry"],
      ["arc errand open my-fix --isolate", "Open in a new worktree, leaving the primary free"],
    ],
    notes: [["Example context:", "Get an entry ID from arc inbox personal or arc inbox project. "
      + "Review and merge require their own approvals."]],
  },
  "autonomy": { summary: COMMAND_SUMMARIES["autonomy"], notes: [["Related:", "arc autonomy set --help, arc autonomy show --help"]] },
  "autonomy set": {
    summary: COMMAND_SUMMARIES["autonomy set"],
    purpose: "Hand over the run of the Errand this checkout holds, once a person has approved the exact text this prints, and end it at any time.",
    examples: [
      ["arc autonomy set merge-ready", "Print the text to approve and its ID, and write nothing"],
      ["arc autonomy set merge-ready --plan plan.md", "Ask for the plan and the run together"],
      ["arc autonomy set merge-ready --plan plan.md --confirm <id>", "Give the run once the person has said yes to that text"],
      ["arc autonomy set merge-ready --move", "Print the text that moves the run here from another clone"],
      ["arc autonomy set task", "End the run, in any clone and with no confirmation"],
      ["arc autonomy set merge-ready --entries 1a2b3c4d 2b3c4d5e", "Print the text that approves two queued entries, each for a run of its own"],
      ["arc autonomy set task --entries 1a2b3c4d", "Take that approval back and leave the entry queued"],
    ],
    notes: [["Example context:", "Run it in the checkout of an open Errand. plan.md holds the plan, and --plan - reads it from stdin. "
      + "Where anything the text shows has changed, the ID no longer matches and the new text is printed instead. "
      + "A suspended run goes on with a bare arc autonomy set merge-ready, once everything it was given for is as it was. "
      + "Get the ID of a queued entry from arc errand queue --json. Name the entries in the same order when you confirm."]],
  },
  "autonomy note": {
    summary: COMMAND_SUMMARIES["autonomy note"],
    purpose: "Log a deviation, a concern, a provisional decision or an ask of the run this checkout holds. An ask waits for the person's answer.",
    examples: [
      ["arc autonomy note --schema", "Print the forms a note takes"],
      ["arc autonomy note note.json", "Log one note, and print what goes above your ask where it is one"],
      ["arc autonomy note --break-out - < found.json", "Stop the run on something found, and print the whole ask"],
    ],
    notes: [["Input and output:", "Give exactly one JSON request file, - for stdin, or --schema. --break-out takes a form of its own, which --break-out --schema prints. "
      + "--json keeps what the person is shown apart from what you do next. An Errand that never had a grant keeps no log, and nothing is written for it."]],
  },
  "autonomy answer": {
    summary: COMMAND_SUMMARIES["autonomy answer"],
    purpose: "Record the person's answer before you act on it. What asked prints the command for each answer it takes.",
    examples: [
      ["arc autonomy answer 1a2b3c4d go-on --words - < reply.txt", "Record their words from stdin"],
      ["arc autonomy answer 1a2b3c4d reverse --words \"By length.\" --changed-direction", "Record a decision they reversed"],
    ],
    notes: [["Example context:", "1a2b3c4d is the ID of a stop or a provisional decision, which arc autonomy show lists with the answers each takes. "
      + "No answer gives a merge ahead, and one that is recorded is never changed."]],
  },
  "autonomy show": {
    summary: COMMAND_SUMMARIES["autonomy show"],
    examples: [
      ["arc autonomy show", "Show the record of this checkout's Errand"],
      ["arc autonomy show tidy-imports", "Show that of a work item by its slug or UID, a finished one too"],
    ],
  },
  "autonomy boundary": {
    summary: COMMAND_SUMMARIES["autonomy boundary"],
    purpose: "Learn whether the run may commit, publish or merge now. It answers continue with the command to run, or stop or break-out with the text a person has to answer.",
    examples: [
      ["arc autonomy boundary commit", "Ask before a commit, with nothing to hand over"],
      ["arc autonomy boundary commit checks.json", "Ask with the checks' results and the changed behavior for the person to see"],
      ["arc autonomy boundary publish - < request.json", "Ask before a publication, with review's act-ready result"],
      ["arc autonomy boundary merge --schema", "Print the form of the request"],
    ],
    notes: [["Input and output:", "Give the request as a JSON file, as - for stdin, or not at all. --schema prints its form. It holds only what ARC can't read for itself: checks, changed and result. publish and merge each take the whole act-ready result that arc review resolve gave for that act. "
      + "Relay the text for the person whole and unchanged, and record their answer with arc autonomy answer. --json keeps that text apart from what you do next. A stop is an answer too, so it exits with 0."]],
  },
  "errand next": {
    summary: COMMAND_SUMMARIES["errand next"],
    examples: [["arc errand next --json", "Inspect the next eligible queued entry"]],
  },
  "sync": {
    summary: COMMAND_SUMMARIES["sync"],
    examples: [
      ["arc sync --dry-run", "Inspect synchronization decisions"],
      ["arc sync", "Synchronize according to configured policies"],
    ],
  },
  "release commit": {
    summary: COMMAND_SUMMARIES["release commit"],
    purpose: "Run release validation and forward Git arguments after the required approval.",
    examples: [["arc release commit -F message.txt", "Commit with a valid message file"]],
    notes: [["Example context:", "message.txt is a valid commit-message file for the configured message format. "
      + "Git commit arguments are forwarded through the release validation cascade."]],
  },
};
