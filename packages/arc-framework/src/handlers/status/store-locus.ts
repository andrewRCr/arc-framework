/** Invocation-bound checkout and pull evidence for store lifecycle status. */
import { ownerHolderRequest, type LocusPorts } from "../../lib/work-unit/locus-ports.js";
import type { StoreRecord } from "../../lib/store/read.js";
import type { Store } from "../../lib/store/contract.js";
import type { GitExec } from "../../lib/git/exec.js";
import { createLocusPorts } from "../../lib/locus/lifecycle-ports.js";
import { createStoreSyncPort, pullResultNotices, type PullResult, type StoreSyncPort } from "../../lib/store/operational-sync.js";
import { describeStorePull } from "../../lib/session-init/store-user-pull.js";
import { renderExplained, renderPullNotice } from "../../lib/store/pull-consumption.js";
import type { ProjectReadinessWarning } from "../../lib/status/project-view.js";
import type { readStatusCheckoutRoster } from "./checkout-roster.js";
/** Local and synchronization evidence can be supplied by one already-bound invocation. */
export interface StoreLifecycleStatusPorts {
  findHoldingCheckout?: LocusPorts["findHoldingCheckout"];
  readRoster?: (identity: string) => ReturnType<typeof readStatusCheckoutRoster>;
}
/** Refresh Store state before acquiring the lifecycle and checkout facts to render. */
export async function pullStoreStatus(ports: { sync?: StoreSyncPort } = {}): Promise<ProjectReadinessWarning[]> {
  return renderStorePullWarnings(await (ports.sync ?? createStoreSyncPort()).pull());
}

/** render the pull's summary and any notices it does not already carry */
export function renderStorePullWarnings(pull: PullResult): ProjectReadinessWarning[] {
  const notices: ProjectReadinessWarning[] = [
    ...pullResultNotices(pull).map(notice => ({ code: "pull-notice" as const, rendered: renderPullNotice(notice) })),
    ...(pull.advisories ?? []).map(advisory => ({ code: "pull-notice" as const,
      rendered: renderExplained([advisory.condition], advisory.remedy) })),
  ];
  if (pull.status === "pulled" || pull.status === "noop" || pull.status === "no-remote") return notices;

  const { summary } = describeStorePull(pull);
  const parts = [summary];
  if ("remedy" in pull && pull.remedy && !summary.includes(pull.remedy.text)) parts.push(pull.remedy.text);
  const rendered = parts.join(" ");
  return [{ code: "pull-incomplete", rendered }, ...notices.filter(notice => !rendered.includes(notice.rendered))];
}

/** Keep a failed holder observation visible in the path field rather than fabricating absence. */
export async function readStoreStatusLocus(input: { cwd: string; exec: GitExec; store: Store; slug: string; record: StoreRecord | undefined },
  ports: StoreLifecycleStatusPorts = {}): Promise<{ worktreePath?: string; warnings: string[] }> {
  const locus = createLocusPorts(input);
  const find = ports.findHoldingCheckout ?? locus.findHoldingCheckout;
  let worktreePath: string | null;
  const warnings: string[] = [];
  try {
    const holder = input.record === undefined ? { kind: "none" as const } : await find(ownerHolderRequest(input.record));
    worktreePath = holder.kind === "none" ? null : holder.path;
    if (holder.kind === "unbound") warnings.push(holder.reason);
  }
  catch (error) {
    worktreePath = error instanceof Error ? error.message : String(error);
    warnings.push(worktreePath);
  }
  return { ...(worktreePath === null ? {} : { worktreePath }), warnings };
}
