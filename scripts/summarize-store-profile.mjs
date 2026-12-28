/** Summarize store case profiles from all report shards downloaded for one named-file run. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const reportName = "portability-files-report.json";
const storeFile = /^store-ref-(follow|withdraw|projection|conformance|separate|remote|cohort)(?:-.*)?\.test\.ts$/u;
const platformNames = new Map([["win32", "Windows"], ["darwin", "macOS"], ["linux", "Linux"]]);
const metrics = ["Cases", "Total ms", "Setup ms", "Behavior ms", "Setup Git", "Behavior Git"];

function* reportPaths(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) yield* reportPaths(path);
    else if (entry.isFile() && entry.name === reportName) yield path;
  }
}

function nonnegative(value) {
  return Number.isFinite(value) && value >= 0;
}

function readCase(test, location) {
  const profile = test.meta?.storeProfile;
  if (!profile) throw new Error(`Missing storeProfile in ${location} — ${test.fullName}`);
  const { platform, setupMs, behaviorMs, setupGitStarts, behaviorGitStarts,
    suiteSetupMs = 0, suiteSetupGitStarts = 0 } = profile;
  if (typeof platform !== "string" ||
      ![setupMs, behaviorMs, suiteSetupMs].every(nonnegative) ||
      ![setupGitStarts, behaviorGitStarts, suiteSetupGitStarts].every(n => nonnegative(n) && Number.isSafeInteger(n)) ||
      Math.abs(setupMs + behaviorMs - (test.duration ?? 0)) > 3) {
    throw new Error(`Invalid storeProfile in ${location} — ${test.fullName}`);
  }
  return { platform, values: [
    test.duration === undefined ? 0 : 1,
    setupMs + behaviorMs + suiteSetupMs, setupMs + suiteSetupMs, behaviorMs,
    setupGitStarts + suiteSetupGitStarts, behaviorGitStarts,
  ] };
}

function totals(rows) {
  return metrics.map((_, column) => rows.reduce((sum, row) => sum + row[column], 0));
}

function addReport(groups, path) {
  const report = JSON.parse(readFileSync(path, "utf8"));
  if (!Array.isArray(report.testResults)) throw new Error(`Expected Vitest testResults in ${path}`);
  const unfinished = new Set(report.unfinishedFiles ?? []);
  if (unfinished.size > 0) console.error(`${path} lists ${unfinished.size} unfinished file(s). Totals cover finished files.`);
  for (const file of report.testResults) {
    const name = file.name.split(/[\\/]/u).at(-1);
    const family = storeFile.exec(name)?.[1];
    if (!family || unfinished.has(file.name) || file.assertionResults.length === 0) continue;
    const cases = file.assertionResults.map(test => readCase(test, `${path} (${name})`));
    const platform = cases[0].platform;
    if (cases.some(row => row.platform !== platform)) throw new Error(`Mixed platforms in ${path} (${name})`);
    if (!groups.has(platform)) groups.set(platform, new Map());
    const families = groups.get(platform);
    if (!families.has(family)) families.set(family, new Map());
    const files = families.get(family);
    if (files.has(name)) throw new Error(`Duplicate ${platform} file ${name}. Use reports from one run attempt.`);
    files.set(name, totals(cases.map(row => row.values)));
  }
}

function printTotals(groups) {
  console.log("Cases are executed rows. Suite hook costs are included in setup. Percentages show each file's share of its family.");
  for (const [platform, families] of [...groups].sort()) {
    console.log(`\n${platformNames.get(platform) ?? platform}`);
    console.log(["Family / file", ...metrics].join(" | "));
    for (const [family, files] of [...families].sort()) {
      const familyTotals = totals([...files.values()]);
      printRow(family, familyTotals);
      for (const [name, values] of [...files].sort()) printRow(`  ${name}`, values, familyTotals);
    }
  }
}

function printRow(name, values, familyTotals) {
  const columns = values.map((value, i) => {
    const formatted = i >= 1 && i <= 3 ? value.toFixed(2) : String(value);
    if (!familyTotals) return formatted;
    const total = familyTotals[i];
    return total === 0 ? `${formatted} (—)` : `${formatted} (${(100 * value / total).toFixed(1)}%)`;
  });
  console.log([name, ...columns].join(" | "));
}

try {
  const [directory, ...extra] = process.argv.slice(2);
  if (!directory || extra.length > 0) throw new Error("Usage: node scripts/summarize-store-profile.mjs <reports-directory>");
  const groups = new Map();
  for (const path of reportPaths(directory)) addReport(groups, path);
  if (groups.size === 0) throw new Error(`No finished store profiles found in ${directory}`);
  printTotals(groups);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
