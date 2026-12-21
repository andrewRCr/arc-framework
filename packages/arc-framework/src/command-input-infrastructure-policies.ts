/** Policies for interaction sites implemented by shared command infrastructure. */

import {
  declareInteractionSite,
  type CommandInputDeclaration,
} from "./lib/command-input/declaration.js";
import { DEV_BUILD_REFRESH_COMMAND_PATHS } from "./lib/dev-check.js";

const terminalSubprocessPolicy = {
  acquisition: "subprocess" as const,
  schemaOwnership: "none" as const,
  cancellation: "not-applicable" as const,
  automation: { noInput: "disable-terminal-input" as const, flags: [], acceptedSyntax: [] },
  mutationBoundary: "sync subprocess boundary",
  subprocess: "terminal-prompts" as const,
};

const rawGitSubprocessPolicy = {
  acquisition: "subprocess" as const,
  schemaOwnership: "none" as const,
  cancellation: "not-applicable" as const,
  automation: { noInput: "same" as const, flags: [], acceptedSyntax: [] },
  mutationBoundary: "byte-preserving repository read",
  subprocess: "close-stdin" as const,
};

const batchReadInteractionSite = declareInteractionSite(
  { file: "lib/git/batch-reader.ts", kind: "subprocess", callee: "spawn", occurrence: 1 },
  { ...rawGitSubprocessPolicy, subprocess: "explicit-stdin", mutationBoundary: "operation-scoped local object acquisition" },
);

const refUpdateInteractionSite = declareInteractionSite(
  { file: "lib/git/ref-update-session.ts", kind: "subprocess", callee: "execa", occurrence: 1 },
  { ...rawGitSubprocessPolicy, subprocess: "explicit-stdin", mutationBoundary: "operation-scoped ref transactions" },
);

const hostedGhSubprocessPolicy = {
  acquisition: "subprocess" as const,
  schemaOwnership: "none" as const,
  cancellation: "not-applicable" as const,
  automation: { noInput: "same" as const, flags: [], acceptedSyntax: [] },
  mutationBoundary: "delivery GitHub subprocess boundary",
  subprocess: "close-stdin" as const,
};

const devBuildRefreshSubprocessPolicy = {
  acquisition: "subprocess" as const,
  schemaOwnership: "none" as const,
  cancellation: "not-applicable" as const,
  automation: { noInput: "same" as const, flags: [], acceptedSyntax: [] },
  mutationBoundary: "post-action development build refresh",
  subprocess: "close-stdin" as const,
};

/**
 * The stale-build guard's launches run before every command, and the inventory has no program-wide declaration, so they
 * are claimed beside the development build's post-action refresh as a representative, not a record of their reach.
 */
const devBuildGuardSites = [
  declareInteractionSite(
    { file: "lib/dev-check.ts", kind: "subprocess", callee: "spawn", occurrence: 1 },
    { ...devBuildRefreshSubprocessPolicy, mutationBoundary: "pre-action development build preparation" },
  ),
  declareInteractionSite(
    { file: "lib/dev-check.ts", kind: "subprocess", callee: "spawn", occurrence: 2 },
    { ...devBuildRefreshSubprocessPolicy, mutationBoundary: "re-run of the command on the rebuilt development build",
      subprocess: "terminal-prompts" },
  ),
];

const nativeDeliveryCommandPaths: ReadonlySet<string> = new Set([
  "delivery native link",
  "delivery native land-prepare",
  "delivery native land-release",
  "delivery native land-select",
  "delivery native land-status",
  "delivery native land-submit",
  "delivery native observe",
  "delivery native unlink",
]);

const hostedGitHubCommandPaths: ReadonlySet<string> = new Set([
  ...nativeDeliveryCommandPaths,
  "delivery refresh execute",
  "delivery top-remedy",
  "integrate checkpoint",
  "integrate merge",
  "review pre-publication",
  "review status",
  "review terminus accept",
]);

const rawGitCommandPaths = [
  "abandon",
  "activate",
  "archive",
  "attest",
  "base merge",
  "candidate applicability resolve",
  "deactivate",
  "decompose",
  "delivery compose",
  "delivery eligibility close",
  "delivery eligibility prepare",
  "delivery entry inspect",
  "delivery land apply",
  "delivery land prepare",
  "delivery native link",
  "delivery native land-prepare",
  "delivery native land-release",
  "delivery native land-select",
  "delivery native land-status",
  "delivery native land-submit",
  "delivery native observe",
  "delivery native unlink",
  "delivery plan abandon",
  "delivery plan from-branch",
  "delivery plan from-tasks",
  "delivery position",
  "delivery publish",
  "delivery reconcile",
  "delivery refresh execute",
  "delivery rematerialize",
  "delivery rewrite",
  "delivery teardown",
  "delivery top-remedy",
  "demote",
  "finalize",
  "handover",
  "integrate checkpoint",
  "integrate merge",
  "publish",
  "materialize",
  "pause",
  "promote",
  "rename",
  "reopen",
  "release commit",
  "repoint-design",
  "resume",
  "review changeset resolve",
  "review change-request resolve",
  "review pre-publication",
  "review status",
  "review terminus accept",
  "set-class",
  "set-priority",
  "set-stage",
  "start",
  "status",
  "stub",
  "task close",
  "task defer",
  "task uncapture",
  "teardown",
  "user reconcile-references",
  "design-unit reconcile",
] as const;

/**
 * Shared-source policies that cannot live in a single command adapter because
 * the process executors are reused across several command boundaries.
 */
export const infrastructureCommandInputPolicyDeclarations = [{
  commandPath: "sync",
  aliases: [],
  sites: [
    declareInteractionSite(
      { file: "lib/git/process-cancellation.ts", kind: "subprocess", callee: "execFile", occurrence: 1 },
      { acquisition: "subprocess", schemaOwnership: "none", cancellation: "not-applicable",
        automation: { noInput: "same", flags: [], acceptedSyntax: [] },
        mutationBoundary: "Git process-tree cancellation", subprocess: "close-stdin" },
    ),
    ...([1, 3] as const).map((occurrence) => declareInteractionSite(
      { file: "lib/git/process-executor.ts", kind: "subprocess", callee: "execa", occurrence },
      terminalSubprocessPolicy,
    )),
    declareInteractionSite(
      { file: "lib/git/push-worktree.ts", kind: "subprocess", callee: "execa", occurrence: 1 },
      terminalSubprocessPolicy,
    ),
  ],
}, ...["store conflict", "store migrate", "store remote", "store repair-review-roots"].map((commandPath) => ({
  commandPath, aliases: [], sites: [
    batchReadInteractionSite,
    refUpdateInteractionSite,
    ...([1, 3] as const).map((occurrence) => declareInteractionSite(
      { file: "lib/git/process-executor.ts", kind: "subprocess", callee: "execa", occurrence },
      { ...terminalSubprocessPolicy, mutationBoundary: "explicit ref-store transport" },
    )),
    declareInteractionSite(
      { file: "lib/git/process-executor.ts", kind: "subprocess", callee: "execa", occurrence: 2 },
      rawGitSubprocessPolicy,
    ),
  ],
})), ...rawGitCommandPaths.map((commandPath) => ({
  commandPath,
  aliases: [],
  sites: [
    batchReadInteractionSite,
    refUpdateInteractionSite,
    declareInteractionSite(
      { file: "lib/git/process-executor.ts", kind: "subprocess", callee: "execa", occurrence: 2 },
      rawGitSubprocessPolicy,
    ),
    ...(hostedGitHubCommandPaths.has(commandPath) ? [declareInteractionSite(
      { file: "scripts/review-gate/hosted/gh-process.ts", kind: "subprocess", callee: "execa", occurrence: 1 },
      hostedGhSubprocessPolicy,
    )] : []),
  ],
})), ...DEV_BUILD_REFRESH_COMMAND_PATHS.map((commandPath) => ({
  commandPath,
  aliases: [],
  sites: [
    declareInteractionSite(
      { file: "lib/dev-check.ts", kind: "subprocess", callee: "execFile", occurrence: 1 },
      devBuildRefreshSubprocessPolicy,
    ),
    ...devBuildGuardSites,
  ],
}))] satisfies readonly CommandInputDeclaration[];
