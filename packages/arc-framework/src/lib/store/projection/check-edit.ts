/** Judge a hand edit over the same merged content the store will check. */
import { createKindRegistry } from "../registry.js";
import { PRODUCTION_REGISTRATIONS } from "../kinds/registrations.js";
import { mergeEntryText } from "../concurrency/entry-merge.js";
import { mergeLineText, type MergeTextInput } from "../concurrency/line-merge.js";
import { entryIdProblem } from "../concurrency/entry-ids.js";
import type { EntryListConfig } from "../concurrency/entries.js";
import { finishEdit, saveDay } from "./finish-edit.js";
import { stampEntryIds } from "../concurrency/stamp.js";
import type { StoreRefusal, StoreResult } from "../refusal.js";
import type { RefusedMark } from "./index-schema.js";
import type { WriteBackContext } from "./write-back.js";
import type { TakeInRequest } from "./take-in-port.js";
import type { RecoveredBase } from "./base-recovery.js";
import { readBaseContent } from "./base-content.js";
import { createWriteBackAfterView } from "./after-view.js";
import type { StoreRecord } from "../read.js";
import type { RecordReference } from "../identity.js";
import { restoreWriteBackIds } from "./write-back-ids.js";
import { createProjectionPreparationView } from "./preparation-view.js";

const kinds = createKindRegistry(PRODUCTION_REGISTRATIONS);
const LABEL = { actor: "checkout", time: new Date(0).toISOString() };

interface CheckEditInput {
  context: WriteBackContext; request: TakeInRequest; base: RecoveredBase; content: string; random?: () => number;
}

/** Parse the merged check copy and return every semantic violation with its remedy. */
export async function checkWriteBackEdit(input: CheckEditInput): Promise<StoreResult<readonly RefusedMark[]>> {
  const { context, request } = input;
  const read = await context.store.read({ reference: request.entry.reference });
  if (read.status === "refused" && read.refusal.code !== "not-found") return read;
  const prior = read.status === "ok" ? read.result : undefined;
  const merged = await mergeCheckCopy(input, prior);
  if (merged.status === "refused") return merged;
  return checkParsedHandEdit(context, request.entry.reference, merged.result, prior);
}

/** Prepare entry identities and judge the complete content of a new non-primary record. */
export async function prepareAdoptedContent(context: WriteBackContext, reference: RecordReference, supplied: string): Promise<StoreResult<{
  content: string; takenIn: string; refusals: readonly RefusedMark[];
}>> {
  const grammar = (context.registry ?? kinds)[reference.kind].entry;
  let takenIn = supplied;
  if (grammar !== undefined) {
    const restored = restoreWriteBackIds({ reference, base: "", content: supplied, grammar });
    takenIn = stampEntryIds(restored.content, grammar, restored.random);
  }
  const content = finishEdit(takenIn, "", grammar, saveDay(context));
  const checked = await checkParsedHandEdit(context, reference, content, undefined);
  return checked.status === "refused" ? checked : { status: "ok", result: { content, takenIn, refusals: checked.result } };
}

async function checkParsedHandEdit(context: WriteBackContext, reference: RecordReference, content: string,
  prior: StoreRecord | undefined): Promise<StoreResult<readonly RefusedMark[]>> {
  const definition = (context.registry ?? kinds)[reference.kind];
  const parsed = definition.parser?.(content);
  if (parsed?.success === false) return { status: "ok", result: [{ reason: parsed.error,
    remedy: { text: "Repair the merged record so its parser accepts it, then save again." } }] };
  const next = { content, fields: parsed?.data };
  const priorParsed = prior === undefined ? undefined : definition.parser?.(prior.content);
  const view = createProjectionPreparationView(context.store, context.format);
  const rules = await definition.check?.({ reference,
    ...(prior === undefined ? {} : { prior: { content: prior.content, ...(priorParsed?.success === true ? { fields: priorParsed.data } : {}) } }),
    next, writer: { kind: "hand-edit" }, before: view.store,
    after: createWriteBackAfterView({ before: view.store, reference, next, prior }), observations: [],
  }) ?? [];
  const failure = view.nativeFailure() ?? view.failure();
  return failure ? { status: "refused", refusal: failure }
    : { status: "ok", result: rules.map(rule => ({ reason: `${rule.rule}: ${rule.condition}`, remedy: rule.remedy })) };
}

async function mergeCheckCopy(input: CheckEditInput, prior: StoreRecord | undefined): Promise<StoreResult<string>> {
  const { context, request, base } = input;
  const definition = (context.registry ?? kinds)[request.entry.reference.kind];
  if (prior === undefined || definition.merge === "single-writer" || base.kind !== "stored" || prior.version === base.version) {
    return { status: "ok", result: input.content };
  }
  const original = await readBaseContent(context, request.entry, base);
  if (original.status === "refused") return original;
  let incoming = input.content;
  if (definition.entry !== undefined) {
    if (input.random === undefined) throw new Error("An entry check needs the edit's seeded ID stream");
    incoming = stampEntryIds(incoming, definition.entry, input.random);
  }
  const mergeInput = { record: request.entry.reference, base: original.result, baseVersion: base.version,
    current: prior.content, incoming, currentLabel: LABEL, incomingLabel: LABEL };
  const refusal = entryMergeRefusal(mergeInput, definition.entry);
  if (refusal !== undefined) return { status: "refused", refusal };
  const merged = definition.entry === undefined ? mergeLineText(mergeInput) : mergeEntryText(mergeInput, definition.entry);
  return { status: "ok", result: merged.content };
}

/** refuse a projected merge whose entry IDs cannot identify each item in all three copies */
export function entryMergeRefusal(input: MergeTextInput, grammar: EntryListConfig | undefined): StoreRefusal | undefined {
  if (grammar === undefined) return undefined;
  const sides = [["The current stored list", input.current], ["The selected base", input.base], ["The edited list", input.incoming]] as const;
  for (const [side, content] of sides) {
    const problem = entryIdProblem(content, grammar);
    if (problem === undefined) continue;
    const defect = problem.kind === "duplicate" ? `repeated entry ID ${problem.id}` : "an entry without an ID";
    return { code: "record-malformed", class: "recoverable", reference: input.record, rule: "entry-id",
      condition: `${side} has ${defect}.`,
      remedy: { text: "Keep a copy of your edit. Open the current file in a clean checkout of this store. "
        + "If its IDs are damaged, give each item a distinct ID and save. Reapply your edit to the freshly projected file, keeping its stamp, and save again." } };
  }
  return undefined;
}
