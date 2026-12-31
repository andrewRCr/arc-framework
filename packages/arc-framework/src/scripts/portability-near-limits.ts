/** publish passing cases that approached their effective Vitest limits */

import { appendFileSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { isMainModule } from "../lib/main-module.mjs";
import { filePath } from "../lib/portability-verdict/reports.js";
import { TEST_COST_VITEST_TIMEOUT_META } from "../lib/test-cost/metrics.js";
import { derivationArtifact, type DerivationArtifact, type DerivationPlatform } from "../lib/time-limit-derivation/artifacts.js";
import { readTableFile, TABLE_FILE } from "../lib/time-limit-derivation/table-file.js";

/** the shard counts in the nightly matrix, each followed by its platform's timing report */
export const NIGHTLY_SHARD_COUNTS = { Windows: 14, macOS: 9, Linux: 6 } as const;
const platforms = Object.keys(NIGHTLY_SHARD_COUNTS) as DerivationPlatform[];

const reportSchema = z.object({
  testResults: z.array(z.object({
    name: z.string(),
    assertionResults: z.array(z.object({
      fullName: z.string(), status: z.enum(["passed", "failed", "skipped", "pending", "todo"]),
      duration: z.number().optional().catch(undefined),
      meta: z.object({ [TEST_COST_VITEST_TIMEOUT_META]: z.number().positive().optional() }).nullish(),
    })),
  })),
});

interface NearLimitCase {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly fullName: string;
  readonly durationMs: number;
  readonly limitMs: number;
}

interface ReportOptions {
  readonly reportsDirectory: string;
  readonly outputDirectory: string;
  readonly tablePath: string;
  readonly summaryPath: string | undefined;
  readonly attempt: number;
}

// a fractional duration can fall right on the threshold, so keep the report's duration before fit rounding
function readCases(content: string, platform: DerivationPlatform, share: number | null): NearLimitCase[] {
  const { testResults } = reportSchema.parse(JSON.parse(content) as unknown);
  if (share === null) return [];
  const shareBasisPoints = Math.round(share * 10_000);
  return testResults.flatMap(({ name, assertionResults }) => {
    if (assertionResults.length === 0) return [];
    const { file } = filePath(name);
    return assertionResults.flatMap(({ fullName, status, duration, meta }) => {
      const limitMs = meta?.[TEST_COST_VITEST_TIMEOUT_META];
      if (status !== "passed" || duration === undefined || limitMs === undefined) return [];
      if (duration <= limitMs * shareBasisPoints / 10_000) return [];
      return [{ platform, file, fullName, durationMs: duration, limitMs }];
    });
  });
}

interface PlatformReport {
  readonly platform: DerivationPlatform;
  readonly nearLimitShare: number | null;
  readonly reportsRead: string[];
  readonly cases: NearLimitCase[];
  readonly unreadReports: { archive: string; status: "missing" | "unreadable" }[];
}

function jobKey({ platform, shard }: DerivationArtifact): string {
  return `${platform}-${shard}`;
}

// a rerun attempt reruns only some jobs, so each job's newest report up to the attempt stands for it, and a job with
// none is read under this attempt's name to record it missing
function reportArchives(directory: string, attempt: number): DerivationArtifact[] {
  const expected = platforms.flatMap(platform => {
    const shards = Array.from({ length: NIGHTLY_SHARD_COUNTS[platform] }, (_, index) => index + 1);
    return [...shards, "timing"].flatMap(shard => derivationArtifact(`full-portability-report-${platform}-${shard}-${attempt}`) ?? []);
  });
  const newest = new Map<string, DerivationArtifact>();
  try {
    for (const name of readdirSync(directory).sort()) {
      const archive = derivationArtifact(name);
      if (archive === undefined || archive.attempt > attempt) continue;
      if ((newest.get(jobKey(archive))?.attempt ?? 0) < archive.attempt) newest.set(jobKey(archive), archive);
    }
  } catch {
    // opening the expected paths still records missing or unreadable reports individually
  }
  const inventory = new Set(expected.map(jobKey));
  const extra = [...newest].flatMap(([job, archive]) => inventory.has(job) ? [] : [archive]);
  return [...expected.map(archive => newest.get(jobKey(archive)) ?? archive), ...extra];
}

function readPlatform(reportsDirectory: string, platform: DerivationPlatform, nearLimitShare: number | null,
  archives: readonly DerivationArtifact[]): PlatformReport {
  const result: PlatformReport = { platform, nearLimitShare, reportsRead: [], cases: [], unreadReports: [] };
  for (const { name, fileName } of archives) {
    try {
      const content = readFileSync(join(reportsDirectory, name, fileName), "utf8");
      for (const entry of readCases(content, platform, nearLimitShare)) result.cases.push(entry);
      result.reportsRead.push(name);
    } catch (error) {
      const missing = error instanceof Error && "code" in error && error.code === "ENOENT";
      result.unreadReports.push({ archive: name, status: missing ? "missing" : "unreadable" });
    }
  }
  return result;
}

function summarySection({ platform, reportsRead, unreadReports, cases }: PlatformReport): string[] {
  return [
    `### ${platform}`, "",
    reportsRead.length === 0 ? "No reports read." : `Reports read: ${reportsRead.length}.`,
    `Near-limit cases: ${cases.length}.`, "",
    ...unreadReports.map(({ archive, status }) => `- ${status === "missing" ? "Missing" : "Unreadable"} report: ${archive}`), "",
  ];
}

function asCode(text: string): string {
  const escaped = text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")
    .replaceAll("\r", "\\r").replaceAll("\n", "\\n");
  return `<code>${escaped}</code>`;
}

function formatSummary(results: readonly PlatformReport[], share: number | null): string {
  const setting = share === null ? "The near-limit share is not set." : `Near-limit share: ${share}.`;
  const lines = ["## Near-limit cases", "", setting, "", ...results.flatMap(summarySection)];
  const notice = "The full case list is in the JSON artifact.";
  let bytes = Buffer.byteLength([...lines, "", notice, ""].join("\n"));
  for (const { platform, cases } of results) {
    for (const { file, fullName, durationMs, limitMs } of cases) {
      const line = `- ${platform} · ${asCode(file)} · ${asCode(fullName)} (${durationMs} / ${limitMs} ms)`;
      bytes += Buffer.byteLength(line) + 1;
      if (bytes > 1_048_576) return [...lines, "", notice, ""].join("\n");
      lines.push(line);
    }
  }
  return lines.join("\n") + "\n";
}

/** write near-limit JSON and append a Markdown summary of the listed cases */
export function writeNearLimitReports({ reportsDirectory, outputDirectory, tablePath, summaryPath, attempt }: ReportOptions): void {
  const table = readTableFile(readFileSync(tablePath, "utf8"), tablePath);
  const share = table.settings.nearLimitShare ?? null;
  const archives = reportArchives(reportsDirectory, attempt);
  const results = platforms.map(platform =>
    readPlatform(reportsDirectory, platform, share, archives.filter(archive => archive.platform === platform)));
  mkdirSync(outputDirectory, { recursive: true });
  for (const result of results) {
    writeFileSync(join(outputDirectory, `${result.platform}.json`), JSON.stringify(result, null, 2) + "\n");
  }
  if (summaryPath !== undefined) appendFileSync(summaryPath, formatSummary(results, share));
}

if (await isMainModule(import.meta, process.argv[1])) {
  const [reportsDirectory, outputDirectory, attemptArg, ...extra] = process.argv.slice(2);
  const attempt = Number(attemptArg);
  if (!reportsDirectory || !outputDirectory || !/^[1-9]\d*$/u.test(attemptArg ?? "") || !Number.isSafeInteger(attempt) || extra.length > 0) {
    process.stderr.write("Usage: npm run -s portability:near-limits -- <reports-directory> <output-directory> <attempt>\n");
    process.exitCode = 2;
  } else {
    writeNearLimitReports({ reportsDirectory, outputDirectory, attempt,
      tablePath: join("packages/arc-framework", TABLE_FILE), summaryPath: process.env.GITHUB_STEP_SUMMARY });
  }
}
