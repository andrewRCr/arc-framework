/** check a row mapping against the rows it maps, refusing one that gives a row no outcome or more than one */

import type { RowMapping } from "./row-mapping.js";
import type { ReportRow } from "./samples.js";

const remedy = "This is a defect in the mapping, not in its input. Write nothing from it and report the reading and the "
  + "source with this message.";

function refuse(problem: string): never {
  throw new Error(`The row mapping ${problem}. ${remedy}`);
}

function caseOf(file: string, fullName: string): string {
  return JSON.stringify([file, fullName]);
}

function rowOf(runId: string, artifactName: string, row: number): string {
  return JSON.stringify([runId, artifactName, row]);
}

// each case's one declaration, refusing a case two declarations hold
function declaredCases({ declarations }: Pick<RowMapping, "declarations">): Map<string, string> {
  const declared = new Map<string, string>();
  for (const { id, cases } of declarations) {
    for (const { file, fullName } of cases) {
      const key = caseOf(file, fullName);
      const other = declared.get(key);
      if (other !== undefined) refuse(`maps ${key} to both ${other} and ${id}`);
      declared.set(key, id);
    }
  }
  return declared;
}

// the case each listed row is listed under, refusing a row two listings hold
function listedRows({ listings }: Pick<RowMapping, "listings">): Map<string, string> {
  const listed = new Map<string, string>();
  for (const { file, fullName, origins } of listings) {
    if (fullName === undefined && origins.length > 0) refuse(`lists rows of ${file} under no full name`);
    for (const { runId, artifactName, row } of origins) {
      const key = rowOf(runId, artifactName, row);
      if (listed.has(key)) refuse(`lists row ${row} of ${artifactName} in run ${runId} twice`);
      listed.set(key, caseOf(file, fullName ?? ""));
    }
  }
  return listed;
}

// every row reaches one declaration by its case, or one listing of its case, and every listed row is the reading's
function checkRows(rows: readonly ReportRow[], mapping: Pick<RowMapping, "declarations" | "listings">): void {
  const declared = declaredCases(mapping);
  const listed = listedRows(mapping);
  for (const { runId, artifactName, row, file, fullName } of rows) {
    const key = rowOf(runId, artifactName, row);
    const listing = listed.get(key);
    const outcomes = (declared.has(caseOf(file, fullName)) ? 1 : 0) + (listing === undefined ? 0 : 1);
    if (outcomes !== 1 || (listing !== undefined && listing !== caseOf(file, fullName))) {
      refuse(`gives row ${row} of ${artifactName} in run ${runId} (${caseOf(file, fullName)}) ${outcomes} outcomes`);
    }
    listed.delete(key);
  }
  const [stray] = listed.keys();
  if (stray !== undefined) refuse(`lists row ${stray}, which the reading does not hold`);
}

// a declaration is held exactly when a listing holds it, and a listing holds only declarations
function checkHolds({ declarations, listings }: Pick<RowMapping, "declarations" | "listings">): void {
  const ids = new Set(declarations.map(({ id }) => id));
  const holds = new Set(listings.flatMap(({ holds: held }) => held));
  for (const id of holds) if (!ids.has(id)) refuse(`holds ${id} from lowering, which is no declaration`);
  for (const { id, held } of declarations) {
    if (held !== holds.has(id)) refuse(`marks ${id} ${held ? "held" : "not held"}, which its listings do not`);
  }
}

/**
 * refuse a mapping in which a row of the reading reaches no declaration or listing, or more than one, a listing holds
 * a row the reading lacks, or a declaration's held mark disagrees with what the listings hold
 */
export function checkRowMapping(rows: readonly ReportRow[], mapping: Pick<RowMapping, "declarations" | "listings">): void {
  checkRows(rows, mapping);
  checkHolds(mapping);
}
