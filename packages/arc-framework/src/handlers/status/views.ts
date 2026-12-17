/** User and project status views. */

import { resolveAllSettings, type ResolvedSettingsResult } from "../../lib/config/resolved-settings.js";
import { projectTransientInFlightRead, readTransientInFlightIndexes } from "../../lib/errand/record.js";
import { assembleStatusUserView } from "../../lib/status/assemble-user-view.js";
import { readStoreProjectViewInput } from "../../lib/status/store-project-input.js";
import type { Store } from "../../lib/store/contract.js";
import { usesOffBranchState } from "../../lib/store/lifecycle-write.js";
import {
  composeProjectReadinessViewResult,
  resolveProjectReadinessRenderStamp,
  resolveProjectReadinessViewInput,
  type ProjectReadinessWarning,
} from "../../lib/status/project-view.js";
import { buildLifecycleIndex } from "../../lib/work-unit/lifecycle-index.js";
import { listParkedSlugs } from "../../lib/work-unit/lifecycle-resolver.js";
import type { StatusCliOptions } from "./input.js";
import type { SessionStatusContext } from "./session-context.js";
import { positive } from "./store-session.js";
import { finishStatusRead } from "./read-session.js";
import { renderStatusViewRefusal } from "./refusal.js";
import { pullStoreStatus } from "./store-locus.js";
import { handleStoreUserStatus, type StoreUserStatusPorts } from "./store-user.js";
function writeProjectReadinessWarnings(warnings: readonly ProjectReadinessWarning[]): void {
  for (const warning of warnings) process.stderr.write(`warning: ${warning.rendered}\n`);
}

/**
 * Execute the user status mode.
 * @param context - Request-scoped I/O, identity, and personal-surface readers.
 * @param opts - Validated status options.
 * @returns Completion after writing the selected status output.
 */
export async function handleUserStatus(context: SessionStatusContext, opts: StatusCliOptions, ports: StoreUserStatusPorts = {}): Promise<void> {
  const { cwd, exec, io, identity, lifecycleFs } = context;
  const json = Boolean(opts.json);
  const resolved = await resolveAllSettings({ cwd, exec });
  if (context.store !== undefined && usesOffBranchState(context.store)) {
    await handleStoreUserStatus({ ...context, store: context.store }, opts, resolved, ports);
    return;
  }
  const teamMode = resolved.settings["team.mode"] === "true";
  const localOnly = Boolean(opts.local) || opts.fetch === false;
  const parkedSlugs = listParkedSlugs(await buildLifecycleIndex({ cwd, fs: lifecycleFs }));
  const view = await assembleStatusUserView({
    cwd,
    exec,
    identity,
    teamMode,
    localOnly,
    baseBranch: resolved.settings["branch.base"],
    parkedSlugs,
    readFile: io.readFile,
    writeFile: io.writeFile,
    mkdir: (path, options) => io.mkdir(path, options).then(() => undefined),
  });
  if (json) {
    process.stdout.write(`${JSON.stringify(view)}\n`);
    return;
  }
  process.stdout.write(`${view.output}\n`);
  return;
}

/**
 * Execute the project status mode.
 * @param context - Request-scoped I/O, identity, and personal-surface readers.
 * @param opts - Validated status options.
 * @returns Completion after writing the selected status output.
 */
export async function handleProjectStatus(context: SessionStatusContext, opts: StatusCliOptions): Promise<void> {
  const { cwd, exec, identity, lifecycleFs } = context;
  const json = Boolean(opts.json);
  const resolved = await resolveAllSettings({ cwd, exec });
  if (context.store !== undefined && usesOffBranchState(context.store)) {
    await handleStoreProjectStatus({ ...context, store: context.store }, opts, resolved);
    return;
  }
  const localOnly = Boolean(opts.local) || opts.fetch === false;
  const [parkedSlugs, transientRead] = await Promise.all([
    buildLifecycleIndex({ cwd, fs: lifecycleFs }).then(listParkedSlugs),
    readTransientInFlightIndexes({ exec, identity }),
  ]);
  const transient = projectTransientInFlightRead(transientRead);
  const input = await resolveProjectReadinessViewInput({
    cwd,
    includePurpose: true,
    fs: lifecycleFs,
    oracle: {
      exec,
      acquisitionPolicy: localOnly ? "local" : "passive-live",
      baseBranch: resolved.settings["branch.base"],
      parkedSlugs,
      errandSlugByBranch: transient.indexes.slugByBranch,
      errandRecordsComplete: transient.complete,
    },
  });
  const result = composeProjectReadinessViewResult({
    ...input,
    renderedRef: await resolveProjectReadinessRenderStamp({
      exec,
      cwd,
      scope: localOnly ? "tree + local refs" : "tree + live refs",
      liveView: "arc status --project",
    }),
  });
  if (json) {
    process.stdout.write(`${JSON.stringify(result)}\n`);
    return;
  }
  writeProjectReadinessWarnings(result.warnings);
  process.stdout.write(`${result.markdown}\n`);
  return;
}

async function handleStoreProjectStatus(context: SessionStatusContext & { store: Store }, opts: StatusCliOptions, resolved: ResolvedSettingsResult): Promise<void> {
  const { cwd, store } = context;
  const pullWarnings = opts.fetch === true && !opts.local ? await pullStoreStatus({ sync: context.storeSync }) : [];
  const refusalWarnings = pullWarnings.map(warning => warning.rendered);
  const completed = await finishStatusRead(context, opts, async () => {
    const input = await readStoreProjectViewInput({ cwd, store,
      reviewAfterDays: positive(resolved.settings["pause.review_after_days"], 14) });
    if (input.status === "refused") return input;
    return { status: "ok" as const, result: composeProjectReadinessViewResult({ ...input.result,
      sourceWarnings: [...pullWarnings, ...input.result.sourceWarnings] }) };
  }, refusalWarnings);
  if (completed === null) return;
  const { result: view } = completed;
  if (view.status === "refused") { renderStatusViewRefusal(view.refusal, opts, refusalWarnings); return; }
  const { result } = view;
  if (opts.json) process.stdout.write(`${JSON.stringify(result)}\n`);
  else {
    writeProjectReadinessWarnings(result.warnings);
    process.stdout.write(`${result.markdown}\n`);
  }
}
