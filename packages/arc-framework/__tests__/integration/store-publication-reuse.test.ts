/** Publication and withdrawal retain their selected generation through review and Git boundaries. */
import { expect, it } from "vitest";
import { seedReadySingletonPublication } from "../helpers/store/publication-fixture.js";
import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { lifecycleReuseFixture } from "../fixtures/lifecycle-reuse.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { createClashDouble } from "../helpers/store/clash-double.js";
import { repairCli } from "../helpers/repair-cli.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { writeMetaDependsOn } from "../../src/lib/store/kinds/meta/writers.js";
import { timeLimit } from "../helpers/time-limit.js";
async function publicationFixture(former: boolean) {
  const fixture = await lifecycleReuseFixture(former, {
    taskList: `tasks-${former ? "current" : "example"}.md`,
  });
  await fixture.seed(recordReferences["work-item/task-list"](fixture.live.reference.owner), verificationTaskList("x"));
  return fixture;
}

it.each([false, true])("publishes the live generation with head-bound readiness, former=%s", async former => {
  const f = await publicationFixture(former);
  await seedReadySingletonPublication(f);
  const result = await repairCli(f, ["publish", "example", "--json"], { store: f.store });
  expect(lifecycleSuccess(await f.store.read({ reference: f.archived.reference }))).toEqual(f.archived);
  expect(lifecycleSuccess(await f.store.read({ reference: f.oldNotes.reference }))).toEqual(f.oldNotes);
  expect(result.exitCode ?? 0, result.stdout + result.stderr).toBe(0);
  expect(result.result).toMatchObject({ status: "published" });
  expect(lifecycleSuccess(await f.store.read({ reference: f.live.reference })).fields).toMatchObject({ state: "Integrating" });
}, timeLimit("derived65685ms"));

it.each([false, true])("reopens the live generation and withdraws its logical request, former=%s", async former => {
  const f = await lifecycleReuseFixture(former, { state: "Integrating", currentWorkflow: "integrate-work-unit", taskList: `tasks-${former ? "current" : "example"}.md` });
  const branch = `feat/${f.name}`;
  await f.exec("git", ["switch", "-c", branch]);
  lifecycleSuccess(await f.store.write({ ...recordPut(f.live, { links: { branches: [{ repository: f.repository, ref: branch, linkedAs: "created", excluded: [] }] } }),
    provenance: { verb: "fixture", lifecycleAction: "link" } }));
  const tasks = `# Task List: ${f.name}\n\n### \`[x]\` **1.1 Done**\n`;
  await f.seed(recordReferences["work-item/task-list"](f.live.reference.owner), tasks);
  await mkdir(join(f.cwd, ".arc", "active"), { recursive: true });
  await writeFile(join(f.cwd, ".arc", "active", `tasks-${f.name}.md`), tasks);
  const bin = join(f.cwd, ".git", "host-bin"), state = join(bin, "request.json");
  await mkdir(bin); await writeFile(state, JSON.stringify({ state: "OPEN", isDraft: false }));
  const gh = `const fs = require('node:fs');\nconst state = ${JSON.stringify(state)};\nif (process.argv[3] === 'view') process.stdout.write(fs.readFileSync(state));\nelse if (process.argv[3] === 'close') fs.writeFileSync(state, JSON.stringify({state:'CLOSED'}));\nelse throw new Error('Unexpected host operation');\n`;
  await writeFile(join(bin, "gh"), `#!${process.execPath}\n${gh}`); await chmod(join(bin, "gh"), 0o755);
  // Windows runs no shebang script; the command shim it resolves from PATH runs the same script.
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cjs"), gh); await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  const oldPath = process.env.PATH;
  let result: Awaited<ReturnType<typeof repairCli>>;
  try { process.env.PATH = `${bin}${delimiter}${oldPath ?? ""}`; result = await repairCli(f, ["reopen", "example"], { store: f.store }); }
  finally { process.env.PATH = oldPath; }
  expect(lifecycleSuccess(await f.store.read({ reference: f.archived.reference }))).toEqual(f.archived);
  expect(lifecycleSuccess(await f.store.read({ reference: f.oldNotes.reference }))).toEqual(f.oldNotes);
  expect(result.exitCode ?? 0, result.stdout + result.stderr).toBe(0);
  expect(lifecycleSuccess(await f.store.read({ reference: f.live.reference })).fields).toMatchObject({ state: "Active" });
  expect(JSON.parse(await readFile(state, "utf8"))).toMatchObject({ state: "CLOSED" });
}, timeLimit("derived65685ms"));

it("publishes a singleton while its clashed dependency remains held", async () => {
  const f = await publicationFixture(false);
  const target = await f.seedMeta("target", { state: "Integrating", currentWorkflow: "integrate-work-unit" });
  const other = await f.seedMeta("other");
  lifecycleSuccess(await f.store.write({ ...recordPut(f.live, { content: writeMetaDependsOn(f.live.content, ["target"]) }),
    provenance: { verb: "fixture", lifecycleAction: "edit" } }));
  await seedReadySingletonPublication(f);
  const store = createClashDouble(f.store, { slug: "target", holders: [target.reference, other.reference] });
  const result = await repairCli(f, ["publish", "example", "--json"], { store });
  expect(result.exitCode ?? 0, result.stdout + result.stderr).toBe(0);
  expect(result.result).toMatchObject({ status: "published" });
  expect(lifecycleSuccess(await f.store.read({ reference: f.live.reference })).fields).toMatchObject({ state: "Integrating", dependsOn: ["target"] });
  expect(lifecycleSuccess(await f.store.read({ reference: target.reference }))).toEqual(target);
  expect(lifecycleSuccess(await f.store.read({ reference: other.reference }))).toEqual(other);
}, timeLimit("derived65685ms"));
