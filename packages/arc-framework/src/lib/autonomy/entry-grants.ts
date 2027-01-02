/** give a grant to each of several queue entries on one answer to one exact text, and take grants back from the entries named */
import { resolveChangeRequestLifecycleConfiguration } from "../errand/change-request-lifecycle.js";
import { runDecision } from "../inbox/decision.js";
import { shareEntryReadings } from "../inbox/entry-readings.js";
import { findNamedEntry } from "../inbox/named-entry.js";
import { readQueueState } from "../inbox/queue-storage.js";
import { withProvenance } from "../inbox/refusals.js";
import type { InboxContext } from "../inbox/types.js";
import type { Slug } from "../kernel/schema/slug.js";
import type { Store } from "../store/contract.js";
import { EntryIdSchema } from "../store/identity.js";
import { describeEntryGrant, EntryGrantSchema, listEntryGrants, observeEntryGrant, planEntryGrantPut, planEntryGrantWithdrawal,
  type EntryGrant, type EntryGrantRecords, type StoredEntryGrant } from "../store/kinds/autonomy/index.js";
import { drawEntryId } from "../store/kinds/entry-fields.js";
import type { StoreRecord } from "../store/read.js";
import { observeRecords } from "../store/record-observations.js";
import type { Remedy } from "../store/refusal.js";
import { composeConfirmation, type Confirmation, type EntryToConfirm, type RunToConfirm, type ShownEntry } from "./confirmation.js";
import type { Preflight } from "./preflight.js";
import { listedSources } from "./read-standing.js";
import { readPreflight, readRun, readRunSettings, type RaiseInput, type RaiseResult, type RunSettings } from "./raise.js";
import { refuse, type RunRefusal } from "./run-refusal.js";
import type { EntryGrantTerms } from "./terms.js";

/** which queue entries a run is asked for, and where */
export interface EntriesRaiseInput extends Omit<RaiseInput, "plan" | "move"> {
  /** the ID of each entry, in the order the person is shown them */
  readonly entries: readonly string[];
}

type Asked = Extract<RaiseResult, { outcome: "confirmation-required" }>;
/** what came of asking for a run of each entry. no Errand is open yet, so a refusal names none */
export type EntriesRaiseResult = RunRefusal
  | (Omit<Asked, "errand" | "stands"> & {
    /** the entries with an approval, or a conflict over one, that a yes puts this one in place of. the text says so for each */
    readonly replaces: readonly string[];
  })
  | {
    readonly outcome: "applied";
    /** one for each entry, in the order they were named */
    readonly grants: readonly EntryGrant[];
    readonly replaced: readonly string[];
  };

/** how a person is to name an entry */
const NAME_EACH = "Name each entry by its ID, as arc errand queue --json lists it.";

/**
 * ask for a run of each named entry of the person's own queue, or give them all on one answer to the exact text. nothing is
 * written but on an answer that still matches, and then every grant lands or none does
 * @returns the text and its ID, the grants given, or why none can be. a failure of Git or of a file is thrown
 */
export async function raiseEntryGrants(input: EntriesRaiseInput): Promise<EntriesRaiseResult> {
  const bound: EntriesRaiseInput = { ...input, exec: (command, args, options) => input.exec(command, args, { ...options, cwd: input.checkoutRoot }) };
  const asked = await readQuestion(bound);
  if (asked.outcome === "refused") return asked;
  if (input.confirm !== asked.confirmation.id) return ask(asked, input.confirm === null ? "not-answered" : "text-changed");
  const given = await give(asked, bound);
  if (given !== "records-changed") return given;
  // the answer was about what stood before, so what stands now is asked about and never written over
  const now = await readQuestion(bound);
  return now.outcome === "refused" ? now : ask(now, "records-changed");
}

interface Question {
  readonly outcome: "question";
  readonly queue: StoreRecord;
  /** each named entry for which the person's records hold anything, in the order they were named */
  readonly standing: ReadonlyMap<string, StoredEntryGrant>;
  readonly confirmation: Confirmation<readonly EntryGrantTerms[]>;
  readonly preflight: Preflight;
}

function ask({ standing, confirmation: { id, text }, preflight }: Question, because: Asked["because"]): EntriesRaiseResult {
  return { outcome: "confirmation-required", because, confirmation: { id, text }, preflight, replaces: [...standing.keys()] };
}

/** read everything the text shows, refusing wherever no answer could give every entry a run */
async function readQuestion(input: EntriesRaiseInput): Promise<Question | RunRefusal> {
  const project = await readRunSettings(input.checkoutRoot);
  if ("outcome" in project) return project;
  const named = await readEntries(input);
  if ("outcome" in named) return named;
  const standing = await readStanding(input);
  if ("outcome" in standing) return standing;
  const run = await readProject(input, project);
  if ("outcome" in run) return run;
  const [first, ...rest] = named.shown, confirmation = composeConfirmation({ kind: "entries", entries: [withStanding(first, standing), ...rest.map(entry => withStanding(entry, standing))] }, run);
  return { outcome: "question", queue: named.queue, standing, confirmation, preflight: await readPreflight(input.exec, run, project.settings, true) };
}

/** add what the answer would replace, which the text says and the ID covers, so that an approval given elsewhere since is asked about again */
function withStanding(entry: ShownEntry, standing: Question["standing"]): EntryToConfirm {
  const grant = standing.get(entry.entry);
  return { ...entry, standing: grant === undefined ? null : { version: "version" in grant ? grant.version : null, conflicts: "conflicts" in grant ? grant.conflicts : [] } };
}

/** find each named entry in the person's own queue, and read it as it stands in its inbox */
async function readEntries({ store, identity, now, random, entries }: EntriesRaiseInput): Promise<{ queue: StoreRecord; shown: readonly [ShownEntry, ...ShownEntry[]] } | RunRefusal> {
  const repeated = entries.find((id, index) => entries.indexOf(id) !== index);
  if (repeated !== undefined) return refuse("entry-repeated", `Entry ${repeated} is named more than once.`, "Name each entry once, then retry.");
  const context: InboxContext = { store, identity, now, random }, queue = await readQueueState(context);
  if (queue.status === "refused") return refuseAs(queue.refusal);
  const { saved, members } = queue.result, inboxes = new Map(members.map(({ id, inbox }) => [id, inbox])), missing = entries.filter(id => !inboxes.has(id));
  if (missing.length > 0) return refuse("entry-not-queued", `${missing.length === 1 ? "Entry" : "Entries"} ${missing.join(", ")} ${missing.length === 1 ? "is" : "are"} not in your Errand queue.`,
    `An approval counts only while its entry is in your queue. Queue it with arc errand queue set, or leave it out of the request. ${NAME_EACH}`);
  const readings = shareEntryReadings(context), shown: ShownEntry[] = [];
  for (const id of entries) {
    const inbox = inboxes.get(id) ?? "personal", list = await readings.list(inbox);
    if (list.status === "refused") return refuseAs(list.refusal);
    const found = await findNamedEntry({ list: inbox, id }, list.result, context, readings.receipts, readings.home);
    if (found.status === "refused") return refuseAs(found.refusal);
    const { version, title, raw } = found.result;
    shown.push({ entry: id, version, title, text: raw });
  }
  const [first, ...rest] = shown;
  return first === undefined || saved === null ? refuse("no-entry", "No entry is named, so there is nothing to approve.", NAME_EACH) : { queue: saved, shown: [first, ...rest] };
}

/** pass on a refusal of the inbox or the store, each of which carries its own way on */
function refuseAs({ code, condition, remedy }: Refusal): RunRefusal { return { outcome: "refused", reason: code, condition, remedy, errand: null }; }
interface Refusal { readonly code: string; readonly condition: string; readonly remedy: Remedy }

/** read what the person's records hold for each entry, refusing where this build can't read a grant that the answer would replace */
async function readStanding({ store, identity, entries }: EntriesRaiseInput): Promise<Question["standing"] | RunRefusal> {
  const read = await listEntryGrants(store, identity, entries);
  if (read.status === "refused") return refuseAs(read.refusal);
  const unreadable = refuseUnreadable(read.result);
  if (unreadable !== null) return refuseAs(unreadable);
  const found = new Map(read.result.map(records => [records.entry, describeEntryGrant(records)]));
  return new Map(entries.flatMap(entry => { const grant = found.get(entry); return grant === undefined ? [] : [[entry, grant] as const]; }));
}

/** a grant that this build can't read takes an updated build first, to replace it or to take it back */
function refuseUnreadable(found: readonly EntryGrantRecords[]): Refusal | null {
  for (const records of found) {
    const grant = describeEntryGrant(records);
    if (grant.status === "unreadable") return { code: "grant-unreadable", condition: `Entry ${records.entry}: ${grant.condition}`,
      remedy: { ...grant.remedy, text: `${grant.remedy.text} Or leave this entry out of the request.` } };
  }
  return null;
}

/** read what the project and this machine say of a run, by the same checks as a run of an open Errand */
async function readProject(input: EntriesRaiseInput, project: RunSettings): Promise<RunToConfirm | RunRefusal> {
  const { settings } = project, baseBranch = settings["branch.base"].trim(), remote = await resolveChangeRequestLifecycleConfiguration(input.exec, baseBranch, "origin", true);
  return readRun(input, { ...project, errand: null,
    live: { repository: remote?.repositoryRef ?? null, settings: { baseBranch, reviewSources: listedSources(settings["review.standard_sources"]) } } });
}

/**
 * write every grant in one batch. it holds to the queue as it was read, since an entry that another session has dropped is
 * approved no longer, and to what stood for each entry
 */
async function give({ queue, standing, confirmation: { id, text, terms } }: Question, { store, identity, now, random }: EntriesRaiseInput): Promise<EntriesRaiseResult | "records-changed"> {
  const at = now().toISOString(), drawn = new Set([...standing.values()].flatMap(stood => stood.status === "usable" ? [stood.grant.id] : []));
  const given = terms.map(each => {
    const grantId = drawEntryId(drawn, random);
    drawn.add(grantId);
    const grant = EntryGrantSchema.parse({ ...each, formatVersion: 1, id: grantId, giver: { identity, at, relayed: true }, level: "merge-ready", confirmation: { id, text } } satisfies EntryGrant);
    const [{ entry }] = grant.source, stood: StoredEntryGrant = standing.get(entry) ?? { status: "none" };
    return { grant, write: planEntryGrantPut(grant, stood), observation: observeEntryGrant(identity, entry, stood) };
  });
  const written = await store.batch({ writes: given.map(({ write }) => write), observations: [...observeRecords([queue]), ...given.map(({ observation }) => observation)],
    provenance: { verb: "autonomy-set", lifecycleAction: "raise" } });
  if (written.status === "ok") return { outcome: "applied", grants: given.map(({ grant }) => grant), replaced: [...standing.keys()] };
  return written.refusal.code === "version-conflict" ? "records-changed" : refuseAs(written.refusal);
}

/** whose grants are taken back, and for which entries by ID */
export interface EntriesWithdrawInput { readonly store: Store; readonly identity: Slug; readonly entries: readonly string[] }
/** what came of taking grants back. each entry that is queued keeps its place */
export type EntriesWithdrawResult = RunRefusal | {
  readonly outcome: "applied";
  /** the entries whose approval, or conflict over one, is gone, in the order they were named */
  readonly withdrawn: readonly string[];
  /** those that had none, which is no failure */
  readonly without: readonly string[];
};

/**
 * take back the grant of each named entry, with every conflict over it, in one write. it asks nothing, reads no setting and
 * leaves the queue as it is, and a grant that another session gives or takes back meanwhile is gone afterwards too
 * @returns the entries whose approval is gone and those that had none, or why nothing was written
 */
export async function withdrawEntryGrants({ store, identity, entries }: EntriesWithdrawInput): Promise<EntriesWithdrawResult> {
  const named = [...new Set(entries)], malformed = named.find(id => !EntryIdSchema.safeParse(id).success);
  if (malformed !== undefined) return refuse("entry-malformed", `${malformed} is no entry's ID.`, NAME_EACH);
  if (named.length === 0) return refuse("no-entry", "No entry is named, so there is no approval to take back.", NAME_EACH);
  const settled = await runDecision({
    entries: [], whenLeft: "write-nothing",
    read: async () => {
      const found = await listEntryGrants(store, identity, named);
      if (found.status === "refused") return { status: "refused", refusal: withProvenance(found.refusal) };
      const unreadable = refuseUnreadable(found.result);
      return unreadable === null ? { status: "ok", result: { records: found.result, observed: found.result } } : { status: "refused", refusal: unreadable };
    },
    judge: () => ({ status: "ok", result: null }),
    plan: (_, found) => {
      const { writes, provenance } = planEntryGrantWithdrawal(found, { verb: "autonomy-set", lifecycleAction: "withdraw" });
      return { status: "ok", result: { writes, result: { provenance, had: new Set(found.map(({ entry }) => entry)) } } };
    },
  }, { store, provenance: ({ provenance }) => provenance });
  if (settled.status === "refused") return refuseAs(settled.refusal);
  const had = settled.result.written?.result.had ?? new Set<string>();
  return { outcome: "applied", withdrawn: named.filter(id => had.has(id)), without: named.filter(id => !had.has(id)) };
}
