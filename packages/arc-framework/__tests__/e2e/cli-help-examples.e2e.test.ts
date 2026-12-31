/** Initial workflow examples and their contextual assumptions through the built CLI. */

import { describe, expect, it } from "vitest";

import { runCli } from "../helpers/run-cli.js";

const pages = [
  { path: ["start"], examples: ["arc start my-work", "arc start fresh-work --new", "arc start my-work --here"], notes: ["planned target", "new target"] },
  { path: ["status"], examples: ["arc status my-work --json", "arc status --project", "arc status --session-init --json"], notes: ["mutually exclusive", "--conflicts"] },
  { path: ["view"], examples: ["arc view tasks --current", "arc view spec --for my-work"], notes: ["for a person", "existing design unit", "session-notes displays the design unit's meta", "projected file in this checkout"] },
  { path: ["errand", "open"], examples: ["arc errand open my-fix", "arc errand open my-fix --from-inbox personal:1a2b3c4d", "arc errand open my-fix --isolate"], notes: ["existing personal inbox entry", "Get an entry ID from arc inbox personal or arc inbox project",
    "Start only while the entry is at this listed version", "Start only while the entry is still the queue's current offer"] },
  { path: ["route"], examples: ["arc route 1a2b3c4d --from personal --expected-version <v> --to project", "arc route --file moves.json", "arc route --to project --template"], notes: ["schemaVersion", "adds no new entry"] },
  { path: ["entry", "edit"], examples: ["arc entry edit 1a2b3c4d --in project --expected-version <v> --kind Fix", "arc entry edit --file edits.json --json"], notes: ["left as it is, with the version found", "schemaVersion"] },
  { path: ["entry", "split"], examples: ["arc entry split 1a2b3c4d --in project --expected-version <v> --file parts.md"], notes: ["All of them land, or none does"] },
  { path: ["entry", "remove"], examples: ["arc entry remove 1a2b3c4d --from personal --expected-version <v>", "--as declined --reason", "arc entry remove --file removals.json --json"], notes: ["--kept and --kept-version", "All entries come from one list", "one in your personal inbox that waits in your Errand queue"] },
  { path: ["entry", "removals"], examples: ["arc entry removals 1a2b3c4d", "arc entry removals --since 2026-01-01"], notes: ["your own personal inbox", "deleted by hand"] },
  { path: ["direction"], examples: ["arc direction", "arc direction --personal", "arc direction --json"], notes: ["A Flag: line says what is wrong", "arc status --project opens with the same order", "30 days old"] },
  { path: ["direction", "check"], examples: ["arc direction check old-name", "arc direction check old-name --personal", "arc direction check old-name --json"], notes: ["The name need not stand on an entry", "only when the records give exactly one answer", "It changes nothing itself"] },
  { path: ["direction", "history"], examples: ["arc direction history", "arc direction history 1a2b3c4d", "arc direction history --personal", "arc direction history --json"], notes: ["Each change stands once, under the person who made it", "both show as moved"] },
  { path: ["direction", "confirm"], examples: ["arc direction confirm --expected-version <v>", "arc direction confirm --personal --expected-version <v>"], notes: ["only for the order that the person saw", "changes nothing else"] },
  { path: ["direction", "tidy"], examples: ["arc direction tidy", "arc direction tidy --json"], notes: ["every design unit it names has shipped", "An outcome never leaves this way", "in doubt", "Nobody else's order is read"] },
  { path: ["errand", "next"], examples: ["arc errand next --json"], notes: ["without opening it"] },
  { path: ["sync"], examples: ["arc sync --dry-run", "arc sync"], notes: ["Pull and publish ARC state", "planned store and branch actions"] },
  { path: ["review", "resolve"], examples: ["arc review resolve --schema", "arc review resolve request.json", "cat request.json | arc review resolve -"], notes: ["valid request", "actual review target"] },
  { path: ["review", "hosted", "request"], examples: ["arc review hosted request --schema", "arc review hosted request request.json"], notes: ["valid request", "emitted action unchanged", "arc review hosted await -"] },
  { path: ["release", "commit"], examples: ["arc release commit -F message.txt"], notes: ["valid commit-message file", "required approval", "forward Git arguments"] },
];

describe("workflow help examples", () => {
  it.each(pages)("documents $path examples and assumptions", async ({ path, examples, notes }) => {
    const result = await runCli([...path, "--help"]);
    expect(result.exitCode).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toContain("Examples:");
    const text = result.stdout.replace(/\s+/gu, " ");
    const exampleText = (result.stdout.split("Examples:\n")[1]?.split(/\n\S/u)[0] ?? "").replace(/\s+/gu, " ");
    let offset = 0;
    for (const example of examples) {
      const position = exampleText.indexOf(example, offset);
      expect(position, example).toBeGreaterThanOrEqual(offset);
      offset = position + example.length;
    }
    expect(result.stdout.split("\n").every((line) => line.length <= 80)).toBe(true);
    for (const note of notes) expect(text).toContain(note);
    expect(result.stdout.indexOf("Examples:")).toBeLessThan(result.stdout.indexOf("Options:"));
  });

  it("states checkout and release commit effects before the example invocations", async () => {
    const start = await runCli(["start", "--help"]);
    const purpose = start.stdout.slice(0, start.stdout.indexOf("Examples:")).replace(/\s+/gu, " ");
    expect(purpose).toContain("isolated worktree");
    expect(purpose).toContain("detached HEAD");
    expect(purpose).toContain("Start a design unit in the ref store");
    const commit = await runCli(["release", "commit", "--help"]);
    const commitPurpose = commit.stdout.slice(0, commit.stdout.indexOf("Examples:")).replace(/\s+/gu, " ");
    expect(commitPurpose).toContain("validation");
    expect(commitPurpose).toContain("required approval");
  });
});
