/** capture a derivation's run evidence and hash its canonical output */

import { createHash } from "node:crypto";
import { compareText } from "./arithmetic.js";
import type { RunRead } from "./reading.js";
import type { DerivationRecord, DerivationTableFile } from "./table-file.js";

/** record the runs and the run that located their rows */
export function recordRuns(runs: readonly RunRead[], locator: Pick<RunRead, "id">, liftCaps?: ReadonlyMap<string, number>):
  Pick<DerivationRecord, "runs" | "locatingRunId"> {
  return {
    locatingRunId: locator.id,
    runs: runs.map(({ id, attempt, headSha, kind, platforms, archives }) => {
      const liftCapMs = kind === "lifted" ? liftCaps?.get(id) : undefined;
      return { id, attempt, headSha, kind, platforms: [...platforms],
        archives: [...archives].sort((left, right) => compareText(left.name, right.name)),
        ...liftCapMs === undefined ? {} : { liftCapMs } };
    }),
  };
}

/** the table, final declaration classes and JSON listings that make up a derivation's output */
export interface DerivationOutput {
  readonly table: DerivationTableFile;
  readonly classes: readonly { readonly id: string; readonly className: string }[];
  readonly lists: readonly unknown[];
}

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };

function orderedJson(value: JsonValue): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(orderedJson).join(",")}]`;
  // serializing an object would put integer keys back in numeric order
  const entries = Object.entries(value).sort(([left], [right]) => compareText(left, right));
  return `{${entries.map(([key, member]) => `${JSON.stringify(key)}:${orderedJson(member)}`).join(",")}}`;
}

function canonicalJson(value: unknown): string {
  const json = JSON.stringify(value) as string | undefined;
  if (json === undefined) throw new Error("A derivation listing must be a JSON value.");
  return orderedJson(JSON.parse(json) as JsonValue);
}

/** encode the complete output with sorted object keys, declaration IDs and listings */
export function canonicalOutputText({ table, classes, lists }: DerivationOutput): string {
  const withoutDigest = { ...table, derivation: { ...table.derivation, outputDigest: null } };
  const declarations = classes.map(({ id, className }) => ({ id, className }))
    .sort((left, right) => compareText(left.id, right.id));
  const listings = lists.map(canonicalJson).sort(compareText);
  return `{"classes":${canonicalJson(declarations)},"lists":[${listings.join(",")}],"table":${canonicalJson(withoutDigest)}}`;
}

/** hash the derivation output */
export function outputDigest(output: DerivationOutput): string {
  return `sha256:${createHash("sha256").update(canonicalOutputText(output), "utf8").digest("hex")}`;
}
