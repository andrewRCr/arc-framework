/** Atomic task closure and deferral over operational records, with additive code captures. */
import { resolveProjectIdentity } from "../../store/project-identity.js";
import { ParsedMetaRecordSchema } from "../../active/meta-schema.js";
import type { GitExec, RawGitExec } from "../../git/exec.js";
import { computeCopyKeys } from "../../git/copy-key.js";
import { computeDefaultCaptureSet, resolveLinkedCheckoutBranch, type DefaultCaptureSetResult, type DefaultCaptureCommit, type LinkedCheckoutBranch } from "../../git/default-capture-set.js";
import type { Store } from "../../store/contract.js";
import { checkAdvancingPause } from "../../store/lifecycle-pause.js";
import { readLifecycleView } from "../../store/lifecycle-view.js";
import { requireCompleteInventory } from "../../store/lifecycle-storage.js";
import type { StoreRefusal } from "../../store/refusal.js";
import { GitProcessError } from "../../git/process-error.js";
import type { StoreRecord } from "../../store/read.js";
import { CommitShaSchema, type BranchLink, type CommitCapture, type Links } from "../../store/links.js";
import { workBranchName } from "../../store/lifecycle-branch.js";
import { readWorkUnitTaskList, usesOffBranchState, readWorkUnit, recordPut, batchLifecycleWrites, mergeLifecycleLinks } from "../../store/lifecycle-write.js";
import { prepareTaskTargets, refuseTask, type PreparedTaskTargets, type TaskRefusal } from "../task-targets.js";
import { planTaskCaptures, type TaskAttribution } from "../task-attribution.js";
import { taskMarkStep } from "../../store/pre-flip-steps.js";
import { resolveTaskListCursor } from "../../task-list/cursor.js";
import { scanTaskListStructure } from "../../task-list/scanner.js";
import { writeMetaNextAction } from "../../store/kinds/meta/writers.js";

/** Store, clone identity, and bounded Git boundaries for the work unit holding this checkout. */
export interface TaskVerbContext { store?: Store; projectId?: () => Promise<string>; cwd: string; slug: string; exec: GitExec; execRaw?: RawGitExec; baseBranch: string }
/** Explicit tasks and optional choices for commit capture. */
export interface TaskCloseParams { ids?: readonly string[]; commits?: readonly string[]; stateOnly?: boolean; refreshed?: Extract<DefaultCaptureSetResult, { status: "available" }> }
/** Captured close outcome with attribution and refresh reporting. */
export type TaskCloseResult = TaskRefusal | { status: "closed"; ids: string[]; changed: boolean; captured: string[]; attributions: TaskAttribution[]; uncapturedTasks: string[]; warnings: string[];
  earlier: EarlierCapture[]; shared: SharedCapture[] };
/** a commit the wrapper's close took that was on the branch before the wrapper's own commit */
export interface EarlierCapture { sha: string; subject: string }
/** an explicitly captured commit that tasks outside this close already hold */
export interface SharedCapture { sha: string; holders: string[] }
/** explicit tasks and the commits whose capture links to remove */
export interface TaskUncaptureParams { ids: readonly string[]; commits: readonly string[] }
/** removed links, and the commits no task holds afterwards, which default capture now skips */
export type TaskUncaptureResult = TaskRefusal | { status: "uncaptured"; removed: { task: string; sha: string }[]; excluded: string[] };
/** Exact preparation shared with the release wrapper before it commits. */
export interface PreparedTaskClose { status: "prepared"; store: Store; meta: StoreRecord; tasks: StoreRecord; targets: PreparedTaskTargets; branch: BranchLink; repository: string; snapshot?: Extract<DefaultCaptureSetResult, { status: "available" }> }

/** Read and validate the task record, pause, branch, and any base needed for capture.
 * @param ctx - Checkout-owned work unit and operational boundaries
 * @param params - Requested task IDs and commit choices
 * @returns Validated exact records and refresh facts, or refusal with no write
 */
export async function prepareTaskClose(ctx: TaskVerbContext, params: TaskCloseParams, options: { precommit?: boolean } = {}): Promise<PreparedTaskClose | TaskRefusal> {
  const basis = await readTaskBasis(ctx, params.ids ?? [], "close");
  if (basis.status === "refused") return basis;
  const linked = await linkedBranch(ctx, basis.meta, "close");
  if (linked.status === "refused") return linked;
  const { repository, link } = linked;
  if (params.stateOnly === true || (params.commits?.length ?? 0) > 0) return { ...basis, branch: link, repository };
  const snapshot = await computeDefaultCaptureSet({ exec: ctx.exec, execRaw: ctx.execRaw, cwd: ctx.cwd, baseBranch: ctx.baseBranch,
    repository, captures: Object.values(basis.meta.links?.taskCaptures ?? {}).flat(), exclusions: link.excluded,
    refresh: params.refreshed === undefined });
  if (snapshot.status === "refused") return refuseTask(snapshot.reason, snapshot.remedy, "base-unavailable");
  if (options.precommit !== true && params.refreshed === undefined && snapshot.baseRefreshed === true && snapshot.beforeRefresh.length > 0 && snapshot.commits.length === 0) {
    const close = `arc task close ${basis.targets.ids.join(" ")}`;
    const landed = snapshot.beforeRefresh.map((commit) => commit.sha);
    const capture = landed.map((sha) => `--commit ${sha}`).join(" ");
    return refuseTask(`Base refresh found these commits already on base: ${landed.join(", ")}.`,
      `If the task produced the listed commits, rerun ${close} ${capture}. `
      + `Include only the --commit options for commits the task produced. `
      + `Otherwise rerun ${close}; it captures any commit made since that no task holds.`, "base-emptied-set");
  }
  return { ...basis, branch: link, repository, snapshot: params.refreshed === undefined ? snapshot
    : { ...snapshot, baseRefreshed: params.refreshed.baseRefreshed, warnings: params.refreshed.warnings } };
}

/** Close tasks with optional commit capture, without creating a commit itself.
 * @param ctx - Work-unit checkout and operational boundaries
 * @param params - Named tasks and capture options
 * @returns Atomic closure outcome or actionable refusal
 */
export async function runTaskClose(ctx: TaskVerbContext, params: TaskCloseParams = {}): Promise<TaskCloseResult> {
  if (params.stateOnly === true && (params.commits?.length ?? 0) > 0) {
    return refuseTask("Options --state-only and --commit cannot be combined.",
      "Rerun arc task close with just --state-only to skip capture or just --commit <sha> to capture specific commits.",
      "capture-options-conflict");
  }
  const prepared = await prepareTaskClose(ctx, params);
  if (prepared.status === "refused") return prepared;
  const commits = params.commits?.length ? await explicitCommits(ctx, params.commits) : prepared.snapshot?.commits ?? [];
  if (!Array.isArray(commits)) return commits;
  const plan = planTaskCaptures({ links: prepared.meta.links, branch: prepared.branch, ids: prepared.targets.ids,
    commits, explicit: (params.commits?.length ?? 0) > 0 });
  const links = params.stateOnly === true ? prepared.meta.links
    : mergeLifecycleLinks(prepared.meta.links, { taskCaptures: plan.taskCaptures, branches: [plan.branch] });
  const earlier = await earlierCaptures(ctx, params.refreshed, commits, plan.attributions);
  const changed = prepared.targets.content !== prepared.tasks.content || JSON.stringify(links) !== JSON.stringify(prepared.meta.links);
  if (changed) {
    const result = await batchLifecycleWrites(prepared.store, [
      recordPut(prepared.tasks, { content: prepared.targets.content }),
      recordPut(prepared.meta, { content: metaAfterTaskClose(prepared), links }),
    ],
      { verb: "task-close", lifecycleAction: "close" });
    if (result.status === "refused") return taskStoreRefusal(result.refusal);
  }
  const explicit = (params.commits?.length ?? 0) > 0 ? commits : [];
  return { status: "closed", ids: prepared.targets.ids, changed, captured: commits.map((commit) => commit.sha), attributions: plan.attributions,
    uncapturedTasks: plan.uncapturedTasks, warnings: prepared.snapshot?.warnings ?? [],
    earlier,
    shared: explicit.flatMap(({ sha }) => {
      const holders = holdersOf(prepared.meta.links, prepared.repository, sha).filter((task) => !prepared.targets.ids.includes(task));
      return holders.length === 0 ? [] : [{ sha, holders }];
    }) };
}

function metaAfterTaskClose({ meta, tasks, targets }: PreparedTaskClose): string {
  if (targets.content === tasks.content) return meta.content;
  const fields = ParsedMetaRecordSchema.safeParse(meta.fields);
  const action = fields.data?.nextAction?.replace(/\r?\n/gu, " ");
  if (action === undefined || !action.startsWith("Start Task ")) return meta.content;
  const scan = scanTaskListStructure(targets.content);
  if (scan.status !== "scanned") return meta.content;

  // the whole action must be the task title, so similar authored prose stays intact
  const closed = scan.events.find((event) => (event.type === "parent" || event.type === "subtask") && event.marker === "x"
    && action === taskAction(event.item));
  if (closed?.type !== "parent" && closed?.type !== "subtask") return meta.content;
  const prior = targets.tasks.filter((task) => task.id === closed.item.id);
  if (prior.length !== 1 || prior[0]?.marker === "x") return meta.content;

  const cursor = resolveTaskListCursor(targets.content);
  if (cursor.status === "malformed") return meta.content;
  return writeMetaNextAction(meta.content, cursor.status === "found" ? taskAction(cursor.cursor.leaf) : "Task list complete");
}

function taskAction(task: { id: string; title: string }): string {
  return "Start Task " + task.id + " — " + task.title;
}

/** remove capture links from named tasks; a commit no task holds afterwards joins the branch's exclusions
 * @param ctx - work-unit checkout and operational boundaries
 * @param params - named tasks and the commits to remove from each
 * @returns removed links and newly excluded commits, or a refusal with no write
 */
export async function runTaskUncapture(ctx: TaskVerbContext, params: TaskUncaptureParams): Promise<TaskUncaptureResult> {
  const basis = await readMetaBasis(ctx, "uncapture");
  if (basis.status === "refused") return basis;
  const linked = await linkedBranch(ctx, basis.meta, "uncapture");
  if (linked.status === "refused") return linked;
  const { repository, link } = linked;
  const shas = [...new Set(params.commits)];
  const invalid = shas.find((sha) => !CommitShaSchema.safeParse(sha).success);
  if (invalid !== undefined) return refuseTask(`Invalid commit SHA ${invalid}.`, "Name the full commit SHA the task's capture records.");
  const plan = planUncapture(basis.meta.links, repository, params.ids, shas);
  if ("status" in plan) return plan;
  const remaining = Object.values({ ...basis.meta.links?.taskCaptures, ...plan.next }).flat();
  // two links to one commit can differ in whether they record its copy key
  const orphaned = shas.filter((sha) => !remaining.some((capture) => capture.repository === repository && capture.sha === sha))
    .map((sha) => plan.dropped.find((capture) => capture.sha === sha && capture.copyKey !== undefined) ?? { repository, sha });
  const excluded = [...new Map([...link.excluded, ...orphaned].map((commit) => [JSON.stringify([commit.repository, commit.sha]), commit])).values()];
  const links = mergeLifecycleLinks(basis.meta.links, { taskCaptures: Object.fromEntries(Object.entries(plan.next).filter(([, held]) => held.length > 0)),
    branches: [{ ...link, excluded }] }, { taskCaptures: Object.entries(plan.next).filter(([, held]) => held.length === 0).map(([task]) => task) });
  const result = await batchLifecycleWrites(basis.store, [recordPut(basis.meta, { links })], { verb: "task-uncapture", lifecycleAction: "uncapture" });
  if (result.status === "refused") return taskStoreRefusal(result.refusal);
  return { status: "uncaptured", removed: plan.removed, excluded: orphaned.map((capture) => capture.sha) };
}

/** Defer an open task and its open subtasks, resolving parent markers in the same batch.
 * @param ctx - Work-unit checkout and operational store
 * @param id - Exact open task identifier
 * @returns Deferral outcome or refusal without writes
 */
export async function runTaskDefer(ctx: TaskVerbContext, id: string): Promise<TaskRefusal | { status: "deferred"; ids: string[] }> {
  const basis = await readTaskBasis(ctx, [id], "defer");
  if (basis.status === "refused") return basis;
  const result = await batchLifecycleWrites(basis.store, [recordPut(basis.tasks, { content: basis.targets.content }), recordPut(basis.meta)], { verb: "task-defer", lifecycleAction: "defer" });
  return result.status === "refused" ? taskStoreRefusal(result.refusal)
    : { status: "deferred", ids: basis.targets.ids };
}

async function readTaskBasis(ctx: TaskVerbContext, ids: readonly string[], operation: "close" | "defer"): Promise<{
  status: "prepared"; store: Store; meta: StoreRecord; tasks: StoreRecord; targets: PreparedTaskTargets;
} | TaskRefusal> {
  const basis = await readMetaBasis(ctx, operation);
  if (basis.status === "refused") return basis;
  const { store, meta } = basis;
  const tasks = await readWorkUnitTaskList(store, meta.reference.owner);
  if (tasks.status === "refused") return taskStoreRefusal(tasks.refusal);
  const targets = prepareTaskTargets(tasks.result.content, ids, operation);
  return targets.status === "refused" ? targets : { status: "prepared", store, meta, tasks: tasks.result, targets };
}

async function readMetaBasis(ctx: TaskVerbContext, operation: "close" | "defer" | "uncapture"): Promise<{ status: "prepared"; store: Store; meta: StoreRecord } | TaskRefusal> {
  const store = ctx.store;
  if (store === undefined || !usesOffBranchState(store)) return refuseTask(`arc task ${operation} is unsupported before the storage flip.`,
    operation === "uncapture" ? "Capture links exist only after the storage flip; there is nothing to remove." : taskMarkStep(operation), "unsupported");
  const meta = await readWorkUnit(store, ctx.slug);
  if (meta.status === "refused") return taskStoreRefusal(meta.refusal);
  const fields = ParsedMetaRecordSchema.safeParse(meta.result.fields);
  if (!fields.success) return refuseTask(
    "Design-unit metadata does not read.", "Repair the design-unit metadata, then retry.",
  );
  const pause = await checkAdvancingPause(store, ctx.slug, meta.result);
  if (pause.status === "rejected") return pause.refusal === undefined ? { status: "refused", code: "paused", reason: pause.reason,
    remedy: { text: `Run arc resume ${ctx.slug}.`, argv: ["arc", "resume", ctx.slug] } }
    : taskStoreRefusal(pause.refusal);
  const inventory = await readTaskInventory(ctx.cwd, store);
  return inventory ?? { status: "prepared", store, meta: meta.result };
}

async function linkedBranch(ctx: TaskVerbContext, meta: StoreRecord, operation: "close" | "uncapture"): Promise<{ status: "linked"; repository: string; link: BranchLink } | TaskRefusal> {
  const project = await resolveProjectIdentity(ctx.projectId);
  if (project.status === "unavailable") return { status: "refused", code: project.refusal?.code ?? "project-identity-unavailable",
    reason: project.reason, remedy: project.remedy, ...(project.refusal === undefined ? {} : { refusal: project.refusal }) };
  const relation = await resolveLinkedCheckoutBranch({ exec: ctx.exec, cwd: ctx.cwd, repository: project.id, branches: meta.links?.branches ?? [] });
  return relation.kind === "linked" ? { status: "linked", repository: project.id, link: relation.link }
    : unlinkedTaskRefusal(meta, relation, ctx.slug, project.id, operation);
}

function planUncapture(links: Links | undefined, repository: string, ids: readonly string[], shas: readonly string[]): TaskRefusal
  | { next: Record<string, CommitCapture[]>; removed: { task: string; sha: string }[]; dropped: CommitCapture[] } {
  const next: Record<string, CommitCapture[]> = {};
  const removed: { task: string; sha: string }[] = [], dropped: CommitCapture[] = [];
  for (const task of new Set(ids)) {
    const held = links?.taskCaptures?.[task] ?? [];
    const matches = held.filter((capture) => capture.repository === repository && shas.includes(capture.sha));
    const missing = shas.find((sha) => !matches.some((capture) => capture.sha === sha));
    if (missing !== undefined) return notHeldRefusal(links, repository, task, missing);
    next[task] = held.filter((capture) => !matches.includes(capture));
    removed.push(...matches.map((capture) => ({ task, sha: capture.sha }))); dropped.push(...matches);
  }
  return { next, removed, dropped };
}

function holdersOf(links: Links | undefined, repository: string, sha: string): string[] {
  return Object.entries(links?.taskCaptures ?? {}).filter(([, held]) => held.some((capture) => capture.repository === repository && capture.sha === sha)).map(([task]) => task);
}

function notHeldRefusal(links: Links | undefined, repository: string, task: string, sha: string): TaskRefusal {
  const holders = holdersOf(links, repository, sha);
  const held = (links?.taskCaptures?.[task] ?? []).filter((capture) => capture.repository === repository).map((capture) => capture.sha);
  return refuseTask(`Task ${task} does not hold commit ${sha}.`, holders.length === 0
    ? `No task holds it. A link keeps its old SHA after an amend or rebase; Task ${task} holds ${held.length === 0 ? "no commits" : held.join(", ")}.`
    : `Nothing was removed. Tasks holding it: ${holders.join(", ")}. Rerun arc task uncapture with only the tasks whose link is wrong.`,
  "capture-not-held");
}

// the wrapper's precheck snapshot lists the commits already on the branch before its own commit
async function earlierCaptures(ctx: TaskVerbContext, refreshed: TaskCloseParams["refreshed"], commits: readonly DefaultCaptureCommit[],
  attributions: readonly TaskAttribution[]): Promise<EarlierCapture[]> {
  const before = new Set(refreshed?.commits.map((commit) => commit.sha) ?? []);
  const shas = commits.map((commit) => commit.sha).filter((sha) => before.has(sha) && !attributions.some((item) => item.sha === sha));
  if (shas.length === 0) return [];
  const log = await ctx.exec("git", ["--no-replace-objects", "log", "--no-walk=unsorted", "--format=%H %s", ...shas], { cwd: ctx.cwd, objectAccess: "local-only" });
  const subjects = new Map(log.stdout.split("\n").filter(Boolean).map((line) => [line.slice(0, line.indexOf(" ")), line.slice(line.indexOf(" ") + 1)]));
  return shas.map((sha) => ({ sha, subject: subjects.get(sha) ?? "" }));
}

async function resolveExplicitCommitId(ctx: TaskVerbContext, input: string): Promise<string | TaskRefusal> {
  if (!/^[0-9a-f]{4,64}$/iu.test(input)) {
    return refuseTask(`Invalid commit SHA ${input}.`, "Name a full commit SHA or a unique hexadecimal prefix of at least four characters.");
  }
  // object prefixes must resolve independently of branch and tag names
  const { stdout } = await ctx.exec("git", ["--no-replace-objects", "rev-parse", `--disambiguate=${input.toLowerCase()}`],
    { cwd: ctx.cwd, objectAccess: "local-only" });
  const [sha, duplicate] = stdout.trim().split(/\s+/u);
  if (duplicate !== undefined) {
    return refuseTask(`Commit SHA ${input} is ambiguous.`, "Name a longer prefix or the full SHA of the intended commit, then retry.",
      "commit-ambiguous");
  }
  if (!sha) {
    return refuseTask(`Commit ${input} is not reachable from HEAD.`, "Run git log --oneline to find the commit reachable from HEAD, then retry.",
      "commit-unreachable");
  }
  return CommitShaSchema.parse(sha);
}

async function explicitCommits(ctx: TaskVerbContext, requested: readonly string[]): Promise<DefaultCaptureCommit[] | TaskRefusal> {
  const resolved = new Set<string>();
  for (const input of new Set(requested)) {
    const sha = await resolveExplicitCommitId(ctx, input);
    if (typeof sha !== "string") return sha;
    if (resolved.has(sha)) continue;
    try {
      const object = await ctx.exec("git", ["--no-replace-objects", "cat-file", "-t", sha], { cwd: ctx.cwd, objectAccess: "local-only" });
      if (object.stdout.trim() !== "commit") return refuseTask(`Object ${sha} is not a commit.`,
        "Name the full SHA of the underlying commit reachable from HEAD; tag, tree, and blob objects cannot be captured.");
      await ctx.exec("git", ["--no-replace-objects", "merge-base", "--is-ancestor", sha, "HEAD"], { cwd: ctx.cwd, objectAccess: "local-only" });
    } catch (error) {
      if (!(error instanceof GitProcessError && error.kind === "nonzero-exit" && (error.exitCode === 1 || error.exitCode === 128))) throw error;
      return refuseTask(`Commit ${sha} is not reachable from HEAD.`, "If HEAD holds a rewritten copy of it, name that copy. Otherwise merge its reported tip with git merge --ff --no-edit <sha>, then retry.", "commit-unreachable");
    }
    resolved.add(sha);
  }
  const commits = [...resolved];
  const keys = await computeCopyKeys({ cwd: ctx.cwd, commits, execRaw: ctx.execRaw });
  return commits.map((sha) => ({ sha, ...(keys.get(sha) ?? { authorTime: null, committerTime: null }) }));
}

function taskStoreRefusal(refusal: StoreRefusal): TaskRefusal {
  return { status: "refused", code: refusal.code, reason: refusal.condition, remedy: refusal.remedy, refusal };
}
async function readTaskInventory(checkoutRoot: string, store: Store): Promise<TaskRefusal | undefined> {
  const view = await readLifecycleView(checkoutRoot, store);
  if (view.status === "refused") return taskStoreRefusal(view.refusal);
  try { requireCompleteInventory(store, view.result.listing); }
  catch (error) { return refuseTask(error instanceof Error ? error.message : String(error), "Repair the named lifecycle records, then retry the task verb.", "inventory-incomplete"); }
  return undefined;
}

/** compose the same branch condition and repair for close, uncapture and the read-only commit listing
 * @param meta - selected work-unit record and its branch links
 * @param relation - the checkout's unresolved relationship to those links
 * @param slug - work unit whose lifecycle may need repair
 * @param repository - current project's stable identity
 * @param operation - task verb the refusal names and its remedy retries
 * @returns the verb's exact refusal and ordered human repair
 */
export function unlinkedTaskRefusal(meta: StoreRecord, relation: Exclude<LinkedCheckoutBranch, { kind: "linked" }>, slug: string, repository: string,
  operation: "close" | "uncapture" = "close"): TaskRefusal {
  const fields = ParsedMetaRecordSchema.parse(meta.fields);
  const repair = relation.kind === "ambiguous" ? `Repair duplicate branch links for ${relation.branch} in this project, then retry arc task ${operation}.`
    : relation.kind === "no-link" ? fields.state === "Planning" ? "Run arc activate." : `Run arc deactivate ${slug}, then arc activate.`
      : `Run git switch ${(meta.links?.branches ?? []).filter((link) => link.repository === repository).map((link) => workBranchName(link.ref)).join(" or ")}.`;
  return refuseTask(`Task ${operation} requires a linked work branch (${relation.kind}).`, repair, "branch-unlinked");
}
