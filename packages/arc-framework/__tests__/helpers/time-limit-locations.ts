/**
 * collect the location fixtures with the installed Vitest, recording each row's location as its JSON reporter does, and
 * regenerate the checked-in report when run as a script:
 * `node --import tsx packages/arc-framework/__tests__/helpers/time-limit-locations.ts`
 */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { JsonReporter, startVitest } from "vitest/node";
import { isMainModule } from "../../src/lib/main-module.mjs";
import { filePath } from "../../src/lib/portability-verdict/reports.js";

const packageRoot = fileURLToPath(new URL("../../", import.meta.url));

/** the package-relative directory of the location fixtures, whose test files no project of the package collects */
export const LOCATION_FIXTURES = "__tests__/fixtures/time-limit-locations";

const reportFile = join(packageRoot, LOCATION_FIXTURES, "report.json");

/** a row as the location report keeps it: what its name and location establish, without its timing */
export interface LocationRow {
  readonly ancestorTitles: readonly string[];
  readonly fullName: string;
  readonly status: string;
  readonly title: string;
  readonly failureMessages: readonly string[];
  readonly location?: { readonly line: number; readonly column: number };
}

/** a Vitest JSON report reduced to each file's repository-relative name and its rows */
export interface LocationReport {
  readonly testResults: readonly { readonly name: string; readonly assertionResults: readonly LocationRow[] }[];
}

interface RawReport {
  testResults: { name: string; assertionResults: (LocationRow & Record<string, unknown>)[] }[];
}

// the reporter's own report, kept in memory rather than written to a file or printed
class CapturedJsonReporter extends JsonReporter {
  captured: string | undefined;

  override writeReport(report: string): Promise<void> {
    this.captured = report;
    return Promise.resolve();
  }
}

function reduce(report: RawReport): LocationReport {
  const testResults = report.testResults.map(({ name, assertionResults }) => ({
    name: filePath(name).file,
    assertionResults: assertionResults.map(({ ancestorTitles, fullName, status, title, failureMessages, location }) => ({
      ancestorTitles, fullName, status, title, failureMessages, ...(location == null ? {} : { location }),
    })),
  }));
  return { testResults: testResults.sort((left, right) => left.name < right.name ? -1 : Number(left.name > right.name)) };
}

/** collect and run the location fixtures under their own configuration, and return their reduced report */
export async function collectLocationReport(): Promise<LocationReport> {
  const reporter = new CapturedJsonReporter({});
  const vitest = await startVitest("test", [], {
    config: false, root: join(packageRoot, LOCATION_FIXTURES), include: ["*.test.ts"], includeTaskLocation: true,
    allowOnly: true, watch: false, reporters: [reporter], pool: "threads", maxWorkers: 1,
  });
  await vitest.close();
  if (reporter.captured === undefined) throw new Error("Vitest wrote no JSON report for the location fixtures.");
  return reduce(JSON.parse(reporter.captured) as RawReport);
}

/** read the checked-in location report */
export async function readLocationReport(): Promise<LocationReport> {
  return JSON.parse(await readFile(reportFile, "utf8")) as LocationReport;
}

if (await isMainModule(import.meta, process.argv[1])) {
  await writeFile(reportFile, `${JSON.stringify(await collectLocationReport(), null, 2)}\n`);
}
