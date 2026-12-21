/** the Markdown selection checks leave store-written inbound lists out, as they do personal records */
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { load } from "js-yaml";
import { afterEach, expect, it } from "vitest";
import { CheckDeclarationSchema } from "../../src/lib/checks/declaration.js";
import { matchPathList } from "../../src/lib/checks/path-list.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";

const repository = resolve(import.meta.dirname, "../../../..");
const roots: string[] = [];
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });

it.each(["lint:md:selection", "lint:md:underwrap:selection"])("%s leaves inbound lists out and keeps the other projected records", async (id) => {
  const declaration = CheckDeclarationSchema.parse(load(await readFile(join(repository, ".arc/system/arc-checks.yml"), "utf8")));
  const inputs = declaration.checks[id]?.inputs;
  if (inputs === undefined) throw new Error(`Missing declaration: ${id}`);
  const root = await createTempRepoCore({ prefix: "arc-inbound-selection-" });
  roots.push(root);
  const inbound = [".arc/active/in-flight/design-units/unit/inbound-unit.md", ".arc/backlog/planned/cohort/unit/inbound-unit.md"];
  const kept = [".arc/active/in-flight/design-units/unit/notes-unit.md", ".arc/backlog/planned/cohort/unit/draft-unit.md"];
  const selected = await matchPathList({ git: createRawGitExec(root) }, root, [...inbound, ...kept], inputs);
  expect(selected).toEqual({ status: "ok", paths: [...kept].sort() });
});
