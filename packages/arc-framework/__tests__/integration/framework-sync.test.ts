/**
 * Check that the self-hosting manifest and formatter inputs follow the
 * current install claims, and that rendered Framework copies match the
 * package source.
 *
 * Unlike most tests in this directory (which exercise CLI commands against
 * temp repos created by `arc init`), this test validates the self-hosting
 * loop: the Framework-classified files in `packages/arc-framework/arc/`,
 * rendered with this project's stored `install_config`, should produce
 * content identical to the files in `.arc/`.
 *
 * When this test fails, a Framework file was edited in one copy without
 * being mirrored to the other. Fix by mirroring the edit to the lagging
 * copy — see `strategy-package-project-sync.md` for the direction rules.
 *
 * The content comparison covers Framework files. Scaffolded files are adopter-owned
 * and Configurable files have customizable sections, so both are expected
 * to diverge between package source and `.arc/`.
 */

import { describe, it, expect, beforeAll } from "vitest";
import { createHash } from "node:crypto";
import { lstat, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

import { renderTokens, renderConditionals } from "../../src/lib/template/render.js";
import { readManifest } from "../../src/lib/manifest/index.js";
import { buildConfigKeyOverrides, buildConfigMap, buildTokenMap } from "../../src/lib/config/index.js";
import { renderTemplate } from "../../src/lib/manifest/apply.js";
import { readTypedProjectFile } from "../../src/lib/config/typed-file-reader.js";
import { CheckDeclarationSchema } from "../../src/lib/checks/declaration.js";
import { inputPathspecs } from "../../src/lib/checks/matching.js";
import {
  createMarkdownAuthority, loadMarkdownAuthority, routeMarkdownFormatting, type MarkdownAuthority,
} from "../../src/lib/markdown/authority.js";
import { validateManagedPath } from "../../src/lib/kernel/index.js";
import { createMissingMarkdownCopyError } from "../../src/lib/markdown/contracts.js";
import { resolveInstallSet, type InstallResolution } from "../../src/lib/template/claims-resolution.js";
import { literalClaims } from "../helpers/claims-table.js";
import { loadRecipe } from "../helpers/init-temp-repo.js";
import { cleanupTempDir, createTempRepo, makeGitExec } from "../helpers/integration.js";
import { editorDocumentReference } from "../../src/lib/schema-command/editor-documents.js";
import { parseWorkflowFrontmatter } from "../../src/scripts/audit-method-triggers.js";
import type { Manifest } from "../../src/lib/types.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT_DIR = resolve(currentDir, "../../../..");
const ARC_DIR = join(REPO_ROOT_DIR, ".arc");
const PKG_ARC_DIR = join(REPO_ROOT_DIR, "packages/arc-framework/arc");

async function selectedPaths(root: string, inputs: readonly string[]): Promise<Set<string>> {
  if (inputs.length === 0) return new Set();
  const exec = makeGitExec(root);
  const { stdout } = await exec("git", ["ls-files", "-z", "--", ...inputPathspecs(inputs)], {
    clearPathspecEnvironment: true,
  });
  return new Set(stdout.split("\0").filter(Boolean));
}

async function assertFormatInputs(
  root: string, inputs: readonly string[], copies: readonly string[], authority: MarkdownAuthority,
): Promise<void> {
  const selected = await selectedPaths(root, inputs);
  const fixes: string[] = [];
  for (const path of copies) {
    const identity = authority.classify(path);
    if (identity.counterpart === undefined) continue;

    const { action } = routeMarkdownFormatting(identity);
    if (action === "format-direct" && !selected.has(path)) {
      fixes.push(`Add: - ${path}`);
    }
    if ((action === "refuse" || action === "regenerate") && selected.has(path)) {
      const hasLiteral = inputs.includes(path);
      if (hasLiteral) fixes.push(`Remove: - ${path}`);
      if (!hasLiteral || (await selectedPaths(root, inputs.filter(input => input !== path))).has(path)) {
        fixes.push(`Add: - '!${path.replaceAll("'", "''")}'`);
      }
    }
  }
  expect(fixes.length, ["format:tables inputs drift from Markdown authority", ...fixes].join("\n")).toBe(0);
}

async function assertManifestAlignment(
  installed: InstallResolution["installed"],
  files: Manifest["files"],
  readCopy: (path: string) => Promise<Buffer>,
  readPristine: (file: InstallResolution["installed"][number]) => Promise<string>,
): Promise<void> {
  const missing = installed.filter(({ outputPath }) => !Object.hasOwn(files, outputPath));
  const lines = await Promise.all(missing.map(async (file) => {
    const { templatePath, outputPath, classification } = file;
    try {
      await readCopy(outputPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      const refusal = createMissingMarkdownCopyError(validateManagedPath(`packages/arc-framework/arc/${templatePath}`),
        validateManagedPath(`.arc/${outputPath}`), classification);
      return { kind: "copy" as const, line: `${refusal.whatHappened}. ${refusal.whatToDo}` };
    }
    // The baseline is what the package installs, so a copy already carrying project edits never becomes pristine
    const pristine_hash = createHash("sha256").update(await readPristine(file)).digest("hex");
    const entry = JSON.stringify({ classification, pristine_hash });
    return { kind: "entry" as const, line: `${JSON.stringify(outputPath)}: ${entry}` };
  }));
  const copies = lines.filter(({ kind }) => kind === "copy").map(({ line }) => line);
  const entries = lines.filter(({ kind }) => kind === "entry").map(({ line }) => line);
  const sections = [
    ...(copies.length ? ["Create these copies, then add their manifest entries", ...copies] : []),
    ...(entries.length ? ["Add these manifest entries", entries.join(",\n")] : []),
  ];
  const message = sections.length ? sections.join("\n") : undefined;
  expect(Object.keys(files).sort(), message).toEqual(installed.map(({ outputPath }) => outputPath).sort());
  for (const { outputPath, classification } of installed) {
    expect(files[outputPath]?.classification, outputPath).toBe(classification);
  }
}

async function resolveTrackedInstall(conditionals: Record<string, string>): Promise<InstallResolution> {
  const prefix = "packages/arc-framework/arc/";
  const exec = makeGitExec(REPO_ROOT_DIR);
  const [table, { stdout }] = await Promise.all([
    loadRecipe(),
    exec("git", ["ls-files", "-z", "--", prefix], { clearPathspecEnvironment: true }),
  ]);
  const listing = stdout.split("\0").filter(Boolean).map(path => path.slice(prefix.length));
  return resolveInstallSet(table, listing, conditionals);
}

describe.each([["shipped", PKG_ARC_DIR], ["project", ARC_DIR]])("%s setup reference", (_copy, root) => {
  it("documents the session and drain triggers separately and dates inbound age from Created", async () => {
    const config = await readFile(join(root, "system/arc-config.yml"), "utf8");
    const section = config.split("# --- Inbound ---")[1]?.split("# --- Pause ---")[0]?.replace(/\r?\n#\s?/gu, " ");
    const sentences = section?.split(/\.\s+/u) ?? [];
    const threshold = sentences.find(sentence => /session-init.*pending entries/iu.test(sentence));
    const drain = sentences.find(sentence => /inbox drain/iu.test(sentence));
    expect.soft(threshold).toBeDefined();
    expect.soft(drain).not.toBe(threshold);
    expect.soft(drain).toMatch(/backlog.*(?:already|nonempty|at least one).*entries/iu);
    expect.soft(section).toMatch(/whole days[^.]*oldest pending[^.]*\bCreated\b/iu);
  });

  it("describes in-flight records as selected by the checkout's view and pins", async () => {
    const readme = await readFile(join(root, "README.md"), "utf8");
    const membership = readme.split(/\r?\n/u).find(line => line.includes("in-flight/<wu>/"));
    expect(membership).toMatch(/\bview\b.*\bpins\b/iu);
  });

  it("documents scratch admission limits and makes portability conditional on save and sync", async () => {
    const readme = await readFile(join(root, "user/README.md"), "utf8");
    const [content, portability] = (readme.split("## Personal Content")[1] ?? "").split(/^## /mu);
    expect.soft(content).toMatch(/(?:at most|up to) (?:1 MiB|1,048,576)\b[\s\S]*UTF-8/iu);
    expect.soft(content).toMatch(/\bNUL\b[\s\S]*first\s+8,000 bytes/iu);
    expect.soft(portability).toMatch(/\b(?:accepts?|accepted)\b[\s\S]*\barc save\b[\s\S]*\barc sync\b[\s\S]*\bpublish/iu);
  });

  it("limits personal workspace exclusion to the contribution and explains state publication separately", async () => {
    const guide = await readFile(join(root, "reference/templates/arc/template-contributing.md"), "utf8");
    const workspace = guide.split("**Personal planning is supported, optionally.**")[1]?.split(/^## /mu)[0]
      ?.replace(/\s+/gu, " ");

    expect.soft(workspace).not.toMatch(/\binvisible\s+to\s+upstream\b/iu);
    expect.soft(workspace, "Personal records stay out of the branch and pull request")
      .toMatch(/\b(?:stay out|excluded|absent)\b[^.]*\bbranch\b[^.]*\bpull request\b/iu);
    expect.soft(workspace, "Sync publishes saved personal records to the state remote")
      .toMatch(/\barc sync\b[^.]*\bpublish\w*\b[^.]*\bworking memory\b[^.]*\bpersonal inbox\b[^.]*\bscratch\b[^.]*\bstate remote\b/iu);
    expect.soft(workspace, "People with access to that remote can read the records")
      .toMatch(/\bread access\b[^.]*\bremote\b[^.]*\bread\b[^.]*\brecords\b/iu);
  });

  it("describes checkout projection for the current identity only", async () => {
    const readme = await readFile(join(root, "user/README.md"), "utf8");
    const projection = readme.split("## How It Works")[1]?.split(/^## /mu)[0] ?? "";

    expect.soft(projection).toMatch(/\bprojects?\b[^.]*\bonly\b[^.]*\bcurrent identity\b/iu);
    expect.soft(projection.match(/^[├└]── [\w-]+\//gmu)).toHaveLength(1);
  });

  it("ties published personal records to state remote access and covers local-only storage", async () => {
    const readme = await readFile(join(root, "user/README.md"), "utf8");
    const portability = readme.split("## Portability")[1]?.split(/^## /mu)[0];

    expect.soft(portability).toMatch(/\bread access\b[^.]*\bstate remote\b[^.]*\bread\b[^.]*\bpublish\w*\b/iu);
    expect.soft(portability).toMatch(/\bdefault\b[^.]*\bcode repository\b[^.]*\bremote\b[^.]*\bpublic\b/iu);
    expect.soft(portability).toMatch(/\bseparate\b[^.]*\bstate (?:repository|remote)\b[^.]*\bprivate\b/iu);
    expect.soft(portability).toMatch(/\blocal-only\b[^.]*\bpublish\w*\s+no\s+state\b/iu);
    expect.soft(portability).toMatch(/\bkeep secrets\s+out\b/iu);
  });
});

/**
 * Locate the package source for a `.arc/`-relative path.
 *
 * Templates are stored with a `.template.{ext}` suffix in package source;
 * non-template files use the plain path. Prefer the template variant — if
 * it exists, the file needs rendering; otherwise it's copied as-is.
 */
async function loadPackageSource(
  relPath: string,
): Promise<{ content: string; rendered: boolean } | null> {
  const plain = join(PKG_ARC_DIR, relPath);
  const dotIdx = plain.lastIndexOf(".");
  const template =
    dotIdx >= 0
      ? plain.slice(0, dotIdx) + ".template" + plain.slice(dotIdx)
      : plain + ".template";
  try {
    const content = await readFile(template, "utf-8");
    return { content, rendered: true };
  } catch {
    try {
      const content = await readFile(plain, "utf-8");
      return { content, rendered: false };
    } catch {
      return null;
    }
  }
}

describe("framework sync (self-hosting drift check)", () => {
  let manifest: Manifest;
  let tokens: Record<string, string>;
  let conditionals: Record<string, string>;
  let configKeyOverrides: Record<string, string>;
  const readPristine = ({ templatePath }: InstallResolution["installed"][number]): Promise<string> =>
    renderTemplate(PKG_ARC_DIR, templatePath, tokens, conditionals, configKeyOverrides, path => readFile(path, "utf-8"));

  beforeAll(async () => {
    const loaded = await readManifest(
      join(ARC_DIR, "system/.internal/manifest.json"),
      (p) => readFile(p, "utf-8"),
    );
    if (!loaded) {
      throw new Error("manifest missing — cannot run drift check");
    }
    manifest = loaded;

    const cfg = manifest.install_config;
    tokens = buildTokenMap({ project_name: cfg.project_name });
    conditionals = buildConfigMap({
      pm_mode: cfg.pm_mode,
      tools: cfg.tools,
      team_mode: cfg.team_mode,
    });
    configKeyOverrides = buildConfigKeyOverrides(cfg);
  });

  it("every Framework file in .arc/ matches its rendered package source", async () => {
    const drifts: string[] = [];

    for (const [relPath, entry] of Object.entries(manifest.files)) {
      if (entry.classification !== "Framework") continue;

      const pkg = await loadPackageSource(relPath);
      if (!pkg) {
        drifts.push(`${relPath}: package source missing`);
        continue;
      }

      const expected = pkg.rendered
        ? renderConditionals(renderTokens(pkg.content, tokens), conditionals, relPath)
        : pkg.content;

      let actual: string;
      try {
        actual = await readFile(join(ARC_DIR, relPath), "utf-8");
      } catch {
        drifts.push(`${relPath}: .arc/ copy missing`);
        continue;
      }

      if (expected !== actual) {
        const eLines = expected.split("\n");
        const aLines = actual.split("\n");
        const maxLen = Math.max(eLines.length, aLines.length);
        let firstDiff = -1;
        for (let i = 0; i < maxLen; i++) {
          if (eLines[i] !== aLines[i]) {
            firstDiff = i + 1;
            break;
          }
        }
        drifts.push(
          `${relPath}: content drift (first diverging line ${
            firstDiff === -1 ? "?" : firstDiff
          })`,
        );
      }
    }

    expect(
      drifts,
      drifts.length > 0
        ? "\nFramework file drifts detected:\n" +
            drifts.map((d) => "  " + d).join("\n") +
            "\n\nFix by mirroring edits between .arc/ and packages/arc-framework/arc/\n" +
            "(see strategy-package-project-sync.md for direction rules).\n"
        : undefined,
    ).toEqual([]);
  });

  it("keeps review chunking thresholds as intentional Configurable project overrides", async () => {
    const path = "system/arc-config.yml";
    const packageConfig = await readFile(join(PKG_ARC_DIR, path), "utf-8");
    const projectConfig = await readFile(join(ARC_DIR, path), "utf-8");

    expect(manifest.files[path]?.classification).toBe("Configurable");
    expect(packageConfig).toContain("changeset.advisory_threshold_lines: 0");
    expect(packageConfig).toContain("changeset.advisory_threshold_files: 0");
    expect(projectConfig).toContain("changeset.advisory_threshold_lines: 5000");
    expect(projectConfig).toContain("changeset.advisory_threshold_files: 150");
    expect(packageConfig).not.toContain("review.chunking_threshold_lines");
    expect(packageConfig).not.toContain("review.chunking_threshold_files");
    expect(projectConfig).not.toContain("review.chunking_threshold_lines");
    expect(projectConfig).not.toContain("review.chunking_threshold_files");
  });

  it("keeps neutral review customization contracts aligned across both copies", async () => {
    const paths = [
      "system/methods/README.md",
      "system/methods/assess-design-proportionality.md",
      "system/methods/assess-evidence-applicability.md",
      "system/methods/adversarial-review.md",
      "system/methods/classify-review-risk.md",
      "system/methods/design-audit.md",
      "system/methods/disposition-report.md",
      "system/methods/source-grounding.md",
      "system/methods/spec-review.md",
      "system/methods/task-audit.md",
      "system/methods/code-review-author.md",
      "system/methods/code-review-standard.md",
      "system/methods/implementation-audit.md",
      "system/methods/review-chunking.md",
      "system/methods/review-model.md",
      "system/methods/planning-review.md",
      "system/methods/code-review.md",
      "system/methods/verification-review.md",
      "system/methods/review-response.md",
      "system/methods/review-triage.md",
      "system/methods/validate-criteria.md",
      "system/workflows/arc/supplemental/run-errand.md",
      "system/workflows/arc/work-unit-lifecycle/integrate-work-unit.md",
    ];

    for (const path of paths) {
      const [packaged, project] = await Promise.all([
        readFile(join(PKG_ARC_DIR, path), "utf8"),
        readFile(join(ARC_DIR, path), "utf8"),
      ]);
      expect(project, `${path} must retain the shipped neutral contract`).toBe(packaged);
    }
  });

  it("keeps frontline activation project-specific without changing its method contract", async () => {
    const path = "system/methods/code-review-frontline.md";
    const [packaged, project] = await Promise.all([
      readFile(join(PKG_ARC_DIR, path), "utf8"),
      readFile(join(ARC_DIR, path), "utf8"),
    ]);

    expect(packaged).toContain("active: false");
    expect(project).toContain("active: true");
    expect(project.replace("active: true", "active: false")).toBe(packaged);
  });

  it("keeps the frontline chunking attachment reference-only and whole-target", async () => {
    const method = await readFile(join(PKG_ARC_DIR, "system/methods/code-review-frontline.md"), "utf8");
    expect(method.match(/review-chunking/gu)?.length).toBeGreaterThanOrEqual(2);
    expect(method).toContain("canonical target, partition, and coverage state");
    expect(method).toContain("one aggregate whole-target frontline result");
    expect(method).not.toContain("per-chunk receipt");
  });

  it("keeps standard chunking bounded to one exact-target carrier orchestration", async () => {
    const standard = await readFile(join(PKG_ARC_DIR, "system/methods/code-review-standard.md"), "utf8");
    const adversarial = await readFile(join(PKG_ARC_DIR, "system/methods/adversarial-review.md"), "utf8");
    const guidance = `${standard}\n${adversarial}`;

    expect(standard.match(/review-chunking/gu)?.length).toBeGreaterThanOrEqual(2);
    expect(standard).toContain("target identity, partition, and coverage state");
    expect(standard).toContain("one aggregate whole-target standard-review result");
    expect(adversarial).toContain("bounded chunk-series carrier mode");
    expect(adversarial).toContain("authored-partition carrier mode");
    const authoredPartition = adversarial.match(
      /^### Authored-partition carrier mode$[\s\S]*?(?=^### |^---$)/mu,
    )?.[0];
    if (authoredPartition === undefined) throw new Error("missing authored-partition carrier section");
    expect(authoredPartition).toMatch(/two or three[\s\S]*seam-and-aggregate[\s\S]*one logical pass/iu);
    expect(adversarial).toMatch(/does not satisfy\s+`review-chunking`/u);
    expect(adversarial).toContain("does not use `partition-map`");
    expect(guidance).not.toMatch(/per-chunk receipt|durable scope identity|review-gate runtime state/iu);
  });

  it("declares design proportionality at every direct planning consumer", async () => {
    const consumerPaths = [
      "system/workflows/arc/draft-design.md",
      "system/workflows/arc/create-spec.md",
      "system/workflows/arc/generate-tasks.template.md",
      "system/methods/planning-review.md",
    ];

    for (const path of consumerPaths) {
      const content = await readFile(join(PKG_ARC_DIR, path), "utf8");
      const declarations = parseWorkflowFrontmatter(content);
      expect(declarations.parseError, `${path} frontmatter`).toBeUndefined();
      expect(declarations.methods, `${path} direct methods`).toContain("assess-design-proportionality");
    }
  });

  it("ships pull-request formatting with its resolved class and pristine content", async () => {
    const methodPath = "system/methods/pull-request-format.md";
    const packaged = await readFile(join(PKG_ARC_DIR, methodPath), "utf8");
    expect(await readFile(join(ARC_DIR, methodPath), "utf8")).toBe(packaged);
    expect(manifest.files[methodPath]).toEqual({ classification: "Configurable",
      pristine_hash: createHash("sha256").update(packaged).digest("hex") });
  });

  it("ships discovered-work routing as a configurable core method", async () => {
    const methodPath = "system/methods/route-discovered-work.md";
    const packaged = await readFile(join(PKG_ARC_DIR, methodPath), "utf8");
    expect(await readFile(join(ARC_DIR, methodPath), "utf8")).toBe(packaged);
    expect(manifest.files[methodPath]).toEqual({
      classification: "Configurable",
      pristine_hash: createHash("sha256").update(packaged).digest("hex"),
    });
  });

  it("ships the state storage strategy as a Framework core file", async () => {
    const strategyPath = "reference/strategies/arc/strategy-state-storage.md";
    const packaged = await readFile(join(PKG_ARC_DIR, strategyPath), "utf8");
    expect(await readFile(join(ARC_DIR, strategyPath), "utf8")).toBe(packaged);
    expect(manifest.files[strategyPath]).toEqual({
      classification: "Framework",
      pristine_hash: createHash("sha256").update(packaged).digest("hex"),
    });
  });

  it("keeps residual evidence assessment and its trigger aligned", async () => {
    const methodPath = "system/methods/assess-evidence-applicability.md";
    const packagedMethod = await readFile(join(PKG_ARC_DIR, methodPath), "utf8");
    const projectMethod = await readFile(join(ARC_DIR, methodPath), "utf8");
    const pristineHash = createHash("sha256").update(packagedMethod).digest("hex");

    expect(projectMethod).toBe(packagedMethod);
    expect(manifest.files[methodPath]).toEqual({
      classification: "Configurable",
      pristine_hash: pristineHash,
    });

    const [packagedSessionOps, projectSessionOps] = await Promise.all([
      readFile(join(PKG_ARC_DIR, "reference/strategies/arc/strategy-session-operations.md"), "utf8"),
      readFile(join(ARC_DIR, "reference/strategies/arc/strategy-session-operations.md"), "utf8"),
      ]);
    const triggerRow = /\| assess-evidence-applicability\s+\| integrate \/ deliver \/ errand\s+\|[^\n]+\|/u;
    expect(packagedSessionOps).toMatch(triggerRow);
    expect(projectSessionOps).toMatch(triggerRow);
  });

  it("excludes a rendered Framework ADR selected by the formatter glob", async () => {
    const outputPath = "reference/adr/nested/example.md";
    const path = `.arc/${outputPath}`;
    const authority = createMarkdownAuthority({
      recipe: { ...await loadRecipe(), claims: [{ target: outputPath, class: "Framework" }] },
      listing: [outputPath],
      manifest: { ...manifest, files: {} },
      existingPaths: new Set([path]),
    });
    const root = await createTempRepo("arc-format-inputs-");
    try {
      const copy = join(root, path);
      await mkdir(dirname(copy), { recursive: true });
      await writeFile(copy, "# ADR\n");
      await makeGitExec(root)("git", ["add", "--force", "--", path], { clearPathspecEnvironment: true });
      const inputs = [".arc/reference/adr/**/*.md"];
      await expect(assertFormatInputs(root, inputs, [path], authority))
        .rejects.toThrow(`format:tables inputs drift from Markdown authority\nAdd: - '!${path}'`);
      await assertFormatInputs(root, [...inputs, `!${path}`], [path], authority);
    } finally {
      await cleanupTempDir(root);
    }
  });

  it("keeps the self-hosting manifest aligned with resolved membership and classification", async () => {
    const { installed, ambiguous } = await resolveTrackedInstall(conditionals);
    expect(ambiguous).toEqual([]);
    await assertManifestAlignment(installed, manifest.files, path => readFile(join(ARC_DIR, path)), readPristine);
  });

  it("prints the JSON entry to add for a missing manifest entry from the package's pristine content", async () => {
    const outputPath = "system/methods/pull-request-format.md";
    const { installed } = await resolveTrackedInstall(conditionals);
    const { [outputPath]: removed, ...files } = manifest.files;
    expect(removed).toBeDefined();
    const editedCopy = async (path: string) => path === outputPath
      ? Buffer.from("A project edit the pristine hash must not record.\n")
      : readFile(join(ARC_DIR, path));
    const packaged = await readFile(join(PKG_ARC_DIR, outputPath));
    const hash = createHash("sha256").update(packaged).digest("hex");
    const entry = `"${outputPath}": {"classification":"Configurable","pristine_hash":"${hash}"}`;

    await expect(assertManifestAlignment(installed, files, editedCopy, readPristine)).rejects.toThrow(entry);
  });

  it.each([
    ["reference/adr/scratch-notes.txt", "Place the copy by hand at `.arc/reference/adr/scratch-notes.txt` and retry."],
    ["reference/adr/scratch.md",
      "Run `npm run render:framework -- 'packages/arc-framework/arc/reference/adr/scratch.md'`."],
  ])("prints the remedy for a missing entry whose copy is absent at %s", async (outputPath, remedy) => {
    const { installed } = resolveInstallSet(literalClaims([outputPath], "Framework"), [outputPath], {});
    const absent = (path: string): Promise<Buffer> =>
      Promise.reject(Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" }));

    await expect(assertManifestAlignment(installed, {}, absent, readPristine)).rejects.toThrow(
      `Mapped Framework output is missing: .arc/${outputPath}. ${remedy}`,
    );
  });
});


describe("project check declaration setup", () => {
  it("selects the installed Markdown copies that can be formatted directly", async () => {
    const [declaration, authority, entries] = await Promise.all([
      readTypedProjectFile(REPO_ROOT_DIR, "check-declaration", CheckDeclarationSchema),
      loadMarkdownAuthority({ root: REPO_ROOT_DIR, readFile: p => readFile(p, "utf8"), lstat }),
      readdir(ARC_DIR, { recursive: true, withFileTypes: true }),
    ]);
    if (declaration.status !== "valid") {
      throw new Error(`Invalid check declaration: ${declaration.location} (${declaration.status === "invalid"
        ? declaration.message : declaration.status})`);
    }
    const check = declaration.value.checks["format:tables"];
    if (check === undefined) throw new Error("Check declaration is missing format:tables");
    const copies = entries.filter(entry => entry.isFile() && entry.name.endsWith(".md"))
      .map(entry => relative(REPO_ROOT_DIR, join(entry.parentPath, entry.name)).split(sep).join("/")).sort();
    await assertFormatInputs(REPO_ROOT_DIR, check.inputs, copies, authority);
  });

  it("starts the authored declaration with the registered editor reference", async () => {
    const content = await readFile(join(PKG_ARC_DIR, "system/workflows/arc/initial-setup/02_define-project.template.md"), "utf8");
    const reference = editorDocumentReference("check-declaration", ".arc/system/arc-checks.yml");
    expect(reference.status).toBe("found");
    if (reference.status !== "found") return;
    const declaration = /```yaml\n([\s\S]*?)```/u.exec(content)?.[1];
    expect(declaration?.split("\n")[0]).toBe(reference.reference);
  });
});
