/** Read Vitest JSON reports and retain the cases observed on each platform and attempt. */

import { z } from "zod";

const packagePrefix = "packages/arc-framework/";
const assertion = z.object({
  fullName: z.string(),
  status: z.enum(["passed", "failed", "skipped", "pending", "todo"]),
  failureMessages: z.array(z.string()).nullable(),
});
const report = z.object({
  testResults: z.array(z.object({
    name: z.string(),
    status: z.enum(["passed", "failed"]),
    message: z.string(),
    assertionResults: z.array(assertion),
  })),
});

export type Platform = "Windows" | "macOS";
export type ReportKind = "dispatch" | "nightly";

/** The job and attempt identified by a report artifact's name. */
export interface ReportArtifact {
  name: string;
  os: Platform;
  shard: string;
  attempt: number;
  fileName: string;
}

/** Identify the supported report artifacts and the JSON file each contains. */
export function reportArtifact(name: string, kind: ReportKind): ReportArtifact | undefined {
  const pattern = kind === "dispatch"
    ? /^portability-files-report-(Windows|macOS)-(\d+)-([1-9]\d*)$/u
    : /^full-portability-report-(Windows|macOS)-(\d+|timing)-([1-9]\d*)$/u;
  const match = pattern.exec(name);
  const os = match?.[1];
  const shard = match?.[2];
  const attempt = Number(match?.[3]);
  if ((os !== "Windows" && os !== "macOS") || shard === undefined || !Number.isSafeInteger(attempt)) return undefined;
  const nightlyFile = shard === "timing" ? "full-portability-timing-report.json" : "full-portability-report.json";
  return { name, os, shard, attempt, fileName: kind === "dispatch" ? "portability-files-report.json" : nightlyFile };
}

interface Occurrence {
  artifact: ReportArtifact;
  status: z.infer<typeof assertion>["status"];
  failures: string[];
  timeout: boolean;
}

export interface ReportCase {
  os: Platform;
  file: string;
  fullName: string;
  occurrences: Occurrence[];
}

export interface FileFailure {
  os: Platform;
  file: string;
  messages: Set<string>;
}

export interface ReportIndex {
  cases: Map<string, ReportCase>;
  fileFailures: Map<string, FileFailure>;
  /** Names of the report artifacts that recorded a failed file. */
  failedReports: Set<string>;
}

/** Build a key from the report case's platform, path, and full test name. */
export function caseKey({ os, file, fullName }: ReportCase): string {
  return JSON.stringify([os, file, fullName]);
}

/** normalize a Vitest report path to the repository-relative package path and runner root */
export function filePath(name: string): { file: string; root: string } {
  const path = name.replaceAll("\\", "/");
  const index = path.startsWith(packagePrefix) ? 0 : path.lastIndexOf(`/${packagePrefix}`) + 1;
  if (!path.startsWith(packagePrefix, index)) throw new Error(`Report path is outside ${packagePrefix} (${name}).`);
  return { file: path.slice(index), root: path.slice(0, index) };
}

function messageBeforeStack(failure: string, root: string): string {
  const message = (failure.split(/\r?\n[\t ]+at /u, 1)[0] ?? "").replaceAll("\r\n", "\n");
  if (root === "") return message;
  const escapedRoot = root.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replaceAll("/", "[/\\\\]");
  const runnerPath = new RegExp(`(?:file://(?:/(?=[A-Za-z]:))?)?${escapedRoot}([^\\s"'<>|]*)`, "gu");
  return message.replace(runnerPath, (_, relative: string) => relative.replaceAll("\\", "/"));
}

// a test helper's own limit rejects with this error, named at the head of its stack or of a wrapped rejection
const timeLimitError = /(?:^|\n)\s*(?:\[cause\]: |Caused by: )?TestTimeLimitError\b|promise rejected "TestTimeLimitError\b/u;

function recordCase(index: ReportIndex, artifact: ReportArtifact, name: ReturnType<typeof filePath>, test: z.infer<typeof assertion>): void {
  const entry: ReportCase = { os: artifact.os, file: name.file, fullName: test.fullName, occurrences: [] };
  const key = caseKey(entry);
  const group = index.cases.get(key) ?? entry;
  const messages = test.failureMessages ?? [];
  const failures = messages.map(message => messageBeforeStack(message, name.root));
  const timeout = messages.some(message => /timed out/iu.test(message) || timeLimitError.test(message))
    || failures.some(message => /^(?:Error: )?STACK_TRACE_ERROR$/u.test(message.trim()));
  group.occurrences.push({ artifact, status: test.status, failures, timeout });
  index.cases.set(key, group);
}

/** Parse reports for one run, keeping every repeated case and every file-level failure. */
export function indexReports(artifacts: readonly ReportArtifact[], reports: ReadonlyMap<string, string>): ReportIndex {
  const index: ReportIndex = { cases: new Map(), fileFailures: new Map(), failedReports: new Set() };
  for (const artifact of artifacts) {
    const content = reports.get(artifact.name);
    if (content === undefined) throw new Error(`Missing downloaded report ${artifact.name}.`);
    const files = parseReport(content, artifact.name).testResults;
    for (const file of files) {
      const name = filePath(file.name);
      for (const test of file.assertionResults) recordCase(index, artifact, name, test);
      if (file.status === "failed") index.failedReports.add(artifact.name);
      if (file.status !== "failed" || file.assertionResults.some(test => test.status === "failed")) continue;
      const key = JSON.stringify([artifact.os, name.file]);
      const entry = index.fileFailures.get(key) ?? { os: artifact.os, file: name.file, messages: new Set<string>() };
      entry.messages.add(file.message);
      index.fileFailures.set(key, entry);
    }
  }
  return index;
}

function parseReport(content: string, name: string): z.infer<typeof report> {
  try {
    const value: unknown = JSON.parse(content);
    return report.parse(value);
  } catch (error) {
    throw new Error(`Invalid Vitest JSON report in ${name}. ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}
