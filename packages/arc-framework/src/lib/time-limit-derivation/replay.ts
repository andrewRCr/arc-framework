/** replay a recorded derivation without editing the checkout */

import { computeDerivation, readCheckoutKnownFailures, stopped, type DerivationPorts, type DerivationStop } from "./derive.js";
import { reportLists } from "./derivation-lists.js";
import type { DerivationLists } from "./output-lists.js";
import { readDerivationReports } from "./reading.js";
import { readRecordedRunReports } from "./runs.js";
import { checkSourceEdits } from "./source-writes.js";
import { readTableFile, TABLE_FILE, type DerivationTableFile } from "./table-file.js";

/** whether a replay reproduced the recorded digest, differed, or could not proceed */
export type ReplayResult = DerivationStop | ((
  | { readonly status: "matched"; readonly digest: string }
  | { readonly status: "different"; readonly expected: string; readonly actual: string | null }
) & { readonly lists: Readonly<DerivationLists> });

function checkCheckout(readAt: string, { tree, files }: DerivationPorts): DerivationStop | undefined {
  const reason = `Check out ${readAt} clean and retry.`;
  const head = tree.head();
  // the recorded commit need not be readable in a checkout at a different revision
  if (head !== readAt) return stopped(reason, {}, [{ kind: "head", readAt, head }]);
  const differences = checkSourceEdits({ readAt, edits: [], tree, files });
  return differences.length === 0 ? undefined : stopped(reason, {}, differences);
}

function replayTable(result: DerivationTableFile, files: DerivationPorts["files"]): DerivationTableFile {
  const text = files.read(TABLE_FILE);
  if (text === undefined) throw new Error(`Cannot read ${TABLE_FILE}. Restore the checkout's table and retry.`);
  const prior = readTableFile(text, TABLE_FILE);
  const { settings, hookClass, floors, reviewedInputs } = result;
  return { ...prior, settings, hookClass: prior.derivation.sourceRevision === null ? prior.hookClass : hookClass,
    floors, reviewedInputs };
}

/** reproduce a recorded write in memory against its original clean checkout */
export function replayDerivation(result: DerivationTableFile, ports: DerivationPorts): ReplayResult {
  const { sourceRevision: readAt, locatingRunId, outputDigest: expected, runs } = result.derivation;
  if (readAt === null) return stopped("The table has no derivation.sourceRevision. Pass a recorded result table and retry.");
  try {
    const checkout = checkCheckout(readAt, ports);
    if (checkout !== undefined) return checkout;
    if (locatingRunId === null) return stopped("The table has no derivation.locatingRunId. Pass a recorded result table and retry.");
    if (expected === null) return stopped("The table has no derivation.outputDigest. Pass a recorded result table and retry.");
    const knownFailures = readCheckoutKnownFailures(ports.files);
    const reading = readDerivationReports(readRecordedRunReports(runs, ports.runs), knownFailures);
    let table: DerivationTableFile;
    try {
      table = replayTable(result, ports.files);
    } catch (error) {
      return stopped(error instanceof Error ? error.message : String(error), reportLists(reading));
    }
    const liftCaps = new Map(runs.flatMap(({ id, liftCapMs }) => liftCapMs === undefined ? [] : [[id, liftCapMs] as const]));
    const computed = computeDerivation({ table, reading, readAt, locatingRunId, liftCaps, knownFailures }, ports);
    if (computed.status === "stopped") return computed;
    const actual = computed.status === "ready" ? computed.output.table.derivation.outputDigest : null;
    const lists = computed.status === "ready" ? computed.output.lists : computed.lists;
    return actual === expected ? { status: "matched", digest: expected, lists } : { status: "different", expected, actual, lists };
  } catch (error) {
    return stopped(error instanceof Error ? error.message : String(error));
  }
}
