import { readStoreGitDirectories } from "../../src/lib/store/checkout-location.js";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { handleSync } from "../../src/handlers/sync.js";
import { runStorePersonal } from "../../src/lib/store/personal-command.js";
import { makeInteractionContext } from "../helpers/interaction-context.js";
import { makeCapturingSyncOutput } from "../helpers/sync-output.js";
import { identity, personal, projectId, provenance } from "../helpers/store/remote-move.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { clearPersonalAnswer, seedPersonalAnswer } from "../helpers/store/personal-answer.js";
import { success } from "../helpers/store/suite-tools.js";

it("counts Git starts for changed, current and kept state during sync", async () => {
  const { a, origin } = await refSyncFixture();
  const commonDir = (await readStoreGitDirectories(a.ports)).commonDir;
  await clearPersonalAnswer(commonDir);
  const config = join(a.root, ".arc", "system");
  await mkdir(config, { recursive: true });
  await writeFile(join(config, "arc-config.yml"), "");
  success(await a.store.write({ action: "put", reference: identity, expected: null, content: JSON.stringify({ projectId }), provenance }));
  success(await a.store.write({ action: "put", reference: personal, expected: null, content: "Notes.\n", provenance }));
  const cwd = process.cwd(), exitCode = process.exitCode;
  try {
    process.chdir(a.root);
    const changed = await countSync(a, "changed");
    await seedPersonalAnswer(a.root, commonDir, "andrew", origin);
    success(await a.store.push());
    const saved = success(await a.store.read({ reference: personal }));
    expect(await runStorePersonal(a.ports, { choice: "keep" })).toMatchObject({ status: "ok" });
    const current = await countSync(a, "current");
    success(await a.store.write({ action: "put", reference: saved.reference, expected: saved.version, content: "More notes.\n", provenance }));
    const kept = await countSync(a, "kept");
    process.stderr.write(`Git starts (changed/current/kept): ${changed.length}/${current.length}/${kept.length}\n`);
    expect(changed.length).toBeGreaterThan(0);
    expect(current.length).toBeGreaterThan(0);
    expect(kept.length).toBeGreaterThan(0);
    expect(kept.some(args => args.includes("get-url") && args.includes("--push"))).toBe(false);
  } finally {
    process.chdir(cwd);
    process.exitCode = exitCode;
  }
}, 180_000);

async function countSync(a: Awaited<ReturnType<typeof refSyncFixture>>["a"], phase: string): Promise<string[][]> {
  const trace = join(a.root, `${phase}.jsonl`);
  await writeFile(trace, "");
  vi.stubEnv("GIT_TRACE2_EVENT", trace);
  vi.stubEnv("GIT_TRACE2_PARENT_SID", undefined);
  try {
    await handleSync({}, makeCapturingSyncOutput().output, makeInteractionContext({ noInput: phase === "changed" }), a.store);
    expect(process.exitCode ?? 0).toBe(0);
  } finally {
    vi.unstubAllEnvs();
  }
  return (await readFile(trace, "utf8")).split("\n").flatMap(line => {
    if (!line) return [];
    const { event, sid, argv } = JSON.parse(line) as { event: string; sid: string; argv: string[] };
    return event === "start" && !sid.includes("/") ? [argv] : [];
  });
}
