/** Compile explicit Errand launch intent without allocating a checkout. */
import { RUN_ERRAND_WORKFLOW_PATH } from "../../lib/recover/locus-context.js";
import { SlugSchema } from "../../lib/kernel/index.js";
import { basename } from "node:path";
import { resolveArcPath } from "../../lib/layout/index.js";
import { formatErrandQueueReport } from "../../handlers/errand-queue-report.js";
import { describeNextOffer } from "../../lib/inbox/offer-reference.js";
import { resolveErrandNext } from "../errand-next.js";
import { describeMalformedEntry, MALFORMED_ENTRY_REMEDY } from "../../lib/store/kinds/entry-list.js";
import { projectErrandCaptures, resolveErrandCapture, type ErrandCapture } from "./errand-captures.js";
import { appendAgendaOption, buildAgendaArgv } from "./argv.js";
import type { AgendaCompileInput } from "./compile-input.js";
import { createSessionInitAgenda } from "./document.js";
import { compileCheckoutSessionOrientation, orderOrientationSurfaces } from "./orientation.js";
import { carryAgendaAnswers } from "./progress.js";
import { compileUniversalReads } from "./reads.js";
import type { AgendaOrientation, AgendaStep, OfferChoice, SessionInitAgenda } from "./schema.js";

/** Hand a selected concern to its owning workflow. */
export async function compileErrandSignal(input: AgendaCompileInput): Promise<SessionInitAgenda> {
  const seed = typeof input.signals.errand === "string" ? input.signals.errand : null;
  const orientation: AgendaOrientation = { shape: "subject", subject: { kind: "errand", key: seed } };
  if (input.signals.next) return compileQueueHead(input);
  if (input.signals.projectInbox) return compileProjectInbox(input, orientation);
  const { entries, notes, warning } = await readCaptures(input);
  const capture = resolveErrandCapture(seed, entries, input.entry.store?.capabilities.stateOffBranch === true);
  const decision: AgendaStep = seed === null ? pickErrand(input, entries, warning) : { type: "fragment", target: {
    kind: "workflow", path: RUN_ERRAND_WORKFLOW_PATH,
  }, args: { mode: "launch", seed, isolate: input.signals.isolate === true,
    ...(capture === undefined ? {} : { fromInbox: capture }),
    ...(input.signals.expectedVersion === undefined ? {} : { expectedVersion: input.signals.expectedVersion }) } };
  return createSessionInitAgenda(input, orientation, carryAgendaAnswers(input, [
    ...await compileUniversalReads(input),
    ...orderOrientationSurfaces(compileCheckoutSessionOrientation(input, "none")), ...notes,
    // an agenda ending in the picker's question shows no notes, so the picker carries the warning in its own text
    ...(seed === null || warning === undefined ? [] : [{ type: "note", surface: "errand-inbox", text: warning } satisfies AgendaStep]), decision,
  ]));
}

async function readCaptures(input: AgendaCompileInput): Promise<{ entries: ErrandCapture[]; notes: AgendaStep[]; warning?: string }> {
  const inbox = (): string => basename(resolveArcPath({ kind: "inbox", scope: { kind: "identity", identity: SlugSchema.parse(input.entry.identity ?? "identity") } }), ".md");
  try {
    const content = await input.entry.readUserInbox(input.entry.identity ?? "");
    const { entries, unreadable } = await projectErrandCaptures(content, input);
    return { entries, notes: [], ...(unreadable.length === 0 ? {} : {
      warning: `${inbox()} has entries that cannot be read; the picker leaves them out, and the inbox refuses writes until they are corrected. `
        + `${MALFORMED_ENTRY_REMEDY} ${unreadable.map(entry => `${describeMalformedEntry(entry)}: ${entry.reason}`).join("; ")}` }) };
  } catch (error) {
    const text = `${inbox()} could not be read: ${error instanceof Error ? error.message : String(error)}`;
    return { entries: [], notes: [{ type: "note", surface: "errand-inbox", text }],
      ...(typeof input.signals.errand === "string" ? {} : { warning: text }) };
  }
}

function pickErrand(input: AgendaCompileInput, entries: ErrandCapture[], warning?: string): AgendaStep {
  const argv = (value: string | null): string[] => buildAgendaArgv(input.signals, input.answers,
    { signal: { signal: "errand", value } });
  return { type: "offer", id: "errand:pick", ask: "now", text: `Select an Errand capture or describe a new concern.${warning === undefined ? "" : ` ${warning}`}`, choices: [
    ...entries.map((entry): OfferChoice => {
      const recompile = argv(entry.key);
      if (entry.version !== undefined) appendAgendaOption(recompile, "--expected-version", entry.version);
      return { kind: "signal", label: entry.label, signal: "errand", value: entry.key, recompile };
    }),
    ...input.entry.store?.capabilities.stateOffBranch === true ? [projectInboxChoice(input)] : [],
    { kind: "elicit", label: "Describe a new concern", signal: "errand",
      recompile: buildAgendaArgv(input.signals, input.answers, { elicit: "errand" }) },
    { kind: "signal", label: "Continue without an Errand", signal: "errand", value: null, decline: true, recompile: argv(null) },
  ] };
}

function projectInboxChoice(input: AgendaCompileInput): OfferChoice {
  return { kind: "signal", label: "Pick from the project inbox", signal: "errand", value: true,
    recompile: buildAgendaArgv({ ...input.signals, projectInbox: true }, input.answers) };
}

async function compileProjectInbox(input: AgendaCompileInput, orientation: AgendaOrientation): Promise<SessionInitAgenda> {
  return createSessionInitAgenda(input, orientation, carryAgendaAnswers(input, [
    ...await compileUniversalReads(input),
    ...orderOrientationSurfaces(compileCheckoutSessionOrientation(input, "none")),
    { type: "fragment", target: { kind: "workflow", path: ".arc/system/workflows/arc/supplemental/choose-errands.md" },
      args: { isolate: input.signals.isolate === true } },
  ]));
}

async function compileQueueHead(input: AgendaCompileInput): Promise<SessionInitAgenda> {
  const result = await resolveErrandNext(input.entry);
  const key = result.nextOffer?.key ?? null, version = result.nextOffer?.version;
  // the person asked for the next Errand here, so the launch below is theirs and not one that nobody was asked about
  const shown = result.nextOffer === null ? result : { ...result, recommendedPromptText: describeNextOffer({ ...result.nextOffer, approved: undefined }) };
  const tail: AgendaStep = result.state === "available" ? { type: "fragment", target: {
    kind: "workflow", path: RUN_ERRAND_WORKFLOW_PATH,
  }, args: { mode: "launch", fromInbox: key, isolate: input.signals.isolate === true,
    ...(version === undefined ? {} : { expectedVersion: version, fromOffer: true }) } }
    : { type: "gate", kind: "stop", autoProceed: false };
  return createSessionInitAgenda(input, { shape: "subject", subject: { kind: "errand", key } }, carryAgendaAnswers(input, [
    ...await compileUniversalReads(input), { type: "render", surface: "errand-next", text: formatErrandQueueReport(shown) },
    ...orderOrientationSurfaces(compileCheckoutSessionOrientation(input, "none", { next: true })), tail,
  ]));
}
