/** The store's leg of `arc sync`: pull, settle a remote's designation, then publish state first and alone. */
import { stripVTControlCharacters } from "node:util";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { reportHandoffTripwires, type HandoffTripwireReport } from "../lib/handoff/tripwires.js";
import { displayRemoteAddress } from "../lib/store/remote-address.js";
import type { Store } from "../lib/store/contract.js";
import { pullResultNotices, type PullResult } from "../lib/store/operational-sync.js";
import { projectPull, pullSelectedStore } from "../lib/store/operational-sync-bindings.js";
import { consumePull, pullDesignation, pullOutcomeNotices, renderExplained, uniquePullNotices } from "../lib/store/pull-consumption.js";
import type { StoreRefusal, StoreResult } from "../lib/store/refusal.js";
import { formatPushDestination, type PullNotice, type PushResult } from "../lib/store/sync.js";
import type { SyncOutput } from "../lib/sync-output.js";
import { syncStoreDesignationSite } from "../prompts/sync-store-designation.js";
import { offerStoreDesignation, type StoreDesignationPorts } from "./store-designation.js";
import { formatPersonalHeld, type PersonalHeld, type UnansweredPersonalHold } from "../lib/store/personal-report.js";
import { personalVisibility } from "../lib/store/personal-visibility.js";
import { offerPersonalPublication, type SyncPersonalPorts } from "./sync-personal.js";
import type { LegOutcomeRecord } from "./sync.js";

/** the state leg's pull and push, with the notices their merges raised, when there are any */
export interface StateLegOutcome { readonly pull: LegOutcomeRecord; readonly push: StatePushRecord; readonly notices?: readonly PullNotice[] }

interface StatePushRecord extends LegOutcomeRecord { personalHeld?: PersonalHeld; personalVisibility?: string }

/** The leg's records, whether it failed, and the push's figures over their bounds, when any are. */
export interface StateLegResult {
  readonly state: StateLegOutcome;
  readonly failed: boolean;
  readonly tripwires?: HandoffTripwireReport;
}

/** Pull and consume the store, ask for or report a remote's designation, then push and report the push's figures.
 * A stopping pull, a designation left unmade, or a failed push publishes no state, or none further, and fails the leg.
 */
export async function runStateLeg(input: StateLegInput, ports: StoreDesignationPorts & SyncPersonalPorts = {}): Promise<StateLegResult> {
  const raised: PullNotice[] = [];
  const result = await pullThenPublish(input, ports, raised);
  const notices = uniquePullNotices(raised);
  return notices.length === 0 ? result : { ...result, state: { ...result.state, notices } };
}

interface StateLegInput { readonly store: Store; readonly cwd: string; readonly context: InteractionContext; readonly output: SyncOutput }

async function pullThenPublish(input: StateLegInput, ports: StoreDesignationPorts & SyncPersonalPorts, raised: PullNotice[]): Promise<StateLegResult> {
  const { output } = input;
  let pulled: PullResult, question: UnansweredPersonalHold | undefined;
  const visibility = personalVisibility(ports.personalVisibilityRequest);
  try {
    pulled = await pullSelectedStore(input.store, undefined,
      input.context.interaction === "allowed" ? held => { question = held; } : undefined);
  } catch (error) {
    return unpushed(operationError("pull", error, output), "pull-stopped");
  }
  raised.push(...pullResultNotices(pulled));
  const consumed = consumePull(pulled);
  const designation = pullDesignation(pulled);
  // A pull that proceeds reaches the designation below, which asks the question or reports it with its remedy.
  const stopping = consumed.kind === "stop";
  for (const notice of consumed.notices) if (stopping || notice !== consumed.designationNotice) output.log.warn(notice);
  if (consumed.kind === "stop") {
    output.log.error(`State pull stopped: ${consumed.reason}`);
    return unpushed({ action: "pull", result: "failed", detail: consumed.reason }, "pull-stopped");
  }
  const pull = pullRecord(pulled);
  if (designation && !await designateForSync(designation, input, ports)) return unpushed(pull, "designation-needed");
  if (question) await offerPersonalPublication(question, input, visibility, ports);
  return publish(input.store, pull, output, raised, visibility);
}

async function designateForSync(designation: NonNullable<ReturnType<typeof pullDesignation>>, input: StateLegInput,
  ports: StoreDesignationPorts): Promise<boolean> {
  const offered = await offerStoreDesignation(syncStoreDesignationSite, designation, input.cwd, input.context, ports);
  if (offered.status === "designated") return true;
  const remedy = renderExplained([`Remote ${designation.remote} needs a store designation; no state was published.`], designation.remedy);
  input.output.log.error(offered.status === "failed" ? `${offered.argv.join(" ")} ${offered.reason}. ${remedy}` : remedy);
  return false;
}

async function publish(store: Store, pull: LegOutcomeRecord, output: SyncOutput, raised: PullNotice[],
  visibility: ReturnType<typeof personalVisibility>): Promise<StateLegResult> {
  let pushed: StoreResult<PushResult>;
  try {
    pushed = await store.push();
  } catch (error) {
    return { state: { pull, push: operationError("push", error, output) }, failed: true };
  }
  if (pushed.status === "ok") {
    raised.push(...pushed.result.pulls.flatMap(each => each.notices));
    for (const notice of pullOutcomeNotices(pushed.result.pulls)) output.log.warn(notice);
  }
  const { destination, personalHeld } = pushed.status === "ok" ? pushed.result : {};
  const push = { ...pushRecord(pushed), ...destination };
  const failed = push.result === "failed" || push.result === "blocked";
  reportPush(output, push);
  const tripwires = pushed.status === "ok" ? contention(pushed.result) : undefined;
  if (tripwires?.contention) output.log.warn(tripwires.contention.text);
  const access = personalHeld?.reason === "unanswered" ? await visibility(personalHeld.address) : undefined;
  if (personalHeld?.reason === "unanswered") output.log.warn(formatPersonalHeld(personalHeld, access));
  if (personalHeld?.reason === "keep") output.log.info(formatPersonalHeld(personalHeld));
  return { state: { pull, push: { ...push, ...(personalHeld ? { personalHeld } : {}), ...(access ? { personalVisibility: access } : {}) } },
    failed, ...(tripwires === undefined ? {} : { tripwires }) };
}

function reportPush(output: SyncOutput, push: LegOutcomeRecord): void {
  if (push.remote && push.address) output.log.info(`State pushed to ${formatPushDestination({ ...push, remote: push.remote })}.`);
  if (push.result === "failed" || push.result === "blocked") output.log.error(`State push${push.remote ? ` to ${push.remote}` : ""} ${push.result}: ${push.detail}`);
  else if (push.result === "skipped") output.log.info("State push skipped because no state push remote is designated.");
  else if (!push.address) output.log.info(push.remote
    ? `No state changes to publish to ${push.remote}.` : push.result === "success" ? "State pushed." : "State already current on its remote.");
}

function operationError(action: "pull" | "push", error: unknown, output: SyncOutput): LegOutcomeRecord {
  const raw = error instanceof Error ? error.message : String(error);
  const message = action === "push" ? displayRemoteAddress(raw) : raw;
  const detail = `${message} Resolve the reported store error, then retry with arc sync.`;
  output.log.error(`State ${action} failed: ${detail}`);
  return { action, result: "failed", detail };
}

function unpushed(pull: LegOutcomeRecord, reason: string): StateLegResult {
  return { state: { pull, push: { action: "push", result: "blocked", detail: reason } }, failed: true };
}

function pullRecord(result: PullResult): LegOutcomeRecord {
  if (result.status === "pulled") return { action: "pull", result: "success" };
  if (result.status === "designation-needed") return { action: "pull", result: "blocked", detail: "designation-needed" };
  if (result.status === "unreachable" || result.status === "incomplete") return { action: "pull", result: "success", detail: "read-source-failed" };
  return { action: "pull", result: "noop", ...(result.status === "noop" ? {} : { detail: result.status }) };
}

function pushRecord(result: StoreResult<PushResult>): LegOutcomeRecord {
  if (result.status === "refused") return failedPush(result.refusal);
  const stopped = stoppedPushRecord(result.result);
  if (stopped !== undefined) return stopped;
  for (const publish of result.result.publishes) {
    if (publish.status === "failed") return failedPush(publish.failure);
    // A conflict explains itself; a published or current family does not.
    if ("condition" in publish) return { action: "push", result: "failed", detail: displayRemoteAddress(`${publish.condition} ${publish.remedy.text}`) };
  }
  return result.result.publishes.some(publish => publish.status === "pushed" || publish.status === "reconciled")
    ? { action: "push", result: "success" } : { action: "push", result: "noop" };
}

function stoppedPushRecord(result: PushResult): LegOutcomeRecord | undefined {
  // Publication can stop while discovering its destination or pulling the basis for the push.
  const observed = projectPull(result);
  const designation = pullDesignation(observed);
  if (designation !== undefined) {
    return { action: "push", result: "blocked",
      detail: renderExplained([`Remote ${designation.remote} needs a store designation.`], designation.remedy) };
  }
  if ((observed.status === "unreachable" || observed.status === "incomplete") && consumePull(observed).kind === "stop") {
    return { action: "push", result: "failed", detail: displayRemoteAddress(renderExplained([observed.condition], observed.remedy)) };
  }
  if (result.states.some(state => state.status === "no-remote")) {
    return { action: "push", result: "skipped", detail: "no-remote" };
  }
  return undefined;
}

function failedPush(failure: StoreRefusal): LegOutcomeRecord {
  const parts = [failure.condition];
  if ("message" in failure && failure.message !== failure.condition) parts.push(failure.message);
  const detail = displayRemoteAddress(stripVTControlCharacters(renderExplained(parts, failure.remedy))).replace(/(?![\n\t])\p{Cc}/gu, "");
  return { action: "push", result: "failed", detail };
}

/** The contention report over the push's largest retry count and wait, or nothing when no figure exceeds its bound. */
function contention(result: PushResult): HandoffTripwireReport | undefined {
  const measured = result.publishes.flatMap(publish => "retryCount" in publish ? [publish] : []);
  if (measured.length === 0) return undefined;
  const report = reportHandoffTripwires({ push: { retryCount: Math.max(...measured.map(publish => publish.retryCount)),
    waitedMs: Math.max(...measured.map(publish => publish.waitedMs)) } });
  return report.contention === null ? undefined : report;
}
