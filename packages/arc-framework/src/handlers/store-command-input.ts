/** Input schemas and interaction policy for newly registered store verbs. */
import { z } from "zod";
import { SlugSchema } from "../lib/kernel/index.js";
import { DirectionFieldsSchema } from "../lib/inbox/direction-fields.js";
import { PlaceOptionsSchema } from "../lib/inbox/direction-place.js";
import { EntryOptionsSchema } from "../lib/inbox/entry-options.js";
import { EntryIdSchema } from "../lib/store/identity.js";
import { declareCliOptionSite, declareCliOperandSite, declareInteractionSite, type CommandInputDeclaration } from "../lib/command-input/declaration.js";
import type { CommandInputRegistration } from "../lib/command-input/registry.js";

/** Personal/project/work-item list selector; generation IDs are admitted by store lookup. */
const list = z.string().min(1);
const file = z.string().min(1);
/** A selected inbox with its filters, the triage or review read in place of a listing, and the output mode; the handler refuses a mix it cannot answer. */
export const InboxInputSchema = z.strictObject({ list, target: SlugSchema.optional(), area: z.string().optional(), kind: z.string().optional(),
  triage: z.boolean().optional(), review: z.boolean().optional(), json: z.boolean().optional() });
/** Move source fields are optional in the insertion form, and a request file stands alone; the handler refuses a mix. */
export const RouteInputSchema = z.strictObject({ entryId: z.string().regex(/^[0-9a-f]{8}$/u).optional(), from: list.optional(), expectedVersion: z.string().min(1).optional(), to: list.optional(),
  homeVersion: z.string().min(1).optional(), section: z.string().min(1).optional(), template: z.boolean().optional(), file: file.optional(), ...EntryOptionsSchema.shape, ...PlaceOptionsSchema.shape });
/** One entry by its ID, list and version, or a request file alone; the handler refuses a mix. */
export const EntryEditInputSchema = z.strictObject({ id: EntryIdSchema.optional(), in: list.optional(), expectedVersion: z.string().min(1).optional(),
  clear: z.array(z.string()).optional(), text: file.optional(), file: file.optional(), ...EntryOptionsSchema.shape, ...DirectionFieldsSchema.shape, ...PlaceOptionsSchema.shape, json: z.boolean().optional() });
/** One entry by its ID, list and version, and the file that holds its parts. */
export const EntrySplitInputSchema = z.strictObject({ id: EntryIdSchema, in: list, expectedVersion: z.string().min(1), file, json: z.boolean().optional() });
/** One entry by its ID, list and version, with why it goes, or a request file alone; the handler refuses a mix. */
export const EntryRemoveInputSchema = z.strictObject({ id: EntryIdSchema.optional(), from: list.optional(), expectedVersion: z.string().min(1).optional(),
  as: z.string().optional(), reason: z.string().optional(), kept: z.string().optional(), keptVersion: z.string().optional(), file: file.optional(), json: z.boolean().optional() });
/** Entry IDs or a start date; the search refuses neither and both. */
export const EntryRemovalsInputSchema = z.strictObject({ ids: z.array(EntryIdSchema), since: z.iso.date().optional(), json: z.boolean().optional() });
/** Whether to show the person's own order in place of the project's, and the output mode. */
export const DirectionInputSchema = z.strictObject({ personal: z.boolean().optional(), json: z.boolean().optional() });
/** A name as a Work line gives it, and whose order to look in. The check itself refuses a name that no design unit could have. */
export const DirectionCheckInputSchema = z.strictObject({ name: z.string(), personal: z.boolean().optional(), json: z.boolean().optional() });
/** The one item to follow, when the history is not of the whole order. */
export const DirectionHistoryInputSchema = z.strictObject({ id: EntryIdSchema.optional(), personal: z.boolean().optional(), json: z.boolean().optional() });
/** Whether the order is the person's own, and the document's version that they were shown. */
export const DirectionConfirmInputSchema = z.strictObject({ personal: z.boolean().optional(), expectedVersion: z.string().min(1), json: z.boolean().optional() });
/** Tidying has no input but its output mode. */
export const DirectionTidyInputSchema = z.strictObject({ json: z.boolean().optional() });
/** Optional occupant name for the entering checkout's release. */
export const LocusReleaseInputSchema = z.strictObject({ slug: SlugSchema.optional() });
/** Queue listing output mode. */
export const ErrandQueueInputSchema = z.strictObject({ json: z.boolean().optional() });
/** Explicit path or stdin marker for a versioned queue replacement request. */
export const ErrandQueueSetInputSchema = z.strictObject({ file });
/** Explicit path or stdin marker for a versioned handoff write request. */
export const HandoffWriteInputSchema = z.strictObject({ file });
/** Cohort lifecycle subjects accept a slug or full generation UID. */
export const CohortCloseInputSchema = z.strictObject({ cohort: z.union([SlugSchema, z.uuid()]), json: z.boolean().optional() });
/** Removal owns a distinct schema registration with the same operand shape. */
export const CohortRemoveInputSchema = CohortCloseInputSchema.clone();

const entryOptionFields = { "option.kind": "kind", "option.area": "area", "option.waits-on": "waitsOn", "option.shapes": "shapes", "option.opening": "opening", "option.decided": "decided" } as const;
const directionFieldOptions = { "option.work": "work", "option.why": "why", "option.by": "by", "option.done-when": "doneWhen" } as const;
const placeOptionFields = { "option.before": "before", "option.after": "after", "option.under": "under" } as const;

/** Canonical schemas for each invocable command path. */
export const storeCommandInputRegistrations = [
  { commandPath: "inbox", schema: InboxInputSchema, schemaFields: { "operand.list": "list", "option.target": "target", "option.area": "area", "option.kind": "kind", "option.triage": "triage", "option.review": "review", "option.json": "json" } },
  { commandPath: "route", schema: RouteInputSchema, schemaFields: { "operand.entry-id": "entryId", "option.from": "from", "option.expected-version": "expectedVersion", "option.to": "to", "option.home-version": "homeVersion", "option.section": "section", "option.template": "template", "option.file": "file", ...entryOptionFields, ...placeOptionFields } },
  { commandPath: "entry edit", schema: EntryEditInputSchema, schemaFields: { "operand.id": "id", "option.in": "in", "option.expected-version": "expectedVersion", "option.clear": "clear", "option.text": "text", "option.file": "file", ...entryOptionFields, ...directionFieldOptions, ...placeOptionFields, "option.json": "json" } },
  { commandPath: "entry split", schema: EntrySplitInputSchema, schemaFields: { "operand.id": "id", "option.in": "in", "option.expected-version": "expectedVersion", "option.file": "file", "option.json": "json" } },
  { commandPath: "entry remove", schema: EntryRemoveInputSchema, schemaFields: { "operand.id": "id", "option.from": "from", "option.expected-version": "expectedVersion", "option.as": "as", "option.reason": "reason", "option.kept": "kept", "option.kept-version": "keptVersion", "option.file": "file", "option.json": "json" } },
  { commandPath: "entry removals", schema: EntryRemovalsInputSchema, schemaFields: { "operand.ids": "ids", "option.since": "since", "option.json": "json" } },
  { commandPath: "direction", schema: DirectionInputSchema, schemaFields: { "option.personal": "personal", "option.json": "json" } },
  { commandPath: "direction check", schema: DirectionCheckInputSchema, schemaFields: { "operand.name": "name", "option.personal": "personal", "option.json": "json" } },
  { commandPath: "direction history", schema: DirectionHistoryInputSchema, schemaFields: { "operand.id": "id", "option.personal": "personal", "option.json": "json" } },
  { commandPath: "direction confirm", schema: DirectionConfirmInputSchema, schemaFields: { "option.personal": "personal", "option.expected-version": "expectedVersion", "option.json": "json" } },
  { commandPath: "direction tidy", schema: DirectionTidyInputSchema, schemaFields: { "option.json": "json" } },
  { commandPath: "locus release", schema: LocusReleaseInputSchema, schemaFields: { "operand.slug": "slug" } },
  { commandPath: "errand queue", schema: ErrandQueueInputSchema, schemaFields: { "option.json": "json" } },
  { commandPath: "errand queue set", schema: ErrandQueueSetInputSchema, schemaFields: { "operand.file": "file" } },
  { commandPath: "handoff write", schema: HandoffWriteInputSchema, schemaFields: { "operand.file": "file" } },
  { commandPath: "cohort close", schema: CohortCloseInputSchema, schemaFields: { "operand.cohort": "cohort", "option.json": "json" } },
  { commandPath: "cohort remove", schema: CohortRemoveInputSchema, schemaFields: { "operand.cohort": "cohort", "option.json": "json" } },
] as const satisfies readonly CommandInputRegistration[];

const inboxStdinSites = ([1, 2] as const).map((occurrence) => declareInteractionSite(
  { file: "handlers/inbox-runtime.ts", kind: "explicit-stdin", callee: "process.stdin", occurrence },
  { acquisition: "explicit-stdin", schemaOwnership: "none", cancellation: "not-applicable", automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["-"] }, mutationBoundary: "entry or queue request read", subprocess: "explicit-stdin" },
));
const handoffStdinSite = declareInteractionSite(
  { file: "handlers/handoff-write.ts", kind: "explicit-stdin", callee: "process.stdin", occurrence: 1 },
  { acquisition: "explicit-stdin", schemaOwnership: "none", cancellation: "not-applicable",
    automation: { noInput: "read-explicit-stdin", flags: [], acceptedSyntax: ["-"] },
    mutationBoundary: "handoff request read", subprocess: "explicit-stdin" },
);

/** Explicit stdin belongs to insertion and versioned request forms; output selection is deterministic. */
export const storeCommandInputPolicyDeclarations: readonly CommandInputDeclaration[] = [
  ...["inbox", "entry removals", "direction", "direction check", "direction history", "errand queue", "cohort close", "cohort remove"].map((commandPath) => ({
    commandPath, aliases: [], sites: [declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json", cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json", "--no-input"], acceptedSyntax: [] }, mutationBoundary: "output selection", subprocess: "none",
    })],
  })),
  ...["direction confirm", "direction tidy"].map((commandPath) => ({
    commandPath, aliases: [], sites: [declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json", cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json", "--no-input"], acceptedSyntax: [] }, mutationBoundary: "output selection", subprocess: "none",
    })],
  })),
  ...["entry edit", "entry split", "entry remove"].map((commandPath) => ({
    commandPath, aliases: [], sites: [declareCliOptionSite("json", {
      acquisition: "machine-mode", schemaOwnership: "owned", schemaField: "json", cancellation: "not-applicable",
      automation: { noInput: "same", flags: ["--json", "--no-input"], acceptedSyntax: [] }, mutationBoundary: "output selection", subprocess: "none",
    }), ...inboxStdinSites],
  })),
  ...["cohort close", "cohort remove"].map((commandPath) => ({
    commandPath, aliases: [], sites: [declareCliOptionSite("yes", {
      acquisition: "protected-confirmation", schemaOwnership: "none", cancellation: "not-applicable",
      automation: { noInput: "require-authority", flags: ["--yes"], acceptedSyntax: [] },
      mutationBoundary: `${commandPath} handler`, subprocess: "none",
    })],
  })),
  { commandPath: "route", aliases: [], sites: [declareCliOptionSite("to", {
    acquisition: "optional", schemaOwnership: "owned", schemaField: "to", cancellation: "not-applicable",
    automation: { noInput: "require-explicit", flags: ["--to", "--no-input"], acceptedSyntax: [] }, mutationBoundary: "destination selection", subprocess: "none",
  }), ...inboxStdinSites] },
  { commandPath: "locus release", aliases: [], sites: [declareCliOperandSite("slug", {
    acquisition: "optional", schemaOwnership: "owned", schemaField: "slug", cancellation: "not-applicable",
    automation: { noInput: "preserve-absent", flags: ["--no-input"], acceptedSyntax: [] }, mutationBoundary: "occupant selection", subprocess: "none",
  })] },
  ...["errand queue set", "handoff write"].map((commandPath) => ({
    commandPath, aliases: [], sites: [declareCliOperandSite("file", {
      acquisition: "parser-required", schemaOwnership: "owned", schemaField: "file", cancellation: "not-applicable",
      automation: { noInput: "require-explicit", flags: ["--no-input"], acceptedSyntax: ["<file>", "-"] }, mutationBoundary: "request source selection", subprocess: "none",
    }), ...(commandPath === "errand queue set" ? inboxStdinSites : [handoffStdinSite])],
  })),
];
