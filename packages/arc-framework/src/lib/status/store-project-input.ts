/** compose the store-backed project view from one completeness-preserving lifecycle observation */
import type { Store } from "../store/contract.js";
import type { StandingLifecycleSelection } from "../store/lifecycle-standing.js";
import { readLifecycleView } from "../store/lifecycle-view.js";
import { classifyProjectReadinessRecords, PROJECT_READINESS_TITLE, type ComposeProjectReadinessViewOptions, type ProjectReadinessFact } from "./project-view.js";
import type { StatusViewResult } from "./store-view-result.js";
import { renderLifecycleClashWarnings } from "./store-project-standing.js";
import { readStoreProjectRecords, toReadinessRecord } from "./store-project-records.js";
import { resolveStoreProjectDependencies } from "./store-project-dependencies.js";
import { readStoreProjectPauseMarks } from "./store-project-pauses.js";
import { listingDiagnosticWarnings } from "./store-project-diagnostics.js";

/** the composer fields supplied by store acquisition, without repository-file freshness, and the selection they were read for */
export type StoreProjectViewInput = Required<Pick<ComposeProjectReadinessViewOptions,
  "title" | "records" | "dependencyResolutions" | "pausedMarks" | "sourceWarnings">> & { standing: StandingLifecycleSelection };

/** operational store, configured pause-review age, and optional clock observation */
export interface ReadStoreProjectViewOptions {
  cwd: string;
  store: Store;
  reviewAfterDays: number;
  now?: Date;
}

/** acquire the complete project input or retain the lifecycle inventory's refusal */
export async function readStoreProjectViewInput(options: ReadStoreProjectViewOptions): Promise<StatusViewResult<StoreProjectViewInput>> {
  const view = await readReadableLifecycle(options);
  if (view.status === "refused") return view;
  const diagnostics = view.result.listing.status === "complete" ? view.result.listing.diagnostics : [];
  const selected = view.result.standing;
  const [records, dependencyResolutions, pauses] = await Promise.all([
    readStoreProjectRecords(options.store, selected.entries),
    resolveStoreProjectDependencies({ store: options.store, entries: view.result.entries,
      standingEntries: selected.entries, failClosedNames: selected.failClosedNames }),
    readStoreProjectPauseMarks({ ...options, entries: selected.entries }),
  ]);
  return { status: "ok", result: { title: PROJECT_READINESS_TITLE, standing: selected, records: records.records, dependencyResolutions,
    pausedMarks: pauses.marks, sourceWarnings: [...listingDiagnosticWarnings(diagnostics),
      ...renderLifecycleClashWarnings(selected.clashes, view.result.entries), ...records.warnings, ...pauses.warnings] } };
}

/** read the project's standing units and their readiness facts from the lifecycle inventory alone, for a display that shows no
 * unit's purpose and no pause mark. each fact's purpose is null. */
export async function readStoreProjectUnits(options: Pick<ReadStoreProjectViewOptions, "cwd" | "store">): Promise<StatusViewResult<{ standing: StandingLifecycleSelection; facts: ProjectReadinessFact[] }>> {
  const view = await readReadableLifecycle(options);
  if (view.status === "refused") return view;
  const { entries, standing } = view.result;
  const dependencyResolutions = await resolveStoreProjectDependencies({ store: options.store, entries,
    standingEntries: standing.entries, failClosedNames: standing.failClosedNames });
  const { facts } = classifyProjectReadinessRecords({ records: standing.entries.map(entry => toReadinessRecord(entry, null)), dependencyResolutions });
  return { status: "ok", result: { standing, facts } };
}

/** read the lifecycle inventory, or say why it does not show the project's units */
async function readReadableLifecycle({ cwd, store }: Pick<ReadStoreProjectViewOptions, "cwd" | "store">) {
  const view = await readLifecycleView(cwd, store);
  if (view.status === "refused") return { status: "refused" as const, refusal: {
    code: view.refusal.code, condition: view.refusal.condition, remedy: view.refusal.remedy,
  } };
  if (view.result.listing.status === "unreadable") return { status: "refused" as const, refusal: {
    code: "listing-unreadable" as const, condition: view.result.listing.condition, remedy: view.result.listing.remedy,
  } };
  return view;
}
