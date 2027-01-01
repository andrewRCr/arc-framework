/**
 * ARC Framework CLI entry point.
 *
 * Pure Commander wiring — registers commands and connects each to its handler.
 * Command logic lives in `src/handlers/`, orchestrators in `src/commands/`,
 * and I/O adapters in `src/lib/io-context.ts`.
 */
import { rejectUnsupportedReviewJson, rejectUnsupportedReviewOutputJson } from "./lib/command-input/review-json-option.js";
import { addEntryOptions } from "./lib/command-input/entry-options.js";
import { addDirectionFieldOptions } from "./lib/command-input/direction-field-options.js";
import { addPlaceOptions } from "./lib/command-input/place-options.js";
import { formatCommandPath } from "./lib/command-input/command-path.js";
import { registerProjectionHooks } from "./lib/store/projection/command-hooks.js";
import { projectionCommandBinding } from "./lib/store/projection/engine.js";

import { fileURLToPath } from "node:url";

import { Command, CommanderError, Help, Option } from "commander";

import { getFrameworkVersion } from "./lib/version.js";
import { applyArcHelp, configureArcHelp } from "./lib/cli-help.js";
import { formatUnexpectedError, writeDebugErrorStack } from "./lib/errors.js";
import { refuseLocalReviewRootCommand } from "./lib/local-review-root.js";
import { enterRealWorkingFolder } from "./lib/real-working-folder.js";
import {
  runDevBuildGuard,
  createDevBuildGuardDeps,
  refreshDevBuildAfterAction,
  rerunDevCommand,
} from "./lib/dev-check.js";
import { reviewRequestAction } from "./lib/command-input/review-request-action.js";
import { bindReviewCommandCheckout, withInteractionContext } from "./lib/command-input/interaction-context.js";
import { isDecomposeMachineReadableInvocation } from "./lib/work-unit/decompose-command-routing.js";
import { throwCheckParserResult, writeCheckParserDiagnostic } from "./lib/checks/usage.js";
import type { InitOptions } from "./handlers/init.js";
import type { JoinOptions } from "./handlers/join.js";
import type { StartOptions } from "./handlers/start.js";
import type {
  ErrandCheckOptions,
  ErrandNextOptions,
  ErrandMaterializeOptions,
  ErrandLeaveOptions,
  ErrandCloseOptions,
  ErrandAbandonOptions,
  ErrandPromoteOptions,
} from "./handlers/errand.js";
import type { ErrandLinkOptions } from "./lib/errand/link-input.js";
import type { ErrandOpenOptions } from "./lib/errand/open-input.js";
import type { ErrandMergeOptions } from "./handlers/errand-merge.js";
import type {
  BaseDriftOptions,
  BaseMergeOptions,
  BaseSyncOptions,
} from "./handlers/base.js";
import type {
  DeliveryComposeOptions,
  DeliveryPlanAbandonOptions,
  DeliveryPlanFromBranchOptions,
  DeliveryPlanFromTasksOptions,
  DeliveryPlanInventorySchemaOptions,
} from "./handlers/delivery.js";
import type { DeliveryExecutionOptions } from "./handlers/delivery-execution.js";
import type { DeliveryEntryInspectOptions } from "./handlers/delivery-entry.js";
import type {
  DeliveryTransferExportOptions,
  DeliveryTransferImportOptions,
} from "./handlers/delivery-transfer.js";
import type {
  PromoteOptions,
  StubOptions,
  MaterializeOptions,
  ActivateOptions,
  PublishOptions,
  ReopenOptions,
  AbandonOptions,
  ArchiveOptions,
  TeardownOptions,
} from "./handlers/lifecycle.js";
import type { DecomposeOptions } from "./handlers/decompose.js";
import type { AttestOptions } from "./handlers/lifecycle-delivery-review.js";
import type {
  UserReconcileReferencesOptions,
} from "./handlers/user.js";
import type { ConfigStatusCliOptions, ConfigValidateCliOptions } from "./handlers/config.js";
import type {
  ActiveStatusCliOptions,
  ActiveRosterCliOptions,
  ActiveInFlightCliOptions,
} from "./handlers/active.js";
import type { EntryEditOptions, EntryRemoveOptions, EntrySplitOptions } from "./handlers/entry.js";
import type { RouteFileOptions } from "./handlers/route.js";
import type { StatusCliOptions } from "./handlers/status.js";
import type { AgendaCliOptions } from "./commands/agenda/index.js";
import type { SchemaListOptions, SchemaInstallOptions } from "./handlers/schema.js";
import type { LocusCliOptions } from "./handlers/locus.js";
import type { ViewCliOptions } from "./handlers/view.js";
import type { RecoverAuditOptions } from "./handlers/recover.js";
import type { SyncOptions } from "./handlers/sync.js";
import type { LogStandaloneOptions } from "./handlers/log.js";
import type {
  IntegrationCheckpointOptions,
  IntegrationMergeOptions,
} from "./handlers/integration.js";
import type {
  ReviewPrePublicationOptions,
  ReviewChangeRequestOpenOptions,
  ReviewChangeRequestResolveOptions,
  ReviewMergeMethodResolveOptions,
  ReviewChecksAwaitOptions,
  ReviewStatusOptions,
} from "./handlers/review.js";
import type { DeliveryMemberChecksOptions } from "./handlers/delivery-member-checks.js";
import type { WuReconcileOptions } from "./handlers/reconcile.js";
import type { HandleCheckCommitMessageOptions } from "./commands/check.js";
import type {
  ReleaseSetupInstallOptions,
  ReleaseSetupPrintPatternsOptions,
  ReleaseSetupUninstallOptions,
  ReleaseSetupVerifyOptions,
} from "./commands/release.js";

/** a reading-first result's `--json` option: the same exit status, and its JSON on stdout even for a refusal */
const RESULT_JSON_HELP = "Print the one JSON result in place of the reading";

const program = new Command();
configureArcHelp(program);

program
  .name("arc")
  .description("CLI for installing, updating, and managing ARC framework files")
  .option("--no-input", "Forbid prompts, presenters, editors, and ambient child-process input")
  .option("--skip-projection", "Skip automatic projection work for this command, leaving edits pending")
  .addOption(new Option("--rebuild-projection", "Rebuild this checkout's projection from current state instead of replaying the changes since it was last laid")
    .conflicts("skipProjection"))
  .version(getFrameworkVersion());

// --- Checks ---

const checkCmd = program
  .command("check")
  .description("Run standalone repository checks")
  .configureOutput({ writeErr: writeCheckParserDiagnostic })
  .exitOverride(throwCheckParserResult);

checkCmd
  .command("run")
  .description("Run declared checks by id. A selection check receives the whole selection with no scope or --all, "
    + "named paths with --paths, and changed selection with --changed, --staged, or --range.")
  .argument("<ids...>", "Declared check identifiers")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .option("--ci", "Include CI-only checks and apply no fixes")
  .option("--staged", "Check the index against HEAD")
  .option("--changed", "Check the staged worktree against HEAD")
  .option("--range [base]", "Check the staged worktree from a base")
  .option("--all", "Run every requested check")
  .option("--paths <paths...>", "Check named repository-relative paths")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, ids: string[], opts: import("./commands/check.js").CheckScopeOptions) => {
      await (await import("./commands/check.js")).handleCheckRun(ids, opts, context);
    },
  ));

checkCmd
  .command("gate")
  .description("Run a declared check gate")
  .argument("<gate>", "commit, push, or merge")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .option("--ci", "Include CI-only checks and apply no fixes")
  .option("--staged", "Check the index against HEAD")
  .option("--changed", "Check the staged worktree against HEAD")
  .option("--range [base]", "Check the staged worktree from a base")
  .option("--all", "Run every requested check")
  .option("--paths <paths...>", "Check named repository-relative paths")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, gate: string, opts: import("./commands/check.js").CheckScopeOptions) => {
      await (await import("./commands/check.js")).handleCheckGate(gate, opts, context);
    },
  ));

checkCmd
  .command("segment")
  .description("Run commit and push checks over the unpublished segment, plus changed projected selection feedback")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .option("--ci", "Include CI-only checks and apply no fixes")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: import("./commands/check.js").CheckIncrementOptions) => {
      await (await import("./commands/check.js")).handleCheckSegment(opts, context);
    },
  ));

checkCmd
  .command("new-head")
  .description("Run checks over a newly committed head")
  .requiredOption("--from <ref>", "Earlier head to compare")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .option("--ci", "Include CI-only checks and apply no fixes")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: import("./commands/check.js").CheckIncrementOptions & { from: string }) => {
      await (await import("./commands/check.js")).handleCheckNewHead(opts, context);
    },
  ));

checkCmd
  .command("increment")
  .description("Run commit checks, early push file feedback, changed projected selection feedback, and the checks declared for the increment as feedback; list other push checks as left to the push gate")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .option("--ci", "Include CI-only checks and apply no fixes")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: import("./commands/check.js").CheckIncrementOptions) => {
      await (await import("./commands/check.js")).handleCheckIncrement(opts, context);
    },
  ));

checkCmd
  .command("pre-commit")
  .description("Run declared checks over the commit index")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: import("./commands/check.js").CheckIncrementOptions) => {
      await (await import("./commands/check.js")).handleCheckPreCommit(opts, context);
    },
  ));

checkCmd
  .command("pre-push")
  .description("Run declared checks over the checked-out branch's pushed range")
  .argument("<remote>", "Pushed remote name, or empty under a hook manager")
  .argument("<url>", "Pushed remote URL, or empty under a hook manager")
  .option("--json", "Emit a versioned JSON envelope")
  .option("--force", "Run selected checks without reusing passes")
  .option("--dry-run", "Forecast checks without executing them")
  .option("--serial", "Run checks one at a time")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, remote: string, url: string, opts: import("./commands/check.js").CheckIncrementOptions) => {
      await (await import("./commands/check.js")).handleCheckPrePush(remote, url, opts, context);
    },
  ));

const storeCmd = program.command("store").description("Manage ARC state stored in Git refs");
storeCmd.command("repair-review-roots")
  .description("Preview competing approvals and explicitly select one eligible branch while retaining every approved response.")
  .argument("[file]", "JSON request file, or - for stdin")
  .option("--schema", "Emit the versioned JSON request schema")
  .action(withInteractionContext({ machineReadable: () => true },
    async (_context, file: string | undefined, options: import("./commands/store-review-root-repair.js").StoreReviewRootRepairOptions) => {
      await (await import("./commands/store-review-root-repair.js")).handleStoreReviewRootRepair(file, options);
    }));
storeCmd.command("conflict").description("Inspect a retained work-item conflict or discard its alternative")
  .argument("<uid>", "Owner UID").argument("<kind>", "Registered work-item conflict kind")
  .argument("<id>", "Exact conflict ID")
  .option("--discard", "Accept the current state and discard this retained alternative")
  .option("--json", "Emit the complete conflict or resolution result as JSON")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true },
    async (_context, uid: string, kind: string, id: string, options: import("./commands/store-conflict.js").StoreConflictOptions) => {
      await (await import("./commands/store-conflict.js")).handleStoreConflict(uid, kind, id, options);
    }));
storeCmd.command("personal").description("Show or answer for personal state publication")
  .argument("[choice]", "publish or keep")
  .option("--to <address>", "Require the current state push address to match")
  .action(async (choice: string | undefined, options: { to?: string }) => {
    await (await import("./commands/store-personal.js")).handleStorePersonal(choice, options);
  });
storeCmd.command("migrate").description("Move stored state or finish a recorded move")
  .option("--to <remote-or-url>", "Move state to a remote or backing URL")
  .option("--trial", "Build and report the move without landing it")
  .option("--leave-source", "Finish leaving the recorded source")
  .option("--personal <choice>", "Use publish to confirm copying published personal records")
  .option("--json", "Emit the move report or refusal as JSON")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true },
    async (context, options: import("./commands/store-migrate.js").StoreMigrateOptions) => {
      await (await import("./commands/store-migrate.js")).handleStoreMigrate(options, context);
    }));
storeCmd.command("remote").description("Show or set this clone's ref store remote roles")
  .argument("[remote]", "Remote name").argument("[role]", "push, read, or off")
  .option("--own-state", "Select the remote for this clone's project state")
  .option("--personal <choice>", "Use publish to confirm copying published personal records")
  .option("--json", "Emit the store result as JSON")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true },
    async (context, remote: string | undefined, role: string | undefined, options: import("./commands/store-remote.js").StoreRemoteOptions) => {
      await (await import("./commands/store-remote.js")).handleStoreRemote(remote, role, options, context);
    }));

program
  .command("hook-validate-frontmatter", { hidden: true })
  .argument("[paths...]", "Staged paths to validate")
  .action(async (paths: string[]) => {
    (await import("./scripts/validate-frontmatter.js")).runValidateFrontmatterCommand(paths);
  });

function isDashPrefixedCheckSourceEscaped(
  rawArgs: readonly string[],
  input: readonly string[],
): boolean {
  if (input.length !== 1) return false;
  const commandIndex = rawArgs.findIndex(
    (value, index) => value === "check" && rawArgs[index + 1] === "commit-msg",
  );
  if (commandIndex === -1) return false;
  const tail = rawArgs.slice(commandIndex + 2);
  const terminator = tail.indexOf("--");
  return terminator !== -1
    && tail.length === terminator + 2
    && tail[terminator + 1] === input[0];
}

checkCmd
  .command("commit-msg")
  .description("Validate a commit message without committing")
  .usage("<file | -> [--json]")
  .argument("[input...]", "Commit-message file path, or - for stdin")
  .allowUnknownOption(true)
  .option("--json", "Emit a versioned JSON envelope")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, input: string[], opts: HandleCheckCommitMessageOptions) => {
      await (await import("./commands/check.js")).handleCheckCommitMessage(
        input,
        {
          ...opts,
          dashPrefixedSourceAllowed: isDashPrefixedCheckSourceEscaped(process.argv, input),
        },
        context,
      );
    },
  ));

// --- Init & Join ---

program
  .command("init")
  .description("Initialize ARC framework in the current project")
  .option("-y, --yes", "Skip prompts, use defaults")
  .option("--name <string>", "Project name")
  .option("--pm-mode <mode>", "PM mode: none, arc-in-git, external")
  .option("--tools <csv>", "Comma-separated tool list")
  .option("--identity <name>", "Personal workspace identity (fresh installation only)")
  .option("--team", "Enable team mode (requires --yes)")
  .option("--reconfigure", "Change structural settings on an existing installation")
  .option("--dry-run", "Preview reconfigure changes without applying (requires --reconfigure)")
  .action(withInteractionContext(
    { yes: "compatibility" },
    async (context, opts: InitOptions) => {
      await (await import("./handlers/init.js")).handleInit(opts, context);
    },
  ));

program
  .command("join")
  .description("Join an existing ARC project as a team member or contributor")
  .option("--contributor", "Set role to contributor (default: maintainer)")
  .option("-y, --yes", "Skip prompts, use defaults")
  .option("--tools <csv>", "Comma-separated tool list")
  .option("--identity <name>", "Personal workspace identity (fresh setup only)")
  .option("--reconfigure", "Change personal workspace settings (role, tools)")
  .action(withInteractionContext(
    { yes: "compatibility" },
    async (context, opts: JoinOptions) => {
      await (await import("./handlers/join.js")).handleJoin(opts, context);
    },
  ));

// --- Work units ---

const wu = program
  .command("design-unit")
  .description("Current design-unit operations");

wu
  .command("reconcile [slug]")
  .description("Plan or apply version-checked repairs owned by the current design unit")
  .option("--apply", "Apply the exact version-checked repairs to the store")
  .option("--json", "Emit a typed JSON result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string | undefined, opts: WuReconcileOptions) => {
      await (await import("./handlers/reconcile.js")).handleWuReconcile(slug, opts, context);
    },
  ));

program
  .command("start [name]")
  .description(
    "Start a design unit in the ref store. By default, create an isolated worktree with a detached HEAD. "
    + "Use --here to start in the current worktree.",
  )
  .option(
    "--here",
    "Work in the current worktree, no spawn: cold-start a fresh design unit, or bring up an existing backlog stub",
  )
  .option(
    "--from <pointer-or-blurb>",
    "Seed a new design unit started with --here — issue ref → Origin; "
    + "documents and descriptions pass through for assessment",
  )
  .option(
    "--class <value>",
    "Resolved Class (Light | Heavy | Novel) for a stub still `[TBD]` — the start ceremony records it in the meta",
  )
  .option("--new", "Require a fresh design unit with an available slug in the store")
  .option("-y, --yes", "Skip the confirmation prompt for an in-place cold start")
  .action(withInteractionContext(
    { yes: "compatibility" },
    async (context, name: string | undefined, opts: StartOptions) => {
      await (await import("./handlers/start.js")).handleStart(name, opts, context);
    },
  ));

// --- Lifecycle verbs (top-level peers of `arc start`) ---
// Each takes an optional positional so a bare invocation reaches the handler's
// candidate-list surface; slug-required verbs refuse a missing target there.

program
  .command("stub [name]")
  .description("Create a new backlog design unit at a committed tier (provisional | planned)")
  .option("--commitment <tier>", "Committed backlog tier: `provisional` or `planned` (required)")
  .option("--priority <priority>", "Design-unit priority, e.g. `P1` (required)")
  .option("--origin <ref>", "External reference (issue / URL) → meta `Origin`")
  .option("--design <ref>", "Design artifact (spec / draft) → meta `Design`")
  .option(
    "--cohort <path>",
    "Enrol under <cohort> or <cohort>/<subcohort>: place the member in that planned-tier cohort path",
  )
  .option("--class <value>", "Initial resolved Class (Light | Heavy | Novel); omitted → `[TBD]`")
  .action(withInteractionContext(
    { yes: "none" },
    async (context, name: string | undefined, opts: StubOptions) => {
      await (await import("./handlers/lifecycle.js")).handleStub(name, opts, context);
    },
  ));

program
  .command("decompose <origin>")
  .description("Plan, execute, extract, finish, revise, or discard one decomposition")
  .option("--preflight", "Emit a canonical read-only starter map for the storage backend")
  .option("--execute <cut-map>", "Create members and store a cut for retirement with --finish")
  .option("--extract <cut-map>", "Create members and store an extraction that keeps the origin design unit")
  .option("--finish", "Preview finishing a stored cut with --finish. Apply it with --finish --apply <authority>.")
  .option("--revise [cut-map]", "Emit a fresh map without an operand, or preview a revision from the supplied map")
  .option("--discard", "Preview discarding a stored cut. Use --apply to land the preview")
  .option("--apply <authority>", "Apply an approved finish, revision, or discard preview authority")
  .action(withInteractionContext(
    {
      machineReadable: isDecomposeMachineReadableInvocation,
    },
    async (context, origin: string | undefined, opts: DecomposeOptions) => {
      await (await import("./handlers/decompose.js")).handleDecompose(origin, opts, context);
    },
  ));

program
  .command("rename <slug> <new-slug>")
  .description(
    "Rename a stored design unit or cohort by slug or UID. Update eligible design-unit branches and checkouts",
  )
  .option("--settle-move <generation>", "Settle only the deferred move with this marker generation from its destination")
  .option("--cohort", "Select only a cohort, by slug or UID")
  .option("--json", "Emit the rename result and follow-up report as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, newSlug: string, opts: { json?: boolean; settleMove?: string; cohort?: boolean }) => {
      await (await import("./handlers/lifecycle.js")).handleRename(slug, newSlug, opts, context);
    },
  ));

const cohort = program.command("cohort").description("Manage cohorts selected by slug or UID");
cohort
  .command("close <cohort>")
  .description("Close a cohort selected by slug or UID")
  .option("--yes", "Confirm closing the cohort")
  .option("--json", "Emit one machine-readable result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, subject: string, opts: { yes?: boolean; json?: boolean }) => {
      await (await import("./handlers/cohort.js")).handleCohortClose(subject, opts, context);
    },
  ));
cohort
  .command("remove <cohort>")
  .description("Remove an empty cohort selected by slug or UID")
  .option("--yes", "Confirm removing the cohort")
  .option("--json", "Emit one machine-readable result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, subject: string, opts: { yes?: boolean; json?: boolean }) => {
      await (await import("./handlers/cohort.js")).handleCohortRemove(subject, opts, context);
    },
  ));

program
  .command("promote [slug]")
  .description("Raise a provisional stub to planned (requires a resolved `Class`)")
  .option("--class <value>", "Resolved Class (Light | Heavy | Novel) when the stub is still `[TBD]`")
  .action(withInteractionContext(
    { yes: "none" },
    async (context, slug: string | undefined, opts: PromoteOptions) => {
      await (await import("./handlers/lifecycle.js")).handlePromote(slug, opts, context);
    },
  ));

program
  .command("demote [slug]")
  .description("Lower a planned stub back to provisional")
  .action(withInteractionContext(
    {},
    async (context, slug: string | undefined) => {
      await (await import("./handlers/lifecycle.js")).handleDemote(slug, context);
    },
  ));

program
  .command("resume [slug]")
  .description("Clear a design unit's pause in the ref store")
  .action(withInteractionContext(
    {},
    async (context, slug: string | undefined) => {
      await (await import("./handlers/lifecycle.js")).handleResume(slug, context);
    },
  ));

program
  .command("materialize [slug]")
  .description(
    "Give an owned in-flight design unit a local checkout. By default, create a worktree. "
    + "Use --here to bind the current worktree.",
  )
  .option(
    "--here",
    "Bind this worktree and check out the design unit’s linked branch, if any. Otherwise, keep the current HEAD",
  )
  .action(withInteractionContext(
    {},
    async (context, slug: string | undefined, opts: MaterializeOptions) => {
      await (await import("./handlers/lifecycle.js")).handleMaterialize(slug, opts, context);
    },
  ));

program
  .command("activate [slug]")
  .description("Raise a planning design unit to Active (defaults to the current design unit)")
  .option("--type <type>", "Working-branch type, e.g. `feat` — composes `<type>/<slug>` (required)")
  .option("--action <action>", "Next action pointer → meta `Next Action` (required)")
  .action(withInteractionContext(
    {},
    async (context, slug: string | undefined, opts: ActivateOptions) => {
      await (await import("./handlers/lifecycle.js")).handleActivate(slug, opts, context);
    },
  ));

program
  .command("deactivate [slug]")
  .description("Undo a premature activation: Active → Planning (defaults to the current design unit)")
  .action(withInteractionContext(
    {},
    async (context, slug: string | undefined) => {
      await (await import("./handlers/lifecycle.js")).handleDeactivate(slug, context);
    },
  ));

program
  .command("publish [slug]")
  .description(
    "Schedule publication for an Active design unit: Active → Integrating (defaults to the current design unit)",
  )
  .option("--action <action>", "Override meta `Next Action` (default: the publication boundary's own pointer)")
  .option("--allow-advisories", "Retain every surfaced advisory-only reconcile finding and enter review")
  .option("--json", "Emit the typed publication-resume boundary as JSON")
  .option("--criteria-result <file | ->", "The publication ask's returned criteria result and the Owner's approval as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string | undefined, opts: PublishOptions) => {
      await (await import("./handlers/lifecycle.js")).handlePublish(slug, opts, context);
    },
  ));

const integrateCmd = program
  .command("integrate")
  .description("Run integration checkpoint and merge procedures");

integrateCmd.action(() => {
  console.error("error: `arc integrate` is a procedure namespace; use `arc publish` to schedule publication.");
  const subcommands = integrateCmd.commands.map((command) => `arc integrate ${command.name()}`);
  console.error(
    subcommands.length > 0
      ? `Available subcommands: ${subcommands.join(", ")}.`
      : "Available subcommands: none yet.",
  );
  process.exitCode = 1;
});

integrateCmd
  .command("checkpoint <name>")
  .description("Compose one typed integration-readiness verdict")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, name: string, opts: IntegrationCheckpointOptions) => {
      await (await import("./handlers/integration.js")).handleIntegrationCheckpoint(name, opts, context);
    },
  ));

integrateCmd
  .command("merge <name>")
  .description("Execute one approved integration checkpoint and merge its exact head")
  .requiredOption("--checkpoint <handle>", "Opaque checkpoint handle returned by integrate checkpoint")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, name: string, opts: IntegrationMergeOptions) => {
      await (await import("./handlers/integration.js")).handleIntegrationMerge(name, opts, context);
    },
  ));

program
  .command("reopen [slug]")
  .description(
    "Withdraw an Integrating design unit back to Active (defaults to the current design unit); closes its open PR",
  )
  .option("--keep-pr", "Convert the PR to a draft instead of closing it")
  .option("--task <task>", "Return to an exact reopened task instead of the reads or Candidate preparation")
  .action(withInteractionContext(
    {},
    async (context, slug: string | undefined, opts: ReopenOptions) => {
      await (await import("./handlers/lifecycle.js")).handleReopen(slug, opts, context);
    },
  ));

program
  .command("abandon [slug]")
  .description("Destroy a pre-merge design unit (artifacts, branch, worktree) — prints the impact plan; requires --yes")
  .option("-y, --yes", "Confirm the destructive cascade (required to proceed)")
  .action(withInteractionContext(
    { yes: "authority" },
    async (context, slug: string | undefined, opts: AbandonOptions) => {
      await (await import("./handlers/lifecycle.js")).handleAbandon(slug, opts, context);
    },
  ));

program
  .command("archive [slug]")
  .description(
    "Sweep a shipped design unit to completed/ by slug or UID (defaults to the current design unit); "
    + "computes the dated path",
  )
  .option("--pr-url <url>", "Integration PR URL → meta `PR URL` (absent writes a placeholder + warns)")
  .option("--completed <date>", "Completion date YYYY-MM-DD → meta `Completed` (defaults to today)")
  .option("-y, --yes", "Confirm the archive of a design unit with no recorded merge")
  .action(withInteractionContext(
    { yes: "authority" },
    async (context, slug: string | undefined, opts: ArchiveOptions) => {
      await (await import("./handlers/lifecycle.js")).handleArchive(slug, opts, context);
    },
  ));

program
  .command("teardown [name]")
  .description("Clean up a retired design unit by slug or UID: reap refs, remove or husk its worktree, and prune")
  .option("--branch <branch>", "Reap a merged recordless chore/<slug> branch by exact name")
  .option("--husk <absolute-path>", "Replay cleanup for one exact registered detached husk")
  .option("-y, --yes", "Confirm removal of eligible stamped husks when no name or branch is supplied")
  .action(withInteractionContext(
    { yes: "authority" },
    async (context, name: string | undefined, opts: TeardownOptions) => {
      await (await import("./handlers/lifecycle.js")).handleTeardown(name, opts, context);
    },
  ));

program
  .command("pause [slug]")
  .description("Pause work in place and report unshared changes")
  .option("--reason <text>", "Reason (required for the first pause)")
  .option("--waits-on <slug>", "Design unit that blocks resumption")
  .option("--waits-on-note <text>", "Prose describing what resumption awaits")
  .option("--resume-notes <text>", "Context for resuming work")
  .option("--open", "Open to takers")
  .option("--no-waits-on", "Clear the wait")
  .option("--no-resume-notes", "Clear resume notes")
  .option("--no-open", "Close to takers")
  .action(withInteractionContext({}, async (context, slug: string | undefined, opts: import("./handlers/lifecycle-collaboration.js").PauseCommandOptions) => {
    await (await import("./handlers/lifecycle.js")).handlePause(slug, opts, context);
  }));
program
  .command("handover [slug]")
  .description("Hand a design unit to another owner once its work is shared")
  .requiredOption("--to <identity>", "New owner")
  .action(withInteractionContext({}, async (context, slug: string | undefined, opts: { to?: string }) => {
    await (await import("./handlers/lifecycle.js")).handleHandover(slug, opts, context);
  }));

const task = program.command("task").description("Close or defer design-unit tasks, and correct their commit captures");
task
  .command("close [ids...]")
  .description("Close tasks and capture the increment's code commits")
  .option("--commit <sha>", "Capture an explicit commit (repeatable)",
    (value: string, previous: string[]) => [...previous, value], [])
  .option("--state-only", "Close without capturing commits")
  .action(withInteractionContext({}, async (context, ids: string[], opts: { commit?: string[]; stateOnly?: boolean }) => {
    await (await import("./handlers/task.js")).handleTaskClose(ids, opts, context);
  }));
task
  .command("defer <id>")
  .description("Defer a task and cascade its parent marker")
  .action(withInteractionContext({}, async (context, id: string) => {
    await (await import("./handlers/task.js")).handleTaskDefer(id, context);
  }));
task
  .command("uncapture <ids...>")
  .description("Remove commit captures recorded on tasks")
  .option("--commit <sha>", "Remove this commit's capture (repeatable)",
    (value: string, previous: string[]) => [...previous, value], [])
  .action(withInteractionContext({}, async (context, ids: string[], opts: { commit?: string[] }) => {
    await (await import("./handlers/task.js")).handleTaskUncapture(ids, opts, context);
  }));

program
  .command("set-class <class> [slug]")
  .description("Set a design unit's Class at any lifecycle placement: Light | Heavy | Novel")
  .action(withInteractionContext(
    {},
    async (context, workClass: string, slug?: string) => {
      await (await import("./handlers/lifecycle.js")).handleSetClass(workClass, slug, context);
    },
  ));

program
  .command("set-priority <priority> [slug]")
  .description("Set the current or named design unit's Priority: P1 | P2 | P3")
  .action(withInteractionContext(
    {},
    async (context, priority: string, slug?: string) => {
      await (await import("./handlers/lifecycle.js")).handleSetPriority(priority, slug, context);
    },
  ));

program
  .command("set-stage <stage>")
  .description(
    "Set the current design unit's planning-stage pointer (meta `Current Workflow`): "
    + "draft-design | create-spec | generate-tasks",
  )
  .option(
    "--advance",
    "Advance to <stage> at a stage boundary: also reset `Next Action` to the `[begin current workflow]` sentinel",
  )
  .action(withInteractionContext(
    {},
    async (context, stage: string, opts: { advance?: boolean }) => {
      await (await import("./handlers/lifecycle.js")).handleSetStage(stage, opts, context);
    },
  ));

program
  .command("finalize <fire-point>")
  .description(
    "Persist a planning ceremony's finalize facts (meta `Class` / `Task List` / `Next Action`) "
    + "at its fire-point: create-spec | amend-design | generate-tasks",
  )
  .option("--class <value>", "Resolved Class to persist (Light | Heavy | Novel) — required at every fire-point")
  .action(withInteractionContext(
    {},
    async (context, firePoint: string, opts: { class?: string }) => {
      await (await import("./handlers/lifecycle.js")).handleFinalizeStage(firePoint, opts, context);
    },
  ));

program
  .command("attest <name>")
  .description("Attest a verified design-unit Candidate while leaving lifecycle State unchanged")
  .option("--json", "Emit the typed pre-publication locus as JSON")
  .option(
    "--new-root",
    "Root a new lineage over the current fully verified subject, superseding a blocked Candidate",
  )
  .option("--scope <scope>", "Verification scope for convergence: focused | full", "full")
  .option(
    "--verification-evidence-ref <reference>",
    "Fresh verification evidence reference for a convergence attestation",
  )
  .option(
    "--expected-candidate <candidate-id>",
    "Require the blocked Candidate selected by a prior attestation refusal",
  )
  .option(
    "--expected-subject <subject-digest>",
    "Require the staged subject selected by a prior attestation refusal",
  )
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, name: string, opts: AttestOptions) => {
      await (await import("./handlers/lifecycle-delivery-review.js")).handleAttest(name, opts, context);
    },
  ));

const candidate = program
  .command("candidate")
  .description("Resolve Candidate lineage transitions");

const candidateApplicability = candidate
  .command("applicability")
  .description("Classify and bind Candidate applicability");

candidateApplicability
  .command("resolve <name> <input>")
  .description("Re-derive and bind one exact applicability selection")
  .action(withInteractionContext(
    { machineReadable: () => true },
    async (context, name: string, input: string) => {
      await (await import("./handlers/candidate.js")).handleCandidateApplicabilityResolve(name, input, context);
    },
  ));

program
  .command("repoint-design <event> [slug]")
  .description(
    "Advance a named or current design unit's design pointer (meta `Design`) at a planning event: "
    + "draft-created | spec-finalized",
  )
  .option("--audit-draft", "Read the stored draft content and version as JSON without repointing")
  .option("--audited-draft-version <version>", "Finalize only if the draft matches this audited version, or is absent with 'absent'")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.auditDraft === true },
    async (context, event: string, slug: string | undefined, opts: { auditDraft?: boolean; auditedDraftVersion?: string }) => {
      await (await import("./handlers/lifecycle.js")).handleRepointDesign(event, slug, opts, context);
    },
  ));

const errand = program
  .command("errand")
  .description("Open, preserve, resume, complete, or inspect an Errand lifecycle.");

const errandQueue = errand
  .command("queue")
  .description("List the person's reference-based execution queue")
  .option("--json", "Emit the typed queue listing")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, opts: { json?: boolean }) => {
    await (await import("./handlers/errand-queue.js")).handleErrandQueue(opts, context);
  }));

errandQueue
  .command("set <file>")
  .description("Replace the execution queue from a versioned JSON file or - for stdin")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, file: string) => {
    await (await import("./handlers/errand-queue.js")).handleErrandQueueSet(file, context);
  }));

errand
  .command("next")
  .description("Find the next eligible entry in your Errand queue without opening it")
  .option("--json", "Emit the typed queue-head result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: ErrandNextOptions) => {
      await (await import("./handlers/errand.js")).handleErrandNext(opts, context);
    },
  ));

errand
  .command("check")
  .description("Report which in-flight work items touch the target path(s) — advisory, never blocks")
  .option("--target <paths...>", "Target path(s) the errand will edit (prefix-matched)")
  .option("--json", "Emit overlap facts as JSON (for skill consumption)")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: ErrandCheckOptions) => {
      await (await import("./handlers/errand.js")).handleErrandCheck(opts, context);
    },
  ));

errand
  .command("open <slug>")
  .description("Open an errand in the free primary or a provisioned transient worktree")
  .option("--type <type>", "Errand branch nature-type: fix, chore, refactor, or hotfix (default: chore; full protection only)")
  .option("--intent <text>", "Free-text statement of the errand's concern (default: the slug)")
  .option("--from-inbox <list:id>", "Adopt an inbox entry by personal:<id> or project:<id> from arc inbox")
  .option("--expected-version <version>", "Start only while the entry is at this listed version")
  .option("--from-offer", "Start only while the entry is still the queue's current offer (use with --from-inbox and --expected-version)")
  .option("--isolate", "Always provision a transient worktree, leaving the primary free (full protection only)")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandOpenOptions) => {
      await (await import("./handlers/errand.js")).handleErrandOpen(slug, opts, context);
    },
  ));

errand
  .command("link <slug>")
  .description("Move an inbox entry into an in-flight Errand's description")
  .option("--from-inbox <list:id>", "Select the entry by personal:<id> or project:<id> from arc inbox")
  .option("--expected-version <version>", "Require the entry version shown by arc inbox")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandLinkOptions) => {
      await (await import("./handlers/errand.js")).handleErrandLink(slug, opts, context);
    },
  ));

errand
  .command("leave <slug>")
  .description("Preserve an Errand tail and close its local occupancy")
  .addOption(new Option("--state <state>", "Tail state")
    .choices(["paused", "awaiting-merge"])
    .makeOptionMandatory())
  .option("--confirm-foreign-generation <generation>", "Confirm the exact foreign Errand generation")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandLeaveOptions) => {
      await (await import("./handlers/errand.js")).handleErrandLeave(slug, opts, context);
    },
  ));

errand
  .command("materialize <slug>")
  .description("Materialize an exact remote-only Errand generation in an ARC-owned checkout")
  .option("--claim-id <claim-id>", "Require the selected Errand claim generation")
  .option("--expected-head <oid>", "Require the selected retained head")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandMaterializeOptions) => {
      await (await import("./handlers/errand.js")).handleErrandMaterialize(slug, opts, context);
    },
  ));

errand
  .command("merge <slug> <input>")
  .description("Merge one exact approved Errand target through the typed terminal operation")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, input: string, opts: ErrandMergeOptions) => {
      await (await import("./handlers/errand-merge.js")).handleErrandMerge(slug, input, opts, context);
    },
  ));

errand
  .command("close <slug>")
  .description("Complete an Errand by slug or UID and release its checkout occupancy. With the ref store and partial "
    + "protection (the default), close removes the originating inbox entry only if it matches the recorded version or content digest. "
    + "Full protection moves the entry into the Errand description when opened by ID.")
  .option("--confirm-foreign-generation <generation>", "Confirm the exact foreign Errand generation")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandCloseOptions) => {
      await (await import("./handlers/errand.js")).handleErrandClose(slug, opts, context);
    },
  ));

errand
  .command("abandon <slug>")
  .description("Abandon a safely preserved Errand selected by slug or UID and retain its inbox capture")
  .option("--confirm-foreign-generation <generation>", "Confirm the exact foreign Errand generation")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandAbandonOptions) => {
      await (await import("./handlers/errand.js")).handleErrandAbandon(slug, opts, context);
    },
  ));

errand
  .command("promote <slug>")
  .description("Promote an Errand to a receipt-backed design unit and settle its exact identity")
  .option("--name <name>", "The new design-unit name (meta filename + branch leaf); defaults to the slug")
  .option("--type <type>", "Design unit branch nature-type prefixing the name (default: feat)")
  .option("--floor <floor>", "Which floor the errand crossed: derivation | scale (required)")
  .option("--priority <priority>", "Design unit priority for the minted meta")
  .option("--class <class>", "Design unit Class for the minted meta")
  .option("--keep-fixes <ids>", "Keep the named approved fixes as work for the unit (JSON array)")
  .option("--withdraw-fixes <ids>", "Withdraw the named approved fixes (JSON array)")
  .option("--confirm-foreign-generation <generation>", "Confirm the exact foreign Errand generation")
  .option("--json", "Emit the producer-validated mutation result")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, slug: string, opts: ErrandPromoteOptions) => {
      await (await import("./handlers/errand.js")).handleErrandPromote(slug, opts, context);
    },
  ));

const baseCmd = program
  .command("base")
  .description("Local integration-base operations");

baseCmd
  .command("drift")
  .description("Analyze current branch drift from a freshly fetched integration base")
  .option("--json", "Emit the typed base-drift analysis as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: BaseDriftOptions) => {
      await (await import("./handlers/base.js")).handleBaseDrift(opts, context);
    },
  ));

baseCmd
  .command("merge")
  .description("Merge one checkpointed base revision append-only")
  .requiredOption("--expected-base <oid>", "Exact base revision approved by the checkpoint")
  .requiredOption("--expected-head <oid>", "Exact Candidate head approved by the checkpoint")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, opts: BaseMergeOptions) => {
      await (await import("./handlers/base.js")).handleBaseMerge(opts, context);
    },
  ));

baseCmd
  .command("sync")
  .description("Safely fast-forward the local base from any worktree")
  .option("--json", "Emit the typed synchronization outcome as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: BaseSyncOptions) => {
      await (await import("./handlers/base.js")).handleBaseSync(opts, context);
    },
  ));

const delivery = program
  .command("delivery")
  .description("Author, compose, and manage delivery plans");

const deliveryAuthoring = delivery.command("authoring").description("Resolve deterministic authoring locators");
deliveryAuthoring.command("locate").description("Resolve exact candidate refs and detached gate paths")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("authoring-locate", { ...opts, input }, context);
  }));
deliveryAuthoring.command("rematerialize").description("Prepare one exact private candidate ref and detached gate pair")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("authoring-rematerialize", { ...opts, input }, context);
  }));
deliveryAuthoring.command("rebind").description("Bind one clean detached authoring head to its candidate ref")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("authoring-rebind", { ...opts, input }, context);
  }));

delivery.command("closeout").description("Reap completed delivery residue and retire its exact records")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("closeout", { ...opts, input }, context);
  }));

delivery.command("entry").description("Inspect the operator-invoked delivery entry route")
  .command("inspect").description("Read authoritative delivery intent and binding facts")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext(
    { machineReadable: () => true },
    async (context, input: string, opts: Omit<DeliveryEntryInspectOptions, "input">) => {
      await (await import("./handlers/delivery-entry.js")).handleDeliveryEntryInspect({ ...opts, input }, context);
    },
  ));

delivery.command("checks").description("Observe exact delivery-member required checks")
  .command("observe").description("Qualify required checks for one exact member head without mutation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext(
    { machineReadable: () => true },
    async (_context, input: string, options: DeliveryMemberChecksOptions) => {
      await (await import("./handlers/delivery-member-checks.js")).handleDeliveryMemberChecksObserve({
        ...options,
        input,
      });
    },
  ));

const deliveryEligibility = delivery.command("eligibility").description("Validate one exact delivery candidate chain");
deliveryEligibility.command("prepare").description("Pin and validate the authored candidate chain")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("eligibility-prepare", { ...opts, input }, context);
  }));
deliveryEligibility.command("close").description("Close the post-gate eligibility observation window")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("eligibility-close", { ...opts, input }, context);
  }));
delivery.command("publish").description("Publish exact member refs and open or adopt every change request")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("publish", { ...opts, input }, context);
  }));
const deliveryNative = delivery.command("native").description("Compose optional host-native stack presentation");
deliveryNative.command("observe").description("Observe exact native registration without mutation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-observe", { ...opts, input }, context);
  }));
deliveryNative.command("link").description("Optionally register an already-materialized exact chain")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-link", { ...opts, input }, context);
  }));
deliveryNative.command("unlink").description("Remove native presentation before sequential delivery")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-unlink", { ...opts, input }, context);
  }));
deliveryNative.command("land-select").description("Select the native or unlinked landing arm from fresh facts")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-land-select", { ...opts, input }, context);
  }));
deliveryNative.command("land-prepare").description("Validate and reserve one exact native landing set")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-land-prepare", { ...opts, input }, context);
  }));
deliveryNative.command("land-submit").description("Submit one freshly authorized native landing effect")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-land-submit", { ...opts, input }, context);
  }));
deliveryNative.command("land-status").description("Poll and reconcile one persisted native landing identity")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-land-status", { ...opts, input }, context);
  }));
deliveryNative.command("land-release").description("Decline one settled native landing and release its reservation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("native-land-release", { ...opts, input }, context);
  }));
const deliveryRefresh = delivery.command("refresh")
  .description("Plan, execute, or adopt one provider-refreshed suffix");
deliveryRefresh.command("plan").description("Plan the exact operator-refreshed registered suffix")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("refresh-plan", { ...opts, input }, context);
  }));
deliveryRefresh.command("execute").description("Prepare and publish one provider-native suffix refresh")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("refresh-execute", { ...opts, input }, context);
  }));
deliveryRefresh.command("adopt").description("Observe, prove, and adopt one externally refreshed suffix")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("refresh-adopt", { ...opts, input }, context);
  }));
const deliveryReviewFix = delivery.command("review-fix")
  .description("Route and publish one approved delivery-member review fix");
deliveryReviewFix.command("continue").description("Resume the exact delivery review-fix continuation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("review-fix-continue", { ...opts, input }, context);
  }));
deliveryReviewFix.command("plan").description("Select linked publication or complete rematerialization")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("review-fix-plan", { ...opts, input }, context);
  }));
deliveryReviewFix.command("publish").description("Publish one selected member before provider-native suffix refresh")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("review-fix-publish", { ...opts, input }, context);
  }));
deliveryReviewFix.command("acknowledge").description("Consume one completed review-fix verification continuation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("review-fix-acknowledge", { ...opts, input }, context);
  }));
delivery.command("position").description("Derive the exact current delivery position")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("position", { ...opts, input }, context);
  }));
const deliveryLand = delivery.command("land").description("Prepare and apply one attended member landing");
deliveryLand.command("prepare").description("Prepare one exact landing presentation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("land-prepare", { ...opts, input }, context);
  }));
deliveryLand.command("apply").description("Apply one freshly authorized landing")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("land-apply", { ...opts, input }, context);
  }));
delivery.command("reconcile").description("Reconcile one persisted delivery operation")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("reconcile", { ...opts, input }, context);
  }));
delivery.command("rewrite").description("Rewrite one reviewed suffix member by exact lease")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("rewrite", { ...opts, input }, context);
  }));
delivery.command("rematerialize").description("Reclose and rewrite one complete reviewed suffix")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("rematerialize", { ...opts, input }, context);
  }));
delivery.command("teardown").description("Retire one proven-landed member ref while retaining its binding")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("teardown", { ...opts, input }, context);
  }));
delivery.command("top-remedy").description("Apply one explicitly selected terminal request remedy")
  .argument("<input>", "Strict JSON request path, or - for standard input")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string, opts: DeliveryExecutionOptions) => {
    await (await import("./handlers/delivery-execution.js")).handleDeliveryExecution("top-remedy", { ...opts, input }, context);
  }));

delivery
  .command("compose")
  .description("Validate the outstanding authoring map and publish its delivery plan")
  .option("--landed-prefix <json>", "Fresh plan-ordered landed deliverable ID JSON array")
  .option("--json", "Emit the typed composition result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: DeliveryComposeOptions) => {
      await (await import("./handlers/delivery.js")).handleDeliveryCompose(opts, context);
    },
  ));

const deliveryPlan = delivery
  .command("plan")
  .description("Create or abandon transient delivery-plan authoring state");

const deliveryPlanInventory = deliveryPlan
  .command("inventory")
  .description("Inspect delivery-plan design-inventory authoring contracts");

deliveryPlanInventory
  .command("schema")
  .description("Emit the registered strict design-inventory input schema")
  .option("--json", "Emit the schema through the typed delivery command envelope")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (_context, opts: DeliveryPlanInventorySchemaOptions) => {
      (await import("./handlers/delivery.js")).handleDeliveryPlanInventorySchema(opts);
    },
  ));

deliveryPlan
  .command("from-tasks")
  .description("Create a delivery authoring map from the active task list")
  .option("--design-inventory <json-path>", "Strict design inventory JSON path")
  .option("--task-list <path>", "Explicit repository-relative task-list path")
  .option("--json", "Emit the typed authoring result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: DeliveryPlanFromTasksOptions) => {
      await (await import("./handlers/delivery.js")).handleDeliveryPlanFromTasks(opts, context);
    },
  ));

deliveryPlan
  .command("from-branch")
  .description("Create a delivery authoring map from a branch contribution")
  .option("--design-inventory <json-path>", "Strict design inventory JSON path")
  .option("--base <commit-ish>", "Selected base line (defaults to the configured base)")
  .option("--head <commit-ish>", "Branch head (defaults to HEAD)")
  .option("--json", "Emit the typed authoring result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: DeliveryPlanFromBranchOptions) => {
      await (await import("./handlers/delivery.js")).handleDeliveryPlanFromBranch(opts, context);
    },
  ));

deliveryPlan
  .command("abandon")
  .description("Delete the outstanding authoring map idempotently")
  .option("--json", "Emit the typed abandonment result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: DeliveryPlanAbandonOptions) => {
      await (await import("./handlers/delivery.js")).handleDeliveryPlanAbandon(opts, context);
    },
  ));

const deliveryTransfer = delivery
  .command("transfer")
  .description("Transfer exact delivery plan and state records between clones");

deliveryTransfer
  .command("export")
  .description("Export the active design unit's exact delivery plan and state")
  .option("--output <path>", "Write the transfer bundle to a new file")
  .option("--json", "Emit the typed export result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: DeliveryTransferExportOptions) => {
      await (await import("./handlers/delivery-transfer.js")).handleDeliveryTransferExport(opts, context);
    },
  ));

deliveryTransfer
  .command("import")
  .description("Import an exact delivery plan and state for the active design unit")
  .option("--input <path>", "Read the transfer bundle from a file")
  .option("--json", "Emit the typed import result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: DeliveryTransferImportOptions) => {
      await (await import("./handlers/delivery-transfer.js")).handleDeliveryTransferImport(opts, context);
    },
  ));

// --- Lifecycle ---

program
  .command("update")
  .description("Update ARC framework files to the latest version")
  .option("-q, --quiet", "Suppress changelog output")
  .option(
    "--keep-local-without-baseline",
    "Keep customized files that have no merge baseline as they are, skipping their upstream changes",
  )
  .action(withInteractionContext(
    {},
    async (context, opts: { quiet?: boolean; keepLocalWithoutBaseline?: boolean }) => {
      await (await import("./handlers/installation.js")).handleUpdate(opts, context);
    },
  ));

program
  .command("health")
  .description("Show health of installed ARC framework files")
  .action(async () => {
    await (await import("./handlers/installation.js")).handleHealth();
  });

program
  .command("diff")
  .description("Show differences between installed and latest framework files")
  .action(async () => {
    await (await import("./handlers/installation.js")).handleDiff();
  });

// --- User ---

const userCmd = program
  .command("user")
  .description(
    "Manage personal ARC records",
  );

userCmd
  .command("add <identity>")
  .description("Prepare the identity's inbox and working memory")
  .action(withInteractionContext(
    {},
    async (context, identity: string) => {
      await (await import("./handlers/user.js")).handleUserAdd(identity, context);
    },
  ));

userCmd
  .command("reconcile-references")
  .description("Inspect or apply protection-aware managed user-reference repairs")
  .option("--apply", "Apply exact managed INBOX.USER repairs under the notes lock")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: UserReconcileReferencesOptions) => {
      await (await import("./handlers/user.js")).handleUserReconcileReferences(opts, context);
    },
  ));

// --- Schema ---

const schemaCmd = program.command("schema").description("Discover registered ARC contracts");

schemaCmd.command("list")
  .description("List registered contract identities and metadata")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: SchemaListOptions) => {
      (await import("./handlers/schema.js")).handleSchemaList(opts, context);
    },
  ));

schemaCmd.command("install")
  .description("Refresh editor documents for the current checkout")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: SchemaInstallOptions) => {
      await (await import("./handlers/schema.js")).handleSchemaInstall(opts, context);
    },
  ));

schemaCmd.command("get <id>")
  .description("Emit one self-contained registered contract as JSON")
  .action(withInteractionContext(
    { machineReadable: () => true },
    async (context, id: string) => {
      (await import("./handlers/schema.js")).handleSchemaGet(id, context);
    },
  ));

// --- Config ---

const configCmd = program
  .command("config")
  .description("Inspect ARC configuration state");

configCmd
  .command("status")
  .description("Show arc-config.yml settings (agent-consumable; hooks.* excluded)")
  .option("--session-init", "Emit the init-gating subset consumed by session-init")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true || opts.sessionInit === true },
    async (context, opts: ConfigStatusCliOptions) => {
      await (await import("./handlers/config.js")).handleConfigStatus(opts, context);
    },
  ));

configCmd
  .command("validate")
  .description("Validate arc-config.yml settings")
  .option("--file <path>", "Validate an explicitly selected configuration file")
  .action(withInteractionContext({}, async (context, opts: ConfigValidateCliOptions) => {
    void context;
    await (await import("./handlers/config.js")).handleConfigValidate(opts);
  }));

// --- Active ---

const activeCmd = program
  .command("active")
  .description("Inspect ARC active work state");

activeCmd
  .command("status")
  .description("Enumerate in-flight design units and their status-file fields")
  .option("--session-init", "Emit resolved path / null / candidate list for session-init")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true || opts.sessionInit === true },
    async (context, opts: ActiveStatusCliOptions) => {
      await (await import("./handlers/active.js")).handleActiveStatus(opts, context);
    },
  ));

activeCmd
  .command("roster")
  .description("Emit the cross-worktree in-flight design-unit roster (concurrency-advisory data input)")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: ActiveRosterCliOptions) => {
      await (await import("./handlers/active.js")).handleActiveRoster(opts, context);
    },
  ));

activeCmd
  .command("in-flight")
  .description("Emit the oracle-backed in-flight set — your work items across worktrees and machines")
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: ActiveInFlightCliOptions) => {
      await (await import("./handlers/active.js")).handleActiveInFlight(opts, context);
    },
  ));

// --- View ---

program
  .command("view")
  .description("View an artifact from the current ARC work context")
  .argument(
    "[kind]",
    "Artifact kind: tasks | spec | draft | meta | design | notes | cohort | session-notes | working-memory | inbox",
  )
  .option("--project", "With inbox: render the shared project inbox")
  .option("--current", "With tasks: render only the current task region")
  .option("--path", "Print the selected file's absolute path; refuse ref-only artifacts")
  .option("-e, --editor", "Open the selected real file in the configured editor; refuse ref-only artifacts")
  .option("--for <slug|uid>", "Select a design unit by current or former slug, or by UID to render only its stored record")
  .addHelpText("after", [
    "",
    "Bare selection: tasks -> spec -> draft -> meta.",
    "session-notes displays the design unit's meta, which holds session context.",
    "View renders the projected file in this checkout when present, including",
    "uncommitted edits. Otherwise it renders the record from the local store.",
    "--path and --editor require the file to be present in this checkout.",
    "With a UID, view always renders the stored record, and both refuse.",
    "Editor handoff:",
    "  --editor / -e opens the same real absolute file as --path.",
    "  Use non-empty ARC_EDITOR; otherwise Git selects GIT_EDITOR, core.editor,",
    "  VISUAL, EDITOR, then its compile-time default (usually vi).",
    "  Requires interactive stdin/stdout; --no-input, CI, and piped streams refuse.",
    "  Cannot combine --editor with --path or --current.",
    "  Inherits terminal streams and waits for the command, preserving wait flags.",
    "  Command success confirms handoff; buffer opening and saving depend on",
    "  the editor.",
    "  Example: ARC_EDITOR='code --wait' arc view -e",
    "",
  ].join("\n"))
  .action(withInteractionContext(
    {},
    async (context, kind: string | undefined, opts: ViewCliOptions) => {
      await (await import("./handlers/view.js")).handleView(kind, opts, context);
    },
  ));

// --- Status (composite) ---

program
  .command("agenda")
  .description("Compile session initialization steps")
  .argument("<ceremony>", "Ceremony to compile: session-init")
  .argument("[seed]", "Optional entry seed")
  .option("--plan [stub]", "Enter planning for a backlog stub")
  .option("--errand [concern]", "Enter an isolated errand")
  .option("--expected-version <version>", "Carry the version shown for a named inbox entry with --errand")
  .option("--project-inbox", "Select the project inbox with bare --errand")
  .option("--next", "Proceed to the next action when the session permits")
  .option("--isolate", "Give an errand its own checkout")
  .option("--start <slug>", "Assess a named design unit for launch")
  .option("--housekeep", "Enter inbox housekeeping")
  .option("--context", "Load context without discovering next work")
  .option("--answered <key=answer>", "Carry a recorded answer (repeatable)",
    (value: string, previous: string[]) => [...previous, value], [])
  .option("--done <id>", "Carry a completed action id (repeatable)",
    (value: string, previous: string[]) => [...previous, value], [])
  .option("--json", "Emit the compiled agenda as JSON")
  .action(withInteractionContext({ machineReadable: opts => opts.json === true },
    async (context, ceremony: string, seed: string | undefined, opts: AgendaCliOptions) => {
      await (await import("./commands/agenda/index.js")).handleAgenda(ceremony, seed, opts, context);
    }));

program
  .command("status")
  .description("Inspect ARC state and checkout projection, or select a work, project, or session view")
  .argument(
    "[slug]",
    "Design unit to inspect, by slug or UID; omit for composite status",
  )
  .addOption(
    new Option(
      "--session-init",
      "Read session initialization context. Add --json for JSON output",
    ).conflicts(["sessionHandoff", "conflicts"]),
  )
  .addOption(
    new Option(
      "--session-handoff",
      "Read session handoff context. Requires --json",
    ).conflicts(["sessionInit", "recover", "conflicts"]),
  )
  .addOption(
    new Option(
      "--recover",
      "Read session recovery context. Requires --json",
    ).conflicts(["sessionInit", "sessionHandoff", "user", "conflicts"]),
  )
  .addOption(
    new Option(
      "--user",
      "Render your in-flight and ready work from the store",
    ).conflicts(["sessionInit", "sessionHandoff", "recover", "project", "conflicts"]),
  )
  .addOption(
    new Option(
      "--project",
      "Render project work and readiness from the store",
    ).conflicts(["sessionInit", "sessionHandoff", "recover", "user", "conflicts"]),
  )
  .addOption(
    new Option("--conflicts [conflict]", "List open store conflicts or inspect a conflict token")
      .conflicts(["sessionInit", "sessionHandoff", "recover", "user", "project"]),
  )
  .option("--fetch", "Pull remote store state before rendering bare status, a slug, --user, --project, or --conflicts")
  .option("--local", "Skip the store pull requested by --fetch, regardless of flag order")
  .option("--no-fetch", "Cancel an earlier --fetch store pull")
  .addOption(
    new Option(
      "--write-compaction-seed",
      "With --session-init: write the machine-local compaction recovery seed",
    ).conflicts(["recover", "sessionHandoff", "user", "project", "conflicts"]),
  )
  .option("--json", "Emit the typed result as JSON")
  .action(withInteractionContext(
    {
      machineReadable: (opts) => opts.json === true
        || opts.sessionInit === true
        || opts.sessionHandoff === true
        || opts.recover === true,
    },
    async (context, slug: string | undefined, opts: StatusCliOptions) => {
      await (await import("./handlers/status.js")).handleStatus(slug, opts, context);
    },
  ));

// --- Locus ---

const locus = program
  .command("locus")
  .description("Inspect the local checkout and session locus roster")
  .option("--json", "Emit one typed session locus envelope as JSON")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, opts: LocusCliOptions) => {
    void context;
    await (await import("./handlers/locus.js")).handleLocus(opts);
  }));

locus
  .command("release [slug]")
  .description("Release the current checkout's design-unit occupancy")
  .action(withInteractionContext({}, async (_context, slug: string | undefined) => {
    await (await import("./handlers/locus-release.js")).handleLocusRelease(slug, locus.opts<LocusCliOptions>());
  }));

program
  .command("inbox <list>")
  .description("List entries in a personal, project, or work-item inbox")
  .option("--target <slug>", "Filter the personal inbox by design-unit target")
  .option("--area <name>", "Narrow the project inbox to one area")
  .option("--kind <kind>", "Narrow the project inbox to one kind: Fix, Improve, Find out or Decide")
  .option("--triage", "Read what a triage of the personal inbox plans from: its undecided entries, those set apart with why, and your queue")
  .option("--review", "Read what a review of the project inbox asks about: each entry due for a person's answer, in the order to take them, with four reports")
  .option("--json", "Emit the typed inbox listing")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, list: string, { triage, review, ...opts }: { target?: string; area?: string; kind?: string; triage?: boolean; review?: boolean; json?: boolean }) => {
    if (review === true) return (await import("./handlers/inbox-review.js")).handleInboxReview(list, { ...opts, triage }, context);
    if (triage === true) return (await import("./handlers/inbox-triage.js")).handleInboxTriage(list, opts, context);
    await (await import("./handlers/inbox.js")).handleInbox(list, opts, context);
  }));

const direction = program
  .command("direction")
  .description("Show the project's order, or with --personal your own, and where the work that each of its items names stands")
  .option("--personal", "Show your own order in place of the project's")
  .option("--json", "Emit the typed order")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, opts: { personal?: boolean; json?: boolean }) => {
    await (await import("./handlers/direction.js")).handleDirection(opts, context);
  }));

/** refuse --personal for the tidy, the one subcommand that does both orders and so has no choice to take. the command above takes
 * that option wherever it stands, so the tidy would run as if it had not been given. */
function refusePersonal(): void {
  if (direction.opts<{ personal?: boolean }>().personal === true) program.error("error: unknown option '--personal': tidy covers both orders", { code: "commander.unknownOption" });
}

direction
  .command("check <name>")
  .description("Say what the records show about a name on a Work line, and the edit that repairs it when they give exactly one answer")
  .option("--personal", "Give the entries of your own order in place of the project's")
  .option("--json", "Emit the typed answer")
  // the command above has both options of its own, which take this one's wherever they stand
  .action(withInteractionContext({ machineReadable: () => direction.opts<{ json?: boolean }>().json === true }, async (context, name: string) => {
    await (await import("./handlers/direction.js")).handleDirectionCheck(name, direction.opts<{ personal?: boolean; json?: boolean }>(), context);
  }));

direction
  .command("history [id]")
  .description("Show what changed in the project's order or your own, when and by whom, or in the one item that an ID names")
  .option("--personal", "Follow your own order in place of the project's")
  .option("--json", "Emit the typed history")
  // the command above has both options of its own, which take this one's wherever they stand
  .action(withInteractionContext({ machineReadable: () => direction.opts<{ json?: boolean }>().json === true }, async (context, id: string | undefined) => {
    await (await import("./handlers/direction-history.js")).handleDirectionHistory(id, direction.opts<{ personal?: boolean; json?: boolean }>(), context);
  }));

direction
  .command("confirm")
  .description("Record today as the day that a person stood behind the project's order or their own, at the document's version that they were shown")
  .option("--personal", "Confirm your own order in place of the project's")
  .requiredOption("--expected-version <version>", "The document's version as arc direction showed it")
  .option("--json", "Emit the typed result")
  // the command above has both options of its own, which take this one's wherever they stand
  .action(withInteractionContext({ machineReadable: () => direction.opts<{ json?: boolean }>().json === true }, async (context, { expectedVersion }: { expectedVersion: string }) => {
    await (await import("./handlers/direction.js")).handleDirectionConfirm({ ...direction.opts<{ personal?: boolean; json?: boolean }>(), expectedVersion }, context);
  }));

direction
  .command("tidy")
  .configureHelp({
    ...direction.configureHelp(),
    visibleGlobalOptions(this: Help, command) {
      return Help.prototype.visibleGlobalOptions.call(this, command).filter(option => option.long !== "--personal");
    },
  })
  .description("Remove each entry whose every named design unit has shipped from the project's order and your own, and say why each other entry that names work stays")
  .option("--json", "Emit the typed result")
  // the command above has a --json of its own, which takes this one's wherever it stands
  .action(withInteractionContext({ machineReadable: () => direction.opts<{ json?: boolean }>().json === true }, async (context) => {
    refusePersonal();
    await (await import("./handlers/direction.js")).handleDirectionTidy(direction.opts<{ json?: boolean }>(), context);
  }));

const routeCommand = program
  .command("route [entry-id]")
  .description("Move a versioned entry, or insert an entry from standard input")
  .option("--from <list>", "Source list for an existing entry")
  .option("--expected-version <version>", "Entry version observed in the source listing")
  .option("--to <destination>", "Destination inbox or work item, or project-direction or personal-direction for a new item, required without --file")
  .option("--home-version <version>", "Version of the copy at the destination that a late edit replaces")
  .option("--section <name>", "Destination section when its kind has more than one")
  .option("--template", "Print the destination section's entry template and its fields' grammar; writes nothing")
  .option("--file <file>", "Read a JSON request that moves several entries from a file or - for stdin")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, entryId: string | undefined, { file, to, ...opts }: Partial<RouteFileOptions>) => {
    if (file !== undefined) return (await import("./handlers/route.js")).handleRouteFile({ ...opts, file, to, entryId }, context);
    if (to === undefined) return program.error("error: required option '--to <destination>' not specified");
    return (await import("./handlers/route.js")).handleRoute(entryId, { ...opts, to }, context);
  }));
addEntryOptions(routeCommand);
addPlaceOptions(routeCommand);

const entryCmd = program.command("entry").description("Work with entries in inboxes and design-unit lists");
const entryEditCommand = entryCmd
  .command("edit [id]")
  .description("Change an entry where it is, or several from a request file, each only at the version you read")
  .option("--in <list>", "List that holds the entry: personal, project, project-direction, personal-direction, or a work item")
  .option("--expected-version <version>", "Entry version observed in the listing")
  .option("--clear <field>", "Drop a field a person sets: Kind, Area, Waits on, Shapes, Remind or WU_Target; or the retired Hold, which a new entry leaves out (repeatable). In project-direction or personal-direction: Work, Why here, By or Done when",
    (value: string, previous: string[]) => [...previous, value], [])
  .option("--text <file>", "Replace everything below the entry's fields with the text in a file or - for stdin")
  .option("--file <file>", "Read a JSON request that names several entries from a file or - for stdin")
  .option("--json", "Emit the typed result")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, id: string | undefined, opts: EntryEditOptions) => {
    await (await import("./handlers/entry.js")).handleEntryEdit(id, opts, context);
  }));
addEntryOptions(entryEditCommand);
addDirectionFieldOptions(entryEditCommand);
addPlaceOptions(entryEditCommand);
entryCmd
  .command("split <id>")
  .description("Put several entries in one entry's place, only at the version you read")
  .requiredOption("--in <list>", "List that holds the entry: personal, project, or a work item")
  .requiredOption("--expected-version <version>", "Entry version observed in the listing")
  .requiredOption("--file <file>", "Read the parts, as Markdown entries, from a file or - for stdin")
  .option("--json", "Emit the typed result")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, id: string, opts: EntrySplitOptions) => {
    await (await import("./handlers/entry.js")).handleEntrySplit(id, opts, context);
  }));
entryCmd
  .command("remove [id]")
  .description("Remove an entry with a kind and a reason, or several of one list from a request file, each only at the version you read")
  .option("--from <list>", "List that holds the entry: personal, project, project-direction, personal-direction, or a work item")
  .option("--expected-version <version>", "Entry version observed in the listing")
  .option("--as <kind>", "Why it goes: declined, folded, duplicate or done")
  .option("--reason <text>", "The reason, in one line of at most 300 characters")
  .option("--kept <list:id>", "The entry that stays in its place, for a duplicate or for one folded into another entry")
  .option("--kept-version <version>", "Version of the entry that stays, as you compared it")
  .option("--file <file>", "Read a JSON request that names several entries of one list from a file or - for stdin")
  .option("--json", "Emit the typed result")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, id: string | undefined, opts: EntryRemoveOptions) => {
    await (await import("./handlers/entry.js")).handleEntryRemove(id, opts, context);
  }));
entryCmd
  .command("removals [ids...]")
  .description("Find why entries were removed, by ID or since a date, in the project inbox, the project's direction, design-unit lists, and your own inbox and direction")
  .option("--since <date>", "Find every removal from this date on (YYYY-MM-DD), in place of IDs")
  .option("--json", "Emit the typed search result")
  .action(withInteractionContext({ machineReadable: (opts) => opts.json === true }, async (context, ids: string[], opts: { since?: string; json?: boolean }) => {
    await (await import("./handlers/entry.js")).handleEntryRemovals(ids, opts, context);
  }));

const handoff = program.command("handoff").description("Write session handoff state");
handoff
  .command("write <file>")
  .description("Write a versioned JSON handoff request from a file or - for stdin")
  .action(withInteractionContext({ machineReadable: () => true }, async (context, file: string) => {
    await (await import("./handlers/handoff-write.js")).handleHandoffWrite(file, context);
  }));

// --- Recover ---

const recoverCmd = program
  .command("recover")
  .description("Recovery support commands for harness compaction");

recoverCmd
  .command("audit")
  .description("Audit the latest compaction seed against fresh recovery state")
  .option("--seed-path <path>", "Use an exact adapter-supplied compaction seed path")
  .option("--json", "Emit the typed result as JSON")
  .option("--roster", "Include every registered checkout's row")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: RecoverAuditOptions) => {
      await (await import("./handlers/recover.js")).handleRecoverAudit(opts, context);
    },
  ));

// --- Editor ---

program
  .command("editor")
  .description("Configure checkout editor settings for projected files")
  .argument("<editor>", "Editor to configure (vscode or zed)")
  .option("--remove", "Remove ARC's editor settings")
  .action(withInteractionContext({}, async (_context, editor: "vscode" | "zed", opts: { remove?: boolean }) => {
    const binding = projectionCommandBinding();
    await (await import("./handlers/editor.js")).handleEditor({ editor, ...opts }, binding.store, binding.checkout);
  }));

// --- Selection ---

program
  .command("selection")
  .description("List editable projected Markdown files")
  .option("--changed", "List only files changed since the last arc save")
  .option("--json", "Emit the selected paths as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (_context, opts: { changed?: boolean; json?: boolean }) => {
      const binding = projectionCommandBinding();
      await (await import("./handlers/selection.js")).handleSelection(opts, binding.store, binding.checkout);
    },
  ));

// --- Edit ---

program
  .command("edit")
  .description("Open one archived file for editing until arc save")
  .argument("<path>", "Archived file to open for editing")
  .option("--json", "Emit the complete edit result as JSON")
  .action(withInteractionContext(
    { machineReadable: opts => opts.json === true },
    async (_context, path: string, opts: { json?: boolean }) => {
      const binding = projectionCommandBinding();
      await (await import("./handlers/edit.js")).handleEdit({ path, ...opts }, binding.store, binding.checkout);
    },
  ));

// --- Save ---

program
  .command("save")
  .description("Save pending edits in every projected root")
  .option("--resolve <conflict>", "Resolve an indexed conflict shown without markers")
  .option("--json", "Emit the complete save result as JSON")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (_context, opts: { resolve?: string; json?: boolean }) => {
      await (await import("./handlers/save.js")).handleSave(opts, projectionCommandBinding().store);
    },
  ));

// --- Sync (orchestrator) ---

program
  .command("sync")
  .description("Pull and publish ARC state, then synchronize the worktree branch according to its push policy")
  .option("--dry-run", "Inspect branch state and show the planned store and branch actions without applying them")
  .option("--json", "Emit the structured result as JSON")
  // Call explicitly with only the parsed options — Commander otherwise passes
  // the Command instance as a second arg, which would collide with the
  // injectable `output` parameter.
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: SyncOptions) => {
      await (await import("./handlers/sync.js")).handleSync(opts, undefined, context, projectionCommandBinding().store);
    },
  ));

// --- Release ---

const releaseCmd = program
  .command("release")
  .description(
    "Release wrappers — refuse on validation failure, audit-log every invocation",
  );

releaseCmd
  .command("commit")
  .description(
    "Wrapper around `git commit` — applies the release-mode validation cascade",
  )
  .allowUnknownOption(true)
  .argument("[args...]", "Arguments forwarded to `git commit`")
  .action(withInteractionContext(
    {},
    async (context, args: string[]) => {
      await (await import("./commands/release.js")).handleReleaseCommit({ args }, context);
    },
  ));

releaseCmd
  .command("push")
  .description(
    "Wrapper around `git push` — applies the release-mode push validation cascade",
  )
  .allowUnknownOption(true)
  .argument("[args...]", "Arguments forwarded to `git push`")
  .action(withInteractionContext(
    {},
    async (context, args: string[]) => {
      await (await import("./commands/release.js")).handleReleasePush({ args }, context);
    },
  ));

releaseCmd
  .command("opt-in")
  .description(
    "Record per-developer opt-in for release-mode wrappers (writes local git config `arc.releaseOptedIn = true`)",
  )
  .action(withInteractionContext({}, async (context) => {
    await (await import("./commands/release.js")).handleReleaseOptIn(context);
  }));

releaseCmd
  .command("opt-out")
  .description(
    "Record per-developer opt-out for release-mode wrappers (writes local git config `arc.releaseOptedIn = false`)",
  )
  .action(withInteractionContext({}, async (context) => {
    await (await import("./commands/release.js")).handleReleaseOptOut(context);
  }));

releaseCmd
  .command("status")
  .description("Show resolved release-mode opt-in and interlock state")
  .option("--json", "Emit a schemaVersion 2 JSON envelope")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: { json?: boolean }) => {
      await (await import("./commands/release.js")).handleReleaseStatus({ json: opts.json }, context);
    },
  ));

const setupCmd = releaseCmd
  .command("setup")
  .description("Set up release-wrapper harness integration");

setupCmd
  .command("install")
  .description("Set up release-wrapper harness integration")
  .option("--harness <name>", "Harness name for single-harness install flow")
  .addOption(
    new Option("--mode <mode>", "Harness mode")
      .choices(["default-prompt", "bypass"]),
  )
  .addOption(
    new Option("--idempotency-action <action>", "Existing-install action")
      .choices(["exit", "re-verify", "update-markers", "add-harness"]),
  )
  .option("-y, --yes", "Acknowledge the release-wrapper trust shift")
  .option("--workflow-verified", "Attest that the harness setup workflow was verified")
  .option("--json", "Emit a schemaVersion 1 JSON envelope")
  .action(withInteractionContext(
    { yes: "authority", machineReadable: (opts) => opts.json === true },
    async (context, opts: ReleaseSetupInstallOptions) => {
      await (await import("./commands/release.js")).handleReleaseSetupInstall(opts, context);
    },
  ));

setupCmd
  .command("print-patterns")
  .description("Print release-wrapper allowlist patterns for a harness")
  .option("--harness <name>", "Harness name: claude-code, codex, or agent-adaptive")
  .addOption(
    new Option("--format <format>", "Output format")
      .choices(["harness", "raw"])
      .default("harness"),
  )
  .action(withInteractionContext({}, async (context, opts: ReleaseSetupPrintPatternsOptions) => {
    void context;
    (await import("./commands/release.js")).handleReleaseSetupPrintPatterns(opts);
  }));

setupCmd
  .command("uninstall")
  .description("Remove release-wrapper harness integration")
  .option("--harness <name>", "Harness name for single-harness uninstall flow")
  .option("--cleanup-verified", "Attest that canonical harness entries were removed")
  .option("--json", "Emit a schemaVersion 1 JSON envelope")
  .action(withInteractionContext(
    { machineReadable: (opts) => opts.json === true },
    async (context, opts: ReleaseSetupUninstallOptions) => {
      await (await import("./commands/release.js")).handleReleaseSetupUninstall(opts, context);
    },
  ));

setupCmd
  .command("verify")
  .description("Report recorded release-wrapper setup posture")
  .option("--harness <name>", "Filter verification report to a harness")
  .action(withInteractionContext(
    {},
    async (context, opts: ReleaseSetupVerifyOptions) => {
      await (await import("./commands/release.js")).handleReleaseSetupVerify(opts, context);
    },
  ));

// --- Log ---

const logCmd = program
  .command("log")
  .description("Browse ARC commit history");

logCmd
  .command("standalone")
  .description("Show standalone commits outside design units")
  .option("--since <date>", "Show commits after date (e.g., 2026-03-01)")
  .option("--author <name>", "Filter by author")
  .option("--limit <n>", "Maximum number of commits (default: 50)", parseInt)
  .option("--all", "Show all matching commits (no limit)")
  .option(
    "--category <category>",
    "Filter by standalone category (maintenance|planning|documentation|refactor|code review)",
  )
  .action(withInteractionContext({}, async (context, opts: LogStandaloneOptions) => {
    await (await import("./handlers/log.js")).handleLogStandalone(opts, context);
  }));

// --- Merge ---

const mergeCmd = program
  .command("merge")
  .description("Merge-control operations");

const mergeLockCmd = mergeCmd
  .command("lock")
  .description("Resolve and transition the host merge lock");

const mergeLockResolveHelp = JSON.stringify({
  schemaVersion: 1,
  treeRoot: "/absolute/checkout",
});
const mergeLockTransitionHelp = JSON.stringify({
  schemaVersion: 1,
  treeRoot: "/absolute/checkout",
  target: { repository: "owner/repo", pullRequest: 123, headSha: "0".repeat(40) },
  vehicle: { kind: "errand", slug: "example" },
});

mergeLockCmd
  .command("resolve")
  .description("Resolve how a pull request should open as JSON")
  .usage("<file | ->")
  .argument("<input>", "Versioned JSON request file, or - for stdin")
  .addHelpText("after", `\nRequest JSON:\n  ${mergeLockResolveHelp}\n`)
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string) => {
    await (await import("./handlers/review.js")).handleMergeLockResolve(input, {}, context);
  }));

mergeLockCmd
  .command("hold")
  .description("Lock one exact-head pull request as JSON")
  .usage("<file | ->")
  .argument("<input>", "Versioned JSON request file, or - for stdin")
  .addHelpText("after", `\nErrand request JSON:\n  ${mergeLockTransitionHelp}\n`)
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string) => {
    await (await import("./handlers/review.js")).handleMergeLockHold(input, {}, context);
  }));

mergeLockCmd
  .command("release")
  .description("Unlock one exact-head pull request as JSON")
  .usage("<file | ->")
  .argument("<input>", "Versioned JSON request file, or - for stdin")
  .addHelpText("after", `\nErrand request JSON:\n  ${mergeLockTransitionHelp}\n`)
  .action(withInteractionContext({ machineReadable: () => true }, async (context, input: string) => {
    await (await import("./handlers/review.js")).handleMergeLockRelease(input, {}, context);
  }));

// --- Review ---

const reviewCmd = program
  .command("review")
  .description("Resolve and execute review workflows");

const changeRequestCmd = reviewCmd
  .command("change-request")
  .description("Exact-head change-request operations");

changeRequestCmd
  .command("resolve")
  .description("Resolve the host disposition for one exact head")
  .requiredOption("--head-ref <branch>", "Proposed branch name")
  .requiredOption("--head-sha <oid>", "Exact Git object ID for the proposed head")
  .option("--require-remote", "Require the remote branch to match the exact head")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, options: ReviewChangeRequestResolveOptions) => {
      await (await import("./handlers/review.js")).handleReviewChangeRequestResolve(options, context);
    },
  ));

changeRequestCmd
  .command("open")
  .description("Open, reopen or reuse the change request for one exact head")
  .usage("--head-ref <branch> --head-sha <oid> --title-file <path> --body-file <path> [--source <id>...] [file | -]")
  .argument("[input]", "An Errand's review request file, or - for stdin")
  .requiredOption("--head-ref <branch>", "Proposed branch name")
  .requiredOption("--head-sha <oid>", "Exact Git object ID for the proposed head")
  .requiredOption("--title-file <path>", "File holding the one-line pull request title")
  .requiredOption("--body-file <path>", "File holding the pull request body")
  .option("--source <source-id>", "Reserved review source the opened request's first hosted review carries; repeatable",
    (value: string, previous?: string[]) => [...(previous ?? []), value])
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, input: string | undefined, options: ReviewChangeRequestOpenOptions) => {
      await (await import("./handlers/review.js")).handleReviewChangeRequestOpen(input, options, context);
    },
  ));

reviewCmd
  .command("status")
  .description("Resolve exact-target review, check, and base status")
  .option("--target <target-ref>", "JSON targetRef emitted by review change-request resolve")
  .option("--work-unit <slug>", "Resolve the live stacked-delivery review continuation")
  .option("--ceiling-override <override>", "Exact JSON consequence approving one additional review pass")
  .option("--additional-pass <authorization>", "Exact JSON Owner authorization for review after convergence")
  .option("--coverage <coverage>", "Requested review coverage (complete or incremental; hosted sources require complete)")
  .option("--source <source-id>", "Explicit standard-review source for this status invocation")
  .option("--local-code-reader-unavailable", "State that the local code reader cannot run a later read")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, options: ReviewStatusOptions) => {
      await (await import("./handlers/review.js")).handleReviewStatus(options, context);
    },
  ));

reviewCmd
  .command("terminus")
  .description("Explicit review-terminus operations")
  .command("accept")
  .description("Accept one exact delivery-member Owner terminus as JSON")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .addHelpText(
    "after",
    '\nContinuation:\n  Submit the returned terminusAction with one added field:\n  '
      + '{"judgment":{"mode":"owner-accepted"}}\n',
  )
  .option("--schema", "Print the registered public request schema bundle")
  .addOption(new Option("--json").hideHelp())
  .hook("preAction", rejectUnsupportedReviewJson)
  .action(withInteractionContext(
    { machineReadable: true },
    async (context, input: string | undefined, opts: { schema?: boolean }) => {
      if (opts.schema === true) {
        (await import("./handlers/review.js")).handleReviewRequestSchema("review-terminus-accept-request", input);
        return;
      }
      await (await import("./handlers/review.js")).handleReviewTerminusAccept(input ?? "", context);
    },
  ));

reviewCmd
  .command("merge-method")
  .description("Configured merge-method operations")
  .command("resolve")
  .description("Validate the configured method against live repository policy as JSON")
  .option(
    "--stack-position <position>",
    "Merge-method stack position (non-delivery, intermediate, or top)",
    "non-delivery",
  )
  .addOption(new Option("--json").hideHelp())
  .on("option:json", rejectUnsupportedReviewOutputJson)
  .action(withInteractionContext({ machineReadable: () => true }, async (context, options: ReviewMergeMethodResolveOptions) => {
    await (await import("./handlers/review.js")).handleReviewMergeMethodResolve(options, {}, context);
  }));

reviewCmd
  .command("checks")
  .description("Required status-check operations")
  .command("await")
  .description("Await required checks on one exact pull-request head")
  .requiredOption("--repository <owner/repo>", "Exact repository coordinates")
  .requiredOption("--pull-request <number>", "Pull-request number")
  .requiredOption("--head-sha <oid>", "Exact 40-hex pull-request head")
  .option("--timeout-ms <milliseconds>",
    "Bounded wait duration; a longer one waits 1800000 (default: review.checks_await_timeout_seconds)")
  .option(
    "--poll-interval-ms <milliseconds>",
    "Initial polling interval; a longer one polls every 60000 (default: review.checks_await_initial_poll_interval_seconds)",
  )
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, options: ReviewChecksAwaitOptions) => {
    await (await import("./handlers/review.js")).handleReviewChecksAwait(options, {}, context);
  }));

reviewCmd.command("stop")
  .description("Offer or record an Owner-accepted review stop")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, reviewRequestAction("review-stop-request",
    async (input, context) => (await import("./handlers/review-stop.js")).handleReviewStop(input, {}, context))));

reviewCmd.command("launch")
  .description("Record the bound inputs of one review launch")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, reviewRequestAction("review-launch-request",
    async (input, context) => (await import("./handlers/review-launch.js")).handleReviewLaunch(input, {}, context))));

reviewCmd.command("adversarial").description("Record approved adversarial passes").command("record")
  .description("Record one approved adversarial pass")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, reviewRequestAction("review-adversarial-record-request",
    async (input, context) => (await import("./handlers/review-adversarial.js")).handleReviewAdversarialRecord(input, {}, context))));

reviewCmd.command("lane").description("Read review lineage history").command("read")
  .description("Read lineage rejections and standard-lane facts")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, reviewRequestAction("review-lane-read-request",
    async (input, context) => (await import("./handlers/review.js")).handleReviewLaneRead(input, {}, context))));

reviewCmd
  .command("readiness")
  .description("Validate exact-head lifecycle readiness")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, reviewRequestAction("review-readiness-request",
    async (input, context) => (await import("./handlers/review.js")).handleReviewReadiness(input, {}, context))));

reviewCmd
  .command("resolve")
  .description("Resolve the next configured review-policy action")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin; required unless --schema is selected")
  .option("--schema", "Print the request and result schemas; use without request input")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-resolve-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewResolve(input ?? "", {}, context);
  }));

const hostedCmd = reviewCmd
  .command("hosted")
  .description("Hosted pull-request review operations");

hostedCmd
  .command("request")
  .description("Request one hosted pull-request review")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .addHelpText(
    "after",
    "\nContinuation:\n  Submit the emitted action unchanged to `arc review hosted await -`.\n",
  )
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-hosted-request-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewHostedRequest(input ?? "", {}, context);
  }));

hostedCmd
  .command("await")
  .description("Await one requested hosted pull-request review")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .addHelpText(
    "after",
    "\nPending continuation:\n  Submit the emitted action unchanged to this command.\n",
  )
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-hosted-await-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewHostedAwait(input ?? "", {}, context);
  }));

hostedCmd
  .command("settle")
  .description("Reply to and resolve one hosted review finding")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-hosted-settle-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewHostedSettle(input ?? "", {}, context);
  }));

hostedCmd
  .command("dismiss")
  .description("Dismiss one review service's settled change-request review")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .addHelpText(
    "after",
    "\nInput:\n  The open pull request's exact head and one blocking review as `arc review status` reports it.\n",
  )
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (_context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-hosted-dismiss-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewHostedDismiss(input ?? "");
  }));

reviewCmd
  .command("changeset")
  .description("Exact-target changeset-size review operations")
  .command("resolve")
  .description("Resolve one immutable target's changeset-size recommendation as JSON")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .addOption(new Option("--json").hideHelp())
  .hook("preAction", rejectUnsupportedReviewJson)
  .action(withInteractionContext({ machineReadable: () => true }, reviewRequestAction("review-chunking-resolve-request",
    async (input, context) => (await import("./handlers/review.js")).handleReviewChunkingResolve(input, {}, context))));

const localReviewCmd = reviewCmd
  .command("local")
  .description("Local immutable-source review operations");

localReviewCmd
  .command("prepare")
  .description("Derive and prepare one immutable local review")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-local-prepare-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewLocalPrepare(input ?? "", {}, context);
  }));

localReviewCmd
  .command("attest")
  .description("Attest one normalized local review result")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-local-attest-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewLocalAttest(input ?? "", {}, context);
  }));

localReviewCmd
  .command("cancel")
  .description("Cancel a pending local review dispatch without settling its review obligation")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-local-cancel-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewLocalCancel(input ?? "", {}, context);
  }));

localReviewCmd
  .command("resume")
  .description("Resume one durable local review")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-local-resume-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewLocalResume(input ?? "", {}, context);
  }));

reviewCmd
  .command("respond")
  .description("Prepare, persist, or withdraw one source-bound review disposition or continuation")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-respond-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewRespond(input ?? "", {}, context);
  }));

reviewCmd.command("report").description("Render a findings report from supplied judgments as JSON")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .addOption(new Option("--json").hideHelp())
  .hook("preAction", rejectUnsupportedReviewJson)
  .action(withInteractionContext({ machineReadable: () => true }, reviewRequestAction("review-report-request",
    async input => (await import("./handlers/review-report.js")).handleReviewReport(input))));

reviewCmd
  .command("reduce")
  .description("Reduce one durable review operation")
  .usage("[file | -] [--schema]")
  .argument("[input]", "Versioned JSON request file, or - for stdin")
  .option("--schema", "Print the registered public request schema bundle")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext({ machineReadable: () => true, readsFirst: true }, async (context, input: string | undefined, opts: { schema?: boolean }) => {
    if (opts.schema === true) {
      (await import("./handlers/review.js")).handleReviewRequestSchema("review-reduce-request", input);
      return;
    }
    await (await import("./handlers/review.js")).handleReviewReduce(input ?? "", {}, context);
  }));

reviewCmd
  .command("pre-publication <name>")
  .description("Resolve one design unit's typed pre-publication review procedure")
  .option("--self-review <state>", "Report completed author self-review: settled")
  .option("--change-set <file | ->", "Change-set routing facts as JSON; omitted routes as unestablished")
  .option(
    "--lanes <file | ->",
    "Standard-lane scope, source invocation, pass grants, and Owner-accepted stop as JSON",
  )
  .option("--resume <token>", "Replay the exact prior pre-publication judgment inputs")
  .option("--criteria-result <file | ->", "A clean criteria read's returned result as JSON, recorded on publication's approval")
  .option("--json", RESULT_JSON_HELP)
  .action(withInteractionContext(
    { machineReadable: () => true, readsFirst: true },
    async (context, name: string, options: ReviewPrePublicationOptions) => {
      await (await import("./handlers/review.js")).handleReviewPrePublication(name, options, {}, context);
    },
  ));

program.hook("preAction", refuseLocalReviewRootCommand);

// --- Dev-mode stale-build guard (self-hosting only) ---

let devBuildRefreshEligible = false;

program.hook("preAction", async (_thisCommand, actionCommand) => {
  const admission = await runDevBuildGuard(
    {
      commandPath: formatCommandPath(actionCommand),
      writeCompactionSeed: actionCommand.opts<Record<string, unknown>>().writeCompactionSeed === true,
    },
    createDevBuildGuardDeps(fileURLToPath(import.meta.url)),
  );
  // The stale bundle stays loaded in this process, so the command runs again on the rebuilt one instead.
  if (admission.kind === "rerun") return await rerunDevCommand();
  devBuildRefreshEligible = admission.refreshEligible;
});

program.hook("postAction", async () => {
  if (!devBuildRefreshEligible) return;
  const result = await refreshDevBuildAfterAction(fileURLToPath(import.meta.url));
  if (result.kind === "not-required") return;
  if (result.kind === "refreshed") {
    process.stderr.write("info: refreshed the arc dev build after bundled source changed.\n");
    return;
  }
  process.stderr.write(
    `error: arc could not refresh the dev build (${result.message}); run \`${result.command}\` before continuing.\n`,
  );
  process.exitCode = 1;
});

registerProjectionHooks(program, {
  hidePersonalDirection: action => action.parent === program && action.name() === "status"
    && action.opts<{ project?: boolean }>().project === true,
  mint: async input => (await import("./handlers/projection-stub.js")).mintProjectionStub(input),
  bindNativeStore: async (action, checkout) => {
    const path = formatCommandPath(action).slice(program.name().length + 1);
    if (!path.startsWith("review ") && path !== "publish" && !path.startsWith("integrate ") && path !== "errand merge") {
      return undefined;
    }
    return bindReviewCommandCheckout(action, checkout,
      path.startsWith("review ") || path.startsWith("integrate ") || action.opts<{ json?: boolean }>().json === true);
  },
});

// --- Entry ---

applyArcHelp(program);
enterRealWorkingFolder();
program.parseAsync().catch(async (err: unknown) => {
  if (err instanceof CommanderError) {
    process.exitCode = err.exitCode;
    return;
  }
  console.error(await import("./lib/store/native-refusal.js")
    .then(({ formatUnreportedFailure }) => formatUnreportedFailure(err), () => formatUnexpectedError(err)));
  writeDebugErrorStack(err);
  process.exitCode = 1;
});
