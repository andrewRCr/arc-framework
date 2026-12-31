/** taking in an edited inbox says when the list, as stored, is over 80% of the size cap */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { ProjectionSaveResult } from "../../../../src/lib/store/projection/save.js";

const binding = vi.hoisted(() => ({ store: null as Store | null }));
vi.mock("../../../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => binding.store ?? original.createStore(...args) };
});

import { appendEntry } from "../../../../src/lib/inbox/entry-text.js";
import { formatConflictToken } from "../../../../src/lib/status/conflict-token.js";
import { PROJECTED_RECORD_MAX_BYTES } from "../../../../src/lib/store/limits.js";
import { RecordReferenceSchema } from "../../../../src/lib/store/identity.js";
import { checkSerializationRules } from "../../../../src/lib/store/serialization.js";
import { parseStampedFile, renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { FILLING_LINE, fillingIn, padded, storedBytes } from "../../../helpers/filling-lists.js";
import { entry } from "../../../helpers/inbox-harness.js";
import { saveList } from "../../../helpers/inbox-route.js";
import { dispatchRegisteredCli } from "../../../helpers/registered-cli.js";
import { projectionCommand } from "../../../helpers/store/projection/command.js";
import { createEngineFixture, overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";

const directories: string[] = [];
afterEach(async () => { binding.store = null; await removeGitBackedDirs(directories.splice(0)); });

const LIST = `# User Inbox\n\n## Errand\n\n## Work Unit\n\n${entry("11111111", "One")}\n\n---\n`, HALF = "x".repeat(Math.floor(PROJECTED_RECORD_MAX_BYTES * 0.45));

async function inbox() {
  const h = await createEngineFixture(directories, { kind: "personal/inbox", path: ".arc/user/andrew/INBOX.USER.md", content: LIST });
  return { ...h, bytes: () => storedBytes(h.store, h.record.reference) };
}
/** the memory store takes a record of any size, so put the ref store's own rule before it */
function withSizeCap(store: Store): Store {
  return overrideEngineStore(store, { batch: async input => {
    for (const write of input.writes) {
      const refusal = write.action === "put" ? checkSerializationRules(write.reference, write.content) : undefined;
      if (refusal !== undefined) return { status: "refused", refusal };
    }
    return store.batch(input);
  } });
}
type Fixture = Pick<Awaited<ReturnType<typeof inbox>>, "store" | "checkout">;

async function save(h: Fixture, ...args: string[]) {
  const cwd = process.cwd(), exit = process.exitCode;
  let stdout = "", stderr = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
  const err = vi.spyOn(process.stderr, "write").mockImplementation(chunk => { stderr += String(chunk); return true; });
  try {
    binding.store = h.store; process.chdir(h.checkout); process.exitCode = undefined;
    await dispatchRegisteredCli(["save", ...args]);
    return { stdout, stderr, exit: process.exitCode ?? 0 };
  } finally { out.mockRestore(); err.mockRestore(); process.chdir(cwd); process.exitCode = exit; }
}

async function saveJson(h: Fixture, ...args: string[]) {
  const { stdout, stderr, exit } = await save(h, ...args, "--json");
  return { result: JSON.parse(stdout) as ProjectionSaveResult, stderr, exit };
}

describe("arc save", () => {
  it("names the list that a hand edit fills, in its result and on standard error", async () => {
    const h = await inbox();
    await h.edit(padded(LIST, FILLING_LINE + 1));
    const { result, stderr, exit } = await saveJson(h);
    expect([exit, stderr]).toEqual([0, ""]);
    if (result.status === "refused") throw new Error(result.refusal.condition);
    expect(fillingIn(result.result)).toEqual([{ list: "personal", bytes: FILLING_LINE + 1 }]);
    const stamp = parseStampedFile(await h.file()).stamp;
    if (stamp === null) throw new Error("The projected file lost its stamp");
    await writeFile(join(h.checkout, h.path), renderStampedFile({ content: padded(LIST, FILLING_LINE + 2), stamp }));
    const text = await save(h);
    expect(text).toEqual({ exit: 0, stdout: `${success(await h.store.version())}\n`, stderr: expect.stringMatching(/^Warning \[list-filling\]: The list personal is 80% full: [^\n]+\n$/u) });
    expect((await saveJson(h)).result, "nothing was written").toEqual({ status: "ok", result: { version: success(await h.store.version()) } });
  });

  it("warns when only the list merged with another session's capture is over", async () => {
    const h = await inbox();
    await saveList(h.store, h.record.reference, text => appendEntry(text, "Work Unit", entry("22222222", "Rival", HALF)));
    expect(await h.bytes()).toBeLessThan(FILLING_LINE);
    await h.edit(LIST.replace("Prose", HALF));
    const { result } = await saveJson(h), { content } = await h.stored();
    expect(content).toContain("**Rival**");
    expect(await h.bytes()).toBeGreaterThan(FILLING_LINE);
    if (result.status === "refused") throw new Error(result.refusal.condition);
    expect(fillingIn(result.result)).toEqual([{ list: "personal", bytes: await h.bytes() }]);
  });

  it("warns about nothing when the list is refused", async () => {
    const h = await inbox();
    await h.edit(padded(LIST, PROJECTED_RECORD_MAX_BYTES + 1));
    const saved = await save({ ...h, store: withSizeCap(h.store) });
    expect((await h.stored()).content).toBe(LIST);
    expect(saved.stderr).toContain(h.path);
    expect(saved.stdout + saved.stderr).not.toMatch(/list-filling|% full/u);
  });

  it("still names a list that landed when the save's own resolution is refused", async () => {
    const h = await inbox();
    await h.edit(padded(LIST, FILLING_LINE + 1));
    const token = formatConflictToken(RecordReferenceSchema.parse({ ...h.record.reference, kind: "personal/conflict-record", key: "00000000-0000-4000-8000-000000000009" }));
    const { result } = await saveJson(h, "--resolve", token);
    expect(result).toMatchObject({ status: "refused", refusal: { code: "resolution-refused" } });
    expect(await h.bytes()).toBe(FILLING_LINE + 1);
    expect(fillingIn(result)).toEqual([{ list: "personal", bytes: FILLING_LINE + 1 }]);
  });

  it("answers for any other record as it always has, however large", async () => {
    const h = await createEngineFixture(directories), large = "line\n".repeat(200_000);
    await h.edit(large);
    const saved = await save(h);
    expect((await h.stored()).content).toBe(large);
    expect(saved).toEqual({ exit: 0, stdout: `${success(await h.store.version())}\n`, stderr: "" });
  });
});

it("prints a notice from any other command that takes the edit in, and only from that one", async () => {
  const h = await inbox(), input = { store: h.store, checkout: h.checkout, location: h.location, ports: h.ports };
  await h.edit(padded(LIST, FILLING_LINE + 1));
  expect((await projectionCommand(input, ["status"])).diagnostics).toMatch(/^projection: The list personal is 80% full: /mu);
  expect((await projectionCommand(input, ["status"])).diagnostics).not.toContain("% full");
});
