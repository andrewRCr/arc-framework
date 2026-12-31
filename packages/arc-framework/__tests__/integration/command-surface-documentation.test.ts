/**
 * Reference material and live corrective actions name registered commands.
 *
 * Every side is derived — documented invocations from the quick-reference copies, emitted
 * invocations from the source literals commands hand back to their caller, live paths from the
 * Commander source scan.
 */

import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { beforeAll, describe, expect, it } from "vitest";
import ts from "typescript";

import { loadRepositoryCommandInputSnapshot } from "../../src/lib/command-input/repository-inventory.js";
import { createStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { createStoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { guidanceMarkdownFiles } from "../helpers/guidance-markdown.js";
import { ReviewCommandModeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { reviewRequestRetryArgv } from "../../src/scripts/review-gate/runtime/project-identity-remedy.js";

const REPOSITORY_SCAN_TIMEOUT_MS = 30_000;

const root = resolve(import.meta.dirname, "../../../..");
const sourceRoot = resolve(root, "packages/arc-framework/src");

const REFERENCES = [
  { label: "project", path: resolve(root, ".arc/reference/QUICK-REFERENCE.md") },
  { label: "package", path: resolve(root, "packages/arc-framework/arc/reference/QUICK-REFERENCE.template.md") },
] as const;

// Dormant in-repo arms still emit these commands. Remove each entry with its arm.
const DORMANT_EMITTED_COMMANDS = [
  "handlers/lifecycle.ts:1538: arc user close",
  "lib/user-surface-migration.ts:111: arc user status",
  "lib/work-unit/lifecycle-executor.ts:778: arc user close",
  "lib/work-unit/verbs/archive.ts:255: arc user close",
];

// A flag on the project's order names these before they are registered. Remove each entry with its command's registration.
const AWAITED_EMITTED_COMMANDS = [
  "lib/direction/flags.ts:31: arc direction check",
  "lib/direction/flags.ts:34: arc direction tidy",
];

const BOUNDARY_ACTION_SOURCE = "scripts/review-gate/policy/integration-boundary-locus-shared.ts";
const SAVED_ACTION_COMPARISONS: Readonly<Record<string, string>> = {
  // This comparison reads the resolver command as stored in a publication boundary.
  [BOUNDARY_ACTION_SOURCE]: 'const resolvesFrontline = action.command === "arc review frontline resolve -";',
};

function referenceSection(content: string, heading: string): string {
  return content.split(/^#{2,3} /mu).find((part) => part.startsWith(`${heading}\n`)) ?? "";
}

function invocationComment(content: string, command: string): string {
  const index = content.indexOf(`\n${command} `);
  if (index === -1) return "";
  return content.slice(0, index).match(/(?:^|\n)((?:# [^\n]*\n)*# [^\n]*)$/u)?.[1] ?? "";
}

/** One documented invocation and the command path its leading words name. */
interface DocumentedInvocation {
  readonly line: string;
  readonly words: readonly string[];
}

/**
 * Collect the `arc …` invocations a reference document publishes.
 *
 * Only the leading bare words are kept — the first operand, option, or alternation ends the command
 * path, so `arc errand open <slug> --intent <text>` contributes `errand open`.
 */
function documentedInvocations(content: string): DocumentedInvocation[] {
  const invocations: DocumentedInvocation[] = [];
  for (const raw of content.split("\n")) {
    const line = raw.trim();
    if (!line.startsWith("arc ")) continue;
    const words: string[] = [];
    for (const token of line.slice("arc ".length).split(/\s+/u)) {
      if (!/^[a-z][a-z0-9-]*$/u.test(token)) break;
      words.push(token);
    }
    if (words.length > 0) invocations.push({ line, words });
  }
  return invocations;
}

/**
 * Collect the `arc …` invocations a source file hands back to its caller.
 *
 * A locus, refusal, or next-action emits its corrective command as a string literal, so the leading
 * bare words of every such literal name a command path the CLI must register. Two derived filters
 * keep prose out: comment lines are dropped, and the path must close the literal or run into an
 * option, an interpolation, or an operand — which a sentence carrying a command name never does.
 */
function emittedInvocations(sourceText: string): (DocumentedInvocation & { lineNumber: number })[] {
  const code = sourceText.replace(/^[^\S\r\n]*(?:\/\/|\/\*|\*)[^\r\n]*/gmu, (line) => " ".repeat(line.length));
  const invocations: ReturnType<typeof emittedInvocations> = [];
  const source = ts.createSourceFile("commands.ts", sourceText, ts.ScriptTarget.Latest, true);
  const pattern = /[`'"]arc ((?:[a-z][a-z0-9-]*)(?: [a-z][a-z0-9-]*)*)(?=[`'"]| (?:-|\$\{|<|\[|\{))/gu;
  for (const match of code.matchAll(pattern)) {
    const words = match[1]?.split(" ") ?? [];
    if (words.length > 0) invocations.push({ line: `arc ${match[1] ?? ""}`, words,
      lineNumber: source.getLineAndCharacterOfPosition(match.index).line + 1 });
  }
  const visit = (node: ts.Node): void => {
    if (ts.isArrayLiteralExpression(node)) {
      const first = node.elements[0];
      if (first !== undefined && ts.isStringLiteralLike(first) && first.text === "arc") {
        const words: string[] = [];
        for (const element of node.elements.slice(1)) {
          if (!ts.isStringLiteralLike(element) || !/^[a-z][a-z0-9-]*$/u.test(element.text)) break;
          words.push(element.text);
        }
        if (words.length > 0) invocations.push({ line: `arc ${words.join(" ")}`, words,
          lineNumber: source.getLineAndCharacterOfPosition(first.getStart(source)).line + 1 });
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return invocations;
}

/** One executable invocation a guidance document publishes, with the options it passes. */
interface GuidanceInvocation extends DocumentedInvocation {
  readonly options: readonly string[];
}

/**
 * Collect the `arc …` invocations a guidance document tells an operator to run.
 *
 * Shell continuations are joined first, so an option carried on its own line still belongs to the
 * command that opened the block — the shape a line-oriented sweep cannot see. Command substitutions
 * are then excised rather than split on, so a `$(gh … --json …)` cannot lend its options to the
 * `arc` command around it and cannot hide the outer command's own options behind it either.
 */
function guidanceInvocations(content: string): GuidanceInvocation[] {
  const logical: string[] = [];
  let pending: string | null = null;
  for (const raw of content.split("\n")) {
    const line = raw.trimEnd();
    pending = pending === null ? line : `${pending} ${line.trim()}`;
    if (pending.endsWith("\\")) {
      pending = pending.slice(0, -1);
      continue;
    }
    logical.push(pending);
    pending = null;
  }
  if (pending !== null) logical.push(pending);

  const invocations: GuidanceInvocation[] = [];
  for (const line of logical) {
    let bare = line;
    for (let previous = ""; bare !== previous;) {
      previous = bare;
      bare = bare.replace(/\$\([^()]*\)/gu, "");
    }
    for (const segment of bare.split(/\||&&|;/u)) {
      const match = /\barc ((?:[a-z][a-z0-9-]*)(?: [a-z][a-z0-9-]*)*)/u.exec(segment);
      if (match === null) continue;
      const words = match[1]?.split(" ") ?? [];
      const options = segment
        .slice(match.index + match[0].length)
        .split(/\s+/u)
        .filter((token) => /^--[a-z][a-z0-9-]*$/u.test(token));
      if (words.length > 0) invocations.push({ line: line.trim(), words, options });
    }
  }
  return invocations;
}

/** Resolve a documented invocation to the registered command it names. */
function resolveCommandPath(
  words: readonly string[],
  registered: ReadonlySet<string>,
  operandCommands: ReadonlySet<string> = new Set(),
): string | null {
  const path = words.join(" ");
  if (registered.has(path)) return path;
  for (let length = words.length - 1; length > 0; length -= 1) {
    const prefix = words.slice(0, length).join(" ");
    if (registered.has(prefix) && operandCommands.has(prefix)) return prefix;
  }
  return null;
}

function unregisteredEmittedCommands(
  file: string,
  invocations: ReturnType<typeof emittedInvocations>,
  sourceText: string,
  registered: ReadonlySet<string>,
  operandCommands: ReadonlySet<string> = new Set(),
): string[] {
  const comparison = SAVED_ACTION_COMPARISONS[file];
  const lines = comparison === undefined ? [] : sourceText.split("\n");
  return invocations
    .filter((invocation) => resolveCommandPath(invocation.words, registered, operandCommands) === null)
    .filter(({ lineNumber }) => comparison === undefined || lines[lineNumber - 1]?.trim() !== comparison)
    .map((invocation) => `${file}:${invocation.lineNumber}: ${invocation.line}`);
}

describe("documented command surface", () => {
  let registered!: ReadonlySet<string>;
  let operandCommands!: ReadonlySet<string>;
  let declaresJson!: ReadonlySet<string>;
  let sourceFiles!: Readonly<Record<string, string>>;
  let operands!: ReadonlyMap<string, readonly { name: string; required: boolean }[]>;

  beforeAll(async () => {
    const snapshot = await loadRepositoryCommandInputSnapshot(sourceRoot);
    operands = new Map(snapshot.source.commands.map((command) => [command.path, command.operands]));
    operandCommands = new Set(snapshot.source.commands.filter((command) => command.operands.length > 0)
      .map((command) => command.path));
    sourceFiles = snapshot.sourceFiles;
    const paths = new Set<string>();
    for (const command of snapshot.source.commands) {
      paths.add(command.path);
      const segments = command.path.split(" ");
      for (let length = 1; length < segments.length; length += 1) {
        paths.add(segments.slice(0, length).join(" "));
      }
      for (const alias of command.aliases) {
        paths.add([...segments.slice(0, -1), alias].join(" "));
      }
    }
    registered = paths;
    declaresJson = new Set(snapshot.source.commands
      .filter((command) => command.options.some((option) => option.flags.split(/[ ,|]+/u).includes("--json")))
      .map((command) => command.path));
  }, REPOSITORY_SCAN_TIMEOUT_MS);

  it.each(REFERENCES)("publishes only registered commands in the $label quick reference", async ({ path }) => {
    const invocations = documentedInvocations(await readFile(path, "utf8"));
    expect(invocations.length).toBeGreaterThan(0);

    const unregistered = invocations
      .filter((invocation) => resolveCommandPath(invocation.words, registered, operandCommands) === null)
      .map((invocation) => invocation.line);

    expect(unregistered).toEqual([]);
  });

  it.each(REFERENCES)("keeps the cutover importer out of the $label portability examples", async ({ path }) => {
    const content = await readFile(path, "utf8");
    const examples = documentedInvocations(referenceSection(content, "Session State Portability"));
    expect(examples.map(({ line }) => line)).toContain("arc save");
    const imports = examples
      .filter(({ words, line }) => words.join(" ") === "store migrate" && line.split(/\s+/u).includes("--import"))
      .map(({ line }) => line);
    expect(imports).toEqual([]);
  });

  it.each(REFERENCES)("keeps obsolete notes policy out of the $label store guidance", async ({ path }) => {
    const content = await readFile(path, "utf8");
    const portability = referenceSection(content, "Session State Portability");
    expect(portability).toMatch(/`arc sync` asks before it first publishes them/u);
    const remoteAccess = referenceSection(content, "Command Prerequisites and Remote Access");
    expect(remoteAccess).toContain("passive code-head evidence");
    expect(`${remoteAccess}\n${portability}`).not.toMatch(/\[Session Operations\s+Strategy\]|\]\[session-ops\]/iu);
  });

  it.each(REFERENCES)("describes both release targets and checkout effects in the $label reference", async ({ path }) => {
    const content = await readFile(path, "utf8");
    const guidance = invocationComment(content, "arc locus release");
    expect(guidance).toMatch(/current checkout[^\n]*without[^\n]*slug|without[^\n]*slug[^\n]*current checkout/iu);
    expect(guidance).toMatch(/named[^\n]*holding checkout|slug[^\n]*holding checkout/iu);
    expect(guidance).toMatch(/removes?[^\n]*spawned[^\n]*worktree/iu);
    expect(guidance).toMatch(/clears?[^\n]*marker[^\n]*anchored/iu);
  });

  it.each(REFERENCES)("describes projection-first artifact rendering in the $label reference", async ({ path }) => {
    const content = await readFile(path, "utf8");
    const view = referenceSection(content, "Artifact Viewing").split("`--for <slug|uid>`")[1];
    expect(view).toMatch(/renders?[^.]*projected file[^.]*local edits/iu);
    expect(view).toMatch(/render[^.]*stored content[^.]*omit[^.]*`--path`[^.]*`--editor`|omit[^.]*`--path`[^.]*`--editor`[^.]*render[^.]*stored content/iu);
    expect(view, "a UID never opens a file").toMatch(/With a UID[^.]*stored content[^.]*`--path` and `--editor` refuse/u);
  });

  it("registers emitted corrective commands", () => {
    const scanned = Object.entries(sourceFiles)
      .map(([file, sourceText]) => ({ file, sourceText, invocations: emittedInvocations(sourceText) }));
    // The scan is derived, so an over-tight filter would pass by finding nothing. The Candidate
    // spine's own next actions are the fixed point that proves it still sees emitted commands.
    expect(scanned.flatMap(({ invocations }) => invocations.map(({ line }) => line)))
      .toEqual(expect.arrayContaining(["arc review pre-publication", "arc publish", "arc attest"]));

    const unregistered = scanned.flatMap(({ file, sourceText, invocations }) =>
      unregisteredEmittedCommands(file, invocations, sourceText, registered, operandCommands));

    expect(unregistered.sort()).toEqual([...DORMANT_EMITTED_COMMANDS, ...AWAITED_EMITTED_COMMANDS].sort());
  });

  it.each(ReviewCommandModeSchema.options)("retries %s through a registered command taking its request", (mode) => {
    const argv = reviewRequestRetryArgv(mode);
    if (argv === undefined) {
      expect(mode, "Only pre-publication takes its work unit rather than a request.").toBe("review-pre-publication");
      return;
    }
    expect(argv.slice(0, 2)).toEqual(["arc", "review"]);
    expect(argv.at(-1)).toBe("-");
    expect(operands.get(argv.slice(1, -1).join(" "))?.map(({ name, required }) => ({ name, required })))
      .toEqual([{ name: "input", required: false }]);
  });

  it("registers remote designation for the default operational backend, which keeps state off the branch", async () => {
    expect(registered.has("store remote")).toBe(true);
    const store = createStore(createDefaultStorePorts({ checkoutRoot: root }));
    expect(store.capabilities.stateOffBranch, "The default operational backend is the ref store.").toBe(true);
    expect(await createStoreSyncPort().pull()).toEqual({ status: "no-remote" });
  });

  it("reads the command path out of an interpolated emitted literal", () => {
    const emitted = emittedInvocations("const c = `arc review pre-publication ${workUnit}`;");

    expect(emitted.map((invocation) => invocation.words)).toEqual([["review", "pre-publication"]]);
  });

  it("reads a corrective command path out of structured argv", () => {
    const emitted = emittedInvocations('const remedy = { argv: ["arc", "review", "status"] };');

    expect(emitted.map((invocation) => invocation.words)).toEqual([["review", "status"]]);
  });

  it("rejects an unregistered structured argv command", () => {
    const [emitted] = emittedInvocations('const remedy = { argv: ["arc", "not-registered"] };');

    expect(resolveCommandPath(emitted?.words ?? [], new Set(["review", "status"]))).toBeNull();
  });

  it("accepts a saved resolver action comparison when its command is unregistered", () => {
    const comparison = 'const resolvesFrontline = action.command === "arc review frontline resolve -";';

    expect(unregisteredEmittedCommands(BOUNDARY_ACTION_SOURCE, emittedInvocations(comparison), comparison, new Set(["review"])))
      .toEqual([]);
  });

  it("rejects a retired resolver command emitted from the boundary module", () => {
    const remedy = 'const remedy = { command: "arc review frontline resolve -" };';

    expect(unregisteredEmittedCommands(BOUNDARY_ACTION_SOURCE, emittedInvocations(remedy), remedy, new Set(["review"])))
      .toEqual([`${BOUNDARY_ACTION_SOURCE}:1: arc review frontline resolve`]);
  });

  it("refuses a documented subcommand whose surviving parent group is all that registers", () => {
    const [documented] = documentedInvocations("arc errand open <slug> --intent <text> [--json]\n");

    expect(documented?.words).toEqual(["errand", "open"]);
    expect(resolveCommandPath(documented?.words ?? [], new Set(["errand", "errand close"]))).toBeNull();
    expect(resolveCommandPath(documented?.words ?? [], new Set(["errand", "errand open"]))).toBe("errand open");
  });

  it("accepts named operands in examples only when the registered command declares operands", () => {
    const paths = new Set(["start", "view", "review", "review resolve"]);
    const operands = new Set(["start", "view", "review resolve"]);
    expect(resolveCommandPath(["start", "my-work"], paths, operands)).toBe("start");
    expect(resolveCommandPath(["view", "tasks"], paths, operands)).toBe("view");
    expect(resolveCommandPath(["review", "resolve", "request"], paths, operands)).toBe("review resolve");
    expect(resolveCommandPath(["review", "missing"], paths, operands)).toBeNull();
    expect(resolveCommandPath(["missing", "my-work"], paths, operands)).toBeNull();
  });

  it("passes `--json` only to commands that declare it, across all guidance", async () => {
    expect(declaresJson.has("review changeset resolve")).toBe(false);
    expect(declaresJson.has("review resolve")).toBe(true);
    expect(declaresJson.has("status")).toBe(true);

    const scanned = await Promise.all((await guidanceMarkdownFiles(root)).map(async (file) => (
      { file, invocations: guidanceInvocations(await readFile(file, "utf8")) }
    )));

    // The scan is derived, so an over-tight filter would pass by finding nothing. A command that
    // genuinely keeps the flag is the fixed point that proves the scan still sees `--json`.
    const passingJson = scanned
      .flatMap(({ invocations }) => invocations)
      .filter((invocation) => invocation.options.includes("--json"));
    expect(passingJson.length).toBeGreaterThan(0);

    const retired = scanned.flatMap(({ file, invocations }) => invocations
      .filter((invocation) => invocation.options.includes("--json"))
      .filter((invocation) => {
        const path = resolveCommandPath(invocation.words, registered);
        return path !== null && !declaresJson.has(path);
      })
      .map((invocation) => `${file.slice(root.length + 1)}: ${invocation.line}`));

    expect(retired).toEqual([]);
  });

  it("carries a continued option back to the command that opened the block", () => {
    const block = [
      "arc review checks await \\",
      "  --head-sha <sha> \\",
      "  --json",
    ].join("\n");

    expect(guidanceInvocations(block)).toEqual([
      { line: "arc review checks await  --head-sha <sha>  --json", words: ["review", "checks", "await"], options: ["--head-sha", "--json"] },
    ]);
  });

  it("keeps a nested substitution's options out of the surrounding command", () => {
    const line = 'arc archive {name} --pr-url "$(gh pr view {name} --json url --jq .url)"';

    expect(guidanceInvocations(line)).toEqual([
      { line, words: ["archive"], options: ["--pr-url"] },
    ]);
  });

  it("keeps the outer command's own options from behind a substitution", () => {
    const line = 'arc review status --target "$(gh pr view {name} --json url --jq .url)" --json';

    expect(guidanceInvocations(line)).toEqual([
      { line, words: ["review", "status"], options: ["--target", "--json"] },
    ]);
  });

  it("stops the command path at the first operand, option, or alternation", () => {
    const lines = [
      "arc locus resolve <record-id> --action resume|abandon",
      "arc errand link <slug> --from-inbox <personal|project>:<id>",
      "arc status --project",
    ].join("\n");

    expect(documentedInvocations(lines).map((invocation) => invocation.words)).toEqual([
      ["locus", "resolve"],
      ["errand", "link"],
      ["status"],
    ]);
  });
});
