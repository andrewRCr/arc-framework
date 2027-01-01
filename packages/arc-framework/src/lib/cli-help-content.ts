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
    ["Inspect work and context:", ["status", "direction", "agenda", "view", "active", "locus", "inbox", "log", "recover"]],
    ["Plan and organize work:", ["start", "stub", "promote", "demote", "rename", "cohort", "decompose", "set-class", "set-priority", "set-stage", "finalize", "repoint-design"]],
    ["Run and resume work:", ["activate", "deactivate", "pause", "handover", "resume", "materialize", "reopen", "abandon", "task", "design-unit", "attest", "candidate"]],
    ["Review and land work:", ["review", "publish", "integrate", "merge", "base", "delivery", "release", "archive", "teardown"]],
    ["Run errands and synchronize:", ["errand", "route", "entry", "handoff", "edit", "save", "sync", "user"]],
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
  "direction": {
    summary: COMMAND_SUMMARIES["direction"],
    examples: [
      ["arc direction", "Read the whole order, with each item's ID and version"],
      ["arc direction --personal", "Read your own order in place of the project's"],
      ["arc direction --json", "Read it as JSON, with whether it is due to be confirmed"],
    ],
    notes: [
      ["What it shows:", "Each outcome in order with the entries that serve it, each marked Now, Next or Later from where the design units it names stand. "
        + "A Flag: line says what is wrong with an item and how to repair it. Units that run in no entry come last. "
        + "arc status --project opens with the same order, cut after ten entries of each outcome."],
      ["Your own order:", "--personal shows the order that you keep for yourself. It never appears in arc status --project, and a session's start shows it to you alone."],
      ["When to confirm it:", "--json says whether a person should confirm the order again: its date is 30 days old or more, a merge changed the order since, or it has no date."],
      ["Exit code:", "1 when the order cannot be read, with the repair. An order that nobody has written is no error."],
    ],
  },
  "direction check": {
    summary: COMMAND_SUMMARIES["direction check"],
    examples: [
      ["arc direction check old-name", "See what the records show about a name, and how to repair it"],
      ["arc direction check old-name --personal", "Give the entries of your own order in place of the project's"],
      ["arc direction check old-name --json", "Read it as JSON, with the edit for each entry"],
    ],
    notes: [
      ["When to use it:", "A Flag: line in arc direction says that a name fits no design unit, fits more than one, or cannot be read. "
        + "The name need not stand on an entry. A flag in your own order gives the command with --personal, which changes nothing of what the records say."],
      ["What it says:", "The unit's current name after a rename, or the units that a split sent its work to. "
        + "Otherwise what else the name is or was: an abandoned unit and when, a cohort and its open units, an Errand, or each open unit that has it with its UID."],
      ["The edit:", "Each entry that names it, with its ID and version, its Work line as it stands and the line to put in its place. "
        + "There is an edit only when the records give exactly one answer. Otherwise it says what they show and what may be missing. It changes nothing itself."],
      ["Exit code:", "0 whenever it can answer, also when it offers no edit or the order cannot be read. 1 when the records cannot be read, with the repair."],
    ],
  },
  "direction history": {
    summary: COMMAND_SUMMARIES["direction history"],
    examples: [
      ["arc direction history", "Read every change to the order, newest first"],
      ["arc direction history 1a2b3c4d", "Read how one item came to be where it is, or what it said before it left"],
      ["arc direction history --personal", "Read the changes to your own order"],
      ["arc direction history --json", "Read the changes as JSON"],
    ],
    notes: [
      ["What it shows:", "Each version that changed something, with its date and who made it, and each change with the text before and after. "
        + "An item was added, removed or moved, or its title, a field or its text changed. A removal by arc entry remove shows its kind and reason, and so does one that ARC made because the work had shipped."],
      ["Copies changed apart:", "Each change stands once, under the person who made it. A sync that only joins two copies shows nothing of its own, "
        + "also when it leaves a conflict open."],
      ["What moved:", "Nothing records which of two neighbors that swapped a person moved, so both show as moved."],
      ["Exit code:", "1 when the history cannot be read, or when no version held an item with that ID."],
    ],
  },
  "direction confirm": {
    summary: COMMAND_SUMMARIES["direction confirm"],
    examples: [
      ["arc direction confirm --expected-version <v>", "Confirm the order at the version that arc direction shows"],
      ["arc direction confirm --personal --expected-version <v>", "Confirm your own order in place of the project's"],
    ],
    notes: [
      ["What it does:", "It writes today as the day that the order was confirmed and changes nothing else. "
        + "That also answers the question that a merge raises when it marks the order unconfirmed."],
      ["The version:", "A confirmation is only for the order that the person saw. When the document has changed since, it is refused and nothing is written: "
        + "read the order again with arc direction, or arc direction --personal for your own, then confirm it at the version shown there."],
    ],
  },
  "direction tidy": {
    summary: COMMAND_SUMMARIES["direction tidy"],
    examples: [
      ["arc direction tidy", "Remove what has shipped, and see why the rest stays"],
      ["arc direction tidy --json", "Read the result as JSON"],
    ],
    notes: [
      ["Which orders:", "The project's and your own. Tidy takes no --personal. Each has a write and a result of its own, so one that cannot be updated does not hold up the other. Nobody else's order is read."],
      ["What goes:", "An entry goes when every design unit it names has shipped. Its removal is recorded as done with those names, and arc entry removals finds it later. "
        + "An outcome never leaves this way, nor does an entry that names no unit."],
      ["What stays:", "Every other entry that names work, each with the reason: a unit that has not shipped, or a name that is in doubt because it fits no unit, fits more than one, or belongs to a record that cannot be read. "
        + "A document with an unsettled conflict is left as it is."],
      ["Exit code:", "1 when a document could not be updated or an entry could not be taken out, with the repair. Running it again finishes the rest."],
    ],
  },
  "route": {
    summary: COMMAND_SUMMARIES["route"],
    examples: [
      ["arc route 1a2b3c4d --from personal --expected-version <v> --to project", "Move an entry"],
      ["arc route --file moves.json", "Move several entries in one write"],
      ["arc route --to project < entry.md", "Add a new entry"],
      ["arc route --to project --template", "Print the entry's shape there"],
      ["arc route --to project-direction --before 1a2b3c4d < entry.md", "Add to the project's direction"],
      ["arc route --to personal-direction < entry.md", "Add to the order that you keep for yourself"],
    ],
    notes: [
      ["Several at once:", "The request is {\"schemaVersion\": 1, \"entries\": [{\"id\", \"from\", \"expectedVersion\", \"to\", ...}]}, and - reads standard input. "
        + "Each entry takes section, homeVersion, kind, area, waitsOn, shapes, opening and decided, as the options of a single move do. "
        + "They move in the order given, and a request adds no new entry. "
        + "Entries that cannot move are named and left, the rest land, and the exit code is then 1."],
      ["A direction document:", "project-direction is the project's order and personal-direction your own, which ARC shows to nobody else. Standard input holds one entry under a ### heading or one outcome under a ## heading. "
        + "An entry goes beside another, last under an outcome, or at the end of the last list, which is also --under none. An outcome goes beside another, or after the last. "
        + "The place is found in the document as it stands at the write. Move or edit an item that is there with arc entry edit. No entry moves between a direction document and another list."],
    ],
  },
  "entry": { summary: COMMAND_SUMMARIES["entry"], notes: [["Related:", "arc entry edit --help, arc entry split --help, arc entry remove --help, arc entry removals --help"]] },
  "entry edit": {
    summary: COMMAND_SUMMARIES["entry edit"],
    examples: [
      ["arc entry edit 1a2b3c4d --in project --expected-version <v> --kind Fix", "Label an entry"],
      ["arc entry edit 1a2b3c4d --in personal --expected-version <v> --clear Remind", "Drop a field"],
      ["arc entry edit 1a2b3c4d --in project --expected-version <v> --text merged.md", "Replace everything below the fields"],
      ["arc entry edit 1a2b3c4d --in project-direction --expected-version <v> \\\n      --after 5e6f7a8b --why \"The rest builds on it\"", "Move an item of the project's direction"],
      ["arc entry edit --file edits.json --json", "Edit several entries in one write"],
    ],
    notes: [
      ["What it changes:", "Only what you name. A new text leaves the heading and the fields as they are. An entry that changed since you listed it is left as it is, with the version found. "
        + "Anyone edits the project inbox, each person their own inbox, and the owner a design unit's list or an Errand's description."],
      ["Several at once:", "The request is {\"schemaVersion\": 1, \"entries\": [{\"id\", \"in\", \"expectedVersion\", ...}]}, and - reads standard input. "
        + "Each entry takes kind, area, waitsOn, shapes, opening, decided, text and clear, a list of fields. "
        + "Entries that cannot be edited are named and left, the rest land, and the exit code is then 1."],
      ["A direction document:", "--in project-direction changes the project's order and --in personal-direction your own. An item takes --work, --why, --by, --done-when, --clear and --text, and --before, --after or --under to move it. An outcome moves with its entries. "
        + "The place is found in the document as it stands at the write, and an item whose neighbor is gone stays where it was. "
        + "In a request the options are work, why, by, doneWhen, before, after and under, and the moves apply in the order given."],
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
      ["A direction document:", "--from project-direction or personal-direction removes an entry or an outcome. An outcome's entries move to the end of the last list, and the result says how many. "
        + "--kept names another item there or an entry of any list. A removal from the project's names nothing in your personal inbox or your own order, since others could not find it, and no other list's removal names an item of either order. "
        + "Use --as folded without --kept in those cases, with a reason in your own words."],
    ],
  },
  "entry removals": {
    summary: COMMAND_SUMMARIES["entry removals"],
    examples: [
      ["arc entry removals 1a2b3c4d", "Find why an entry was removed"],
      ["arc entry removals --since 2026-01-01", "List every removal from a date on"],
    ],
    notes: [
      ["What it covers:", "The project inbox, the project's direction, every design unit's list, and your own personal inbox and direction. "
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
