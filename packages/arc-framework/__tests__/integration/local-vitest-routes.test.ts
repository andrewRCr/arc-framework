/** Real root npm routes retain their configured tier selections and prepared setup. */
import { execaWithTimeLimit } from "../helpers/execa-with-time-limit.js";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { makeFocusedVitestFixture } from "../helpers/focused-vitest-fixture.js";
import { timeLimit } from "../helpers/time-limit.js";
import { removeGitBackedDir } from "../helpers/temp-repo.js";

const routes = [
  { command: "test", runtime: ["integration"] },
  { command: "test:full", runtime: ["e2e", "integration"] },
  { command: "test:integration", runtime: ["integration"] },
  { command: "test:arc-contracts", runtime: ["integration"] },
  { command: "test:e2e", runtime: ["e2e"] },
  { command: "test:e2e:focused", runtime: ["e2e"] },
  { command: "test:portability", runtime: [] },
];
it.each(routes)("preserves native root $command tier membership and owned setup", async ({ command, runtime }) => {
  const fixture = await makeFocusedVitestFixture();
  try {
    await writeFile(join(fixture.packageRoot, "__tests__/unit/advisory-lock-route.test.mjs"),
      'import { it } from "vitest"; it("native portability case", () => { console.log("PORTABILITY-CASE-RAN"); });');
    await writeFile(join(fixture.packageRoot, "__tests__/integration/framework-sync.test.mjs"),
      'import { it } from "vitest"; it("native contract case", () => { console.log("CONTRACT-CASE-RAN"); });');
    // An enclosing check's base names a commit the fixture lacks; a run given none takes every store suite.
    const result = await execaWithTimeLimit("npm", ["run", "-s", command], { cwd: fixture.root,
      env: { CI: "1", ARC_E2E_SKIP_BUILD: "", ARC_CHECK_BASE: undefined, ARC_CHECK_TREE: undefined },
      reject: false, timeout: timeLimit("derived43790ms"), maxBuffer: 16 * 1024 * 1024 });
    expect(result, result.stderr).toMatchObject({ exitCode: 0 });
    const events = (await readFile(fixture.events, "utf8")).split("\n").filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line) as { stage: string; owned: boolean; generation: string });
    expect(events.map(({ stage }) => stage).sort()).toEqual(runtime.flatMap((tier) => [`${tier}:setup`, `${tier}:teardown`]).sort());
    expect(new Set(events.map(({ generation }) => generation)).size).toBe(runtime.length === 0 ? 0 : 1);
    for (const event of events) expect(event.owned).toBe(true);
    if (command === "test:portability") expect(result.stdout).toContain("PORTABILITY-CASE-RAN");
    if (command === "test:arc-contracts") expect(result.stdout).toContain("CONTRACT-CASE-RAN");
  } finally { await removeGitBackedDir(fixture.root); }
}, timeLimit("derived65685ms"));
