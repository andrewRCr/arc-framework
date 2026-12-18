/** Exercise raised package claims against committed ARC installations. */

import { rename } from "node:fs/promises";
import { expect, it, onTestFinished } from "vitest";

import { runReconfigure } from "../../src/commands/reconfigure.js";
import { buildUpdateSummary, runUpdate, type UpdateOptions } from "../../src/commands/update.js";
import { literalClaims } from "../helpers/claims-table.js";
import {
  cleanupTempDir, commitAll, createTemplateDir, createTempRepo, dirname, join, makeIOContext, manifestPath, mkdir, pristineStorePath,
  readFile, readManifestFile, readPristineStore, rm, setupInitialState, sha256, writeFile,
} from "../helpers/integration.js";
import { denyRead } from "../helpers/deny-read.js";
import type { Classification } from "../../src/lib/types.js";

const outputPath = "reference/example.md";
const installedRender = "Original render\n";
const editedCopy = "Project edit\n";
const newRender = "New package render\n";

async function raisedFile(recordedClass: Classification, claimedClass: Classification, path = outputPath) {
  const cwd = await createTempRepo("arc-raised-claims-");
  onTestFinished(() => cleanupTempDir(cwd));
  await setupInitialState(cwd, { [path]: { content: installedRender, classification: recordedClass } });
  const templateDir = await createTemplateDir({ [path]: newRender });
  onTestFinished(() => rm(templateDir, { recursive: true, force: true }));
  const options: UpdateOptions = { cwd, io: makeIOContext(cwd), templateDir, recipe: literalClaims([path], claimedClass) };
  return { options, copyPath: join(cwd, ".arc", path) };
}

async function updateCommitted(options: UpdateOptions) {
  await commitAll(options.cwd);
  return runUpdate(options);
}

it("holds an edited Scaffolded file raised to Configurable without needing a baseline", async () => {
  const { options, copyPath } = await raisedFile("Scaffolded", "Configurable");
  await writeFile(copyPath, editedCopy);
  const update = updateCommitted(options);

  await expect(update).resolves.toMatchObject({ reclassified: [] });
  const result = await update;
  expect(buildUpdateSummary(result)).toContain(
    "  .arc/reference/example.md: Scaffolded, claimed Configurable — its copy differs from its recorded hash",
  );
  expect((await readManifestFile(options.cwd)).files[outputPath]?.classification).toBe("Scaffolded");
  expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);
  expect(await readPristineStore(options.cwd)).not.toHaveProperty(outputPath);
});

it.each([
  ["Scaffolded", "Configurable"],
  ["Scaffolded", "Framework"],
  ["Configurable", "Framework"],
] as const)("keeps an edited %s file held across two updates claiming %s", async (recorded, claimed) => {
  const { options, copyPath } = await raisedFile(recorded, claimed);
  await writeFile(copyPath, editedCopy);
  // The new package leaves the original render alone, so a Configurable merge retains the local edit.
  await writeFile(join(options.templateDir, outputPath), installedRender);

  for (let update = 0; update < 2; update++) {
    const result = await updateCommitted(options);
    expect(result.reclassified).toEqual([]);
    expect(buildUpdateSummary(result)).toContain(
      `  .arc/${outputPath}: ${recorded}, claimed ${claimed} — its copy differs from its recorded hash`,
    );
    expect((await readManifestFile(options.cwd)).files[outputPath]?.classification).toBe(recorded);
    expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);
  }
});

async function reconfigureOptions(options: UpdateOptions) {
  const { install_config } = await readManifestFile(options.cwd);
  return { ...options, newInstallConfig: { ...install_config, project_name: "Renamed project" } };
}

it("holds and reports an edited raised file when reconfiguring", async () => {
  const { options, copyPath } = await raisedFile("Scaffolded", "Framework");
  await writeFile(copyPath, editedCopy);
  await commitAll(options.cwd);

  const result = await runReconfigure(await reconfigureOptions(options));

  expect(result).toMatchObject({
    held: [{ outputPath, recordedClass: "Scaffolded", claimedClass: "Framework", condition: "copy-differs" }],
    reclassified: [],
  });
  const manifest = await readManifestFile(options.cwd);
  expect(manifest.install_config.project_name).toBe("Renamed project");
  expect(manifest.files[outputPath]?.classification).toBe("Scaffolded");
  expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);
});

it("checks a planned takeover again after the removal prompt and holds the committed edit on retry", async () => {
  const { options, copyPath } = await raisedFile("Scaffolded", "Framework");
  const retiredPath = "reference/retired.md";
  await setupInitialState(options.cwd, {
    [outputPath]: { content: installedRender, classification: "Scaffolded" },
    [retiredPath]: { content: "Retired\n", classification: "Configurable" },
  });
  await commitAll(options.cwd);
  const before = await readManifestFile(options.cwd);
  const reconfigure = await reconfigureOptions(options);
  const keepRetired = { outputPath: retiredPath, classification: "Configurable", action: "keep" } as const;

  await expect(runReconfigure({
    ...reconfigure,
    resolveRemovals: async () => {
      await writeFile(copyPath, editedCopy);
      return [keepRetired];
    },
  })).rejects.toMatchObject({
    code: "manifest.uncommitted-changes",
    why: expect.stringContaining(`.arc/${outputPath}`),
  });
  expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);
  expect(await readManifestFile(options.cwd)).toEqual(before);

  await commitAll(options.cwd);
  const result = await runReconfigure({ ...reconfigure, resolveRemovals: async () => [keepRetired] });
  expect(result).toMatchObject({
    held: [{ outputPath, recordedClass: "Scaffolded", claimedClass: "Framework", condition: "copy-differs" }],
    reclassified: [],
  });
  expect((await readManifestFile(options.cwd)).files[outputPath]?.classification).toBe("Scaffolded");
  expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);
});

it("leaves a missing raised Scaffolded script absent and reports the hold", async () => {
  const script = "system/.internal/scripts/example.sh";
  const { options, copyPath } = await raisedFile("Scaffolded", "Framework", script);
  await rm(copyPath);

  const result = await updateCommitted(options);

  expect(result.reclassified).toEqual([]);
  expect(buildUpdateSummary(result)).toContain(`  .arc/${script}: Scaffolded, claimed Framework — its copy is missing`);
  await expect(readFile(copyPath, "utf-8")).rejects.toMatchObject({ code: "ENOENT" });
  expect((await readManifestFile(options.cwd)).files[script]?.classification).toBe("Scaffolded");
});

const companionPath = "README.md";

async function readFailureFixture() {
  const { options, copyPath } = await raisedFile("Scaffolded", "Framework");
  await setupInitialState(options.cwd, {
    [outputPath]: { content: installedRender, classification: "Scaffolded" },
    [companionPath]: { content: installedRender, classification: "Framework" },
  });
  await writeFile(join(options.templateDir, companionPath), newRender);
  return { options: { ...options, recipe: literalClaims([outputPath, companionPath]) }, copyPath };
}

async function expectReadRefusal(options: UpdateOptions, errno: string) {
  const paths = [manifestPath(options.cwd), pristineStorePath(options.cwd), join(options.cwd, ".arc", companionPath)];
  const readState = () => Promise.all(paths.map((path) => readFile(path, "utf-8")));
  const before = await readState();

  await expect(runUpdate(options)).rejects.toMatchObject({
    name: "UserFacingError",
    code: "manifest.raised-copy-unreadable",
    whatHappened: expect.stringContaining(`.arc/${outputPath}`),
    why: expect.stringMatching(new RegExp(`^${errno}: .+`)),
    whatToDo: "Resolve the reported error at that path, for example by restoring read access or moving aside what stands at or above the path, then retry.",
  });

  expect(await readState()).toEqual(before);
}

// a mode does not deny root its reads
it.skipIf(process.getuid?.() === 0)(
  "refuses an unreadable raised copy and completes once access is restored",
  async () => {
    const { options, copyPath } = await readFailureFixture();
    await commitAll(options.cwd);
    const restore = await denyRead(copyPath);
    try {
      await expectReadRefusal(options, process.platform === "win32" ? "EPERM" : "EACCES");
    } finally {
      await restore();
    }
    expect(await readFile(copyPath, "utf-8")).toBe(installedRender);

    const result = await updateCommitted(options);
    expect(result.reclassified).toEqual([`${outputPath}: Scaffolded → Framework`]);
    expect(await readFile(copyPath, "utf-8")).toBe(newRender);
  },
);

async function expectTakeoverOnceRestored(options: UpdateOptions, copyPath: string) {
  await mkdir(dirname(copyPath), { recursive: true });
  await writeFile(copyPath, installedRender);

  const result = await updateCommitted(options);
  expect(result.reclassified).toEqual([`${outputPath}: Scaffolded → Framework`]);
  expect(await readFile(copyPath, "utf-8")).toBe(newRender);
}

it("refuses a directory at the path of a raised copy and completes once it is moved aside", async () => {
  const { options, copyPath } = await readFailureFixture();
  await rm(copyPath);
  await mkdir(copyPath);
  const occupant = join(copyPath, "occupant.md");
  await writeFile(occupant, editedCopy);

  await commitAll(options.cwd);
  await expectReadRefusal(options, "EISDIR");

  expect(await readFile(occupant, "utf-8")).toBe(editedCopy);
  const aside = join(options.cwd, "moved-aside");
  await rename(copyPath, aside);
  await expectTakeoverOnceRestored(options, copyPath);
  expect(await readFile(join(aside, "occupant.md"), "utf-8")).toBe(editedCopy);
});

it("refuses a file blocking a parent directory of a raised copy and completes once it is moved aside", async () => {
  const { options, copyPath } = await readFailureFixture();
  const parent = dirname(copyPath);
  await rm(parent, { recursive: true });
  await writeFile(parent, editedCopy);

  await commitAll(options.cwd);
  await expectReadRefusal(options, "ENOTDIR");

  expect(await readFile(parent, "utf-8")).toBe(editedCopy);
  const aside = join(options.cwd, "moved-aside");
  await rename(parent, aside);
  await expectTakeoverOnceRestored(options, copyPath);
  expect(await readFile(aside, "utf-8")).toBe(editedCopy);
});

it("takes over a held Configurable file on the update after the package ships its edit", async () => {
  const { options, copyPath } = await raisedFile("Configurable", "Framework");
  const source = join(options.templateDir, outputPath);
  await writeFile(copyPath, editedCopy);
  await writeFile(source, editedCopy);

  const merged = await updateCommitted(options);

  expect(merged).toMatchObject({ conflicts: [], reclassified: [] });
  expect(buildUpdateSummary(merged)).toContain(
    `  .arc/${outputPath}: Configurable, claimed Framework — its copy differs from its recorded hash`,
  );
  const manifest = await readManifestFile(options.cwd);
  expect(manifest.files[outputPath]).toEqual({ classification: "Configurable", pristine_hash: sha256(editedCopy) });
  expect((await readPristineStore(options.cwd))[outputPath]).toBe(editedCopy);
  expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);

  await writeFile(source, newRender);
  const takenOver = await updateCommitted(options);

  expect(takenOver.held).toEqual([]);
  expect(buildUpdateSummary(takenOver)).toContain(
    `File classification changed:\n  ${outputPath}: Configurable → Framework`,
  );
  expect((await readManifestFile(options.cwd)).files[outputPath]?.classification).toBe("Framework");
  expect(await readFile(copyPath, "utf-8")).toBe(newRender);
});

it("reports each held file's reason and the takeover rule beside class changes", async () => {
  const { options, copyPath } = await raisedFile("Scaffolded", "Framework");
  const missingPath = "reference/missing.md";
  const noHashPath = "reference/no-hash.md";
  const uneditedPath = "reference/unedited.md";
  const paths = [outputPath, missingPath, noHashPath, uneditedPath];
  await setupInitialState(options.cwd, Object.fromEntries(paths.map((path) => [
    path, { content: installedRender, classification: "Scaffolded" },
  ])));
  for (const path of [missingPath, noHashPath, uneditedPath]) {
    await writeFile(join(options.templateDir, path), newRender);
  }
  const manifest = await readManifestFile(options.cwd);
  manifest.files[noHashPath] = { classification: "Scaffolded" };
  await writeFile(manifestPath(options.cwd), JSON.stringify(manifest, null, 2) + "\n");
  await rm(join(options.cwd, ".arc", missingPath));
  await writeFile(copyPath, editedCopy);

  const result = await updateCommitted({ ...options, recipe: literalClaims(paths) });
  const lines = buildUpdateSummary(result).split("\n");
  const first = lines.indexOf("File classification changed:");

  expect(lines.slice(first, first + 2)).toEqual([
    "File classification changed:",
    `  ${uneditedPath}: Scaffolded → Framework`,
  ]);
  expect(lines[first + 2]).toBe("Kept under their recorded class (the package now claims them with more ownership):");
  expect(lines.slice(first + 3, first + 6)).toEqual(expect.arrayContaining([
    `  .arc/${outputPath}: Scaffolded, claimed Framework — its copy differs from its recorded hash`,
    `  .arc/${missingPath}: Scaffolded, claimed Framework — its copy is missing`,
    `  .arc/${noHashPath}: Scaffolded, claimed Framework — its entry has no recorded hash`,
  ]));
  expect(lines[first + 6]).toBe(
    "An update takes a held file over once its copy matches its recorded hash; otherwise taking it over needs a migration.",
  );
});

it("refuses a held Configurable file with divergent renders and no merge baseline before reporting", async () => {
  const { options, copyPath } = await raisedFile("Configurable", "Framework");
  const manifestBefore = await readFile(manifestPath(options.cwd), "utf-8");
  await writeFile(copyPath, editedCopy);
  await rm(pristineStorePath(options.cwd));

  const report = updateCommitted(options).then(buildUpdateSummary);
  await expect(report).rejects.toMatchObject({
    code: "manifest.baseline-missing",
    why: expect.stringContaining(`.arc/${outputPath}`),
  });
  expect(await readFile(copyPath, "utf-8")).toBe(editedCopy);
  expect(await readFile(manifestPath(options.cwd), "utf-8")).toBe(manifestBefore);
  await expect(readFile(pristineStorePath(options.cwd), "utf-8")).rejects.toMatchObject({ code: "ENOENT" });
});
