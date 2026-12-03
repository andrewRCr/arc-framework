/** Native actors use machine IDs stored under the clone's common Git directory. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { createDefaultRefStorePorts, createRefStore } from "../../src/lib/store/index.js";
import { isMachineId } from "../../src/lib/store/machine-id.js";
import { createProjectionEnginePorts } from "../../src/lib/store/projection/engine-ports.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

const identity = SlugSchema.parse("test-user");
const existingId = "12345678-1234-4234-8234-123456789abc";

describe.each(["default", "separate"] as const)("native machine actors in the %s layout", layout => {
  it("uses the existing common-directory ID for the store actor", async () => {
    const f = await createRefFixture({}, layout);
    const path = join(f.root, ".git", "arc", "user", identity, ".internal", ".machine-id");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${existingId}\n`);
    const ports = createDefaultRefStorePorts({ checkoutRoot: f.root, backingRepository: async () => null });
    expect(await ports.actor(identity)).toBe(`${identity}@${existingId}`);
  });

  it.each(["machine-id", "sync-state"] as const)("writes with a fresh store actor despite the legacy %s file", async legacy => {
    const f = await createRefFixture({}, layout);
    await f.ports.exec("git", ["config", "arc.identity", identity]);
    const directory = join(f.root, ".arc", "user", identity, ".internal");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, legacy === "machine-id" ? ".machine-id" : ".sync-state.json"),
      legacy === "machine-id" ? `${existingId}\n` : JSON.stringify({ machineId: existingId }));
    const ports = createDefaultRefStorePorts({ checkoutRoot: f.root, backingRepository: async () => null });
    const store = createRefStore(ports);
    const reference = f.reference("personal/document");
    success(await store.write({ action: "put", reference, expected: null, content: "# Personal note\n", provenance: testProvenance }));
    const id = (await readFile(join(f.root, ".git", "arc", "user", identity, ".internal", ".machine-id"), "utf8")).trim();
    expect(id).not.toBe(existingId);
    expect(isMachineId(id)).toBe(true);
    expect(await ports.actor(identity)).toBe(`${identity}@${id}`);
    const args = f.gitDir ? [`--git-dir=${f.gitDir}`] : [];
    const message = (await f.ports.exec("git", [...args, "log", "-1", "--format=%B", `refs/arc/user/${identity}/personal`])).stdout;
    expect(message).toContain(`Arc-Actor: ${identity}@${id}`);
  });

  it("uses the existing common-directory ID for the projection actor", async () => {
    const f = await createRefFixture({}, layout);
    const commonGitDir = join(f.root, ".git");
    const path = join(commonGitDir, "arc", "user", identity, ".internal", ".machine-id");
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, `${existingId}\n`);
    expect(await createProjectionEnginePorts(f.root).actor(identity, commonGitDir)).toBe(`${identity}@${existingId}`);
  });

  it.each(["machine-id", "sync-state"] as const)("mints a fresh projection actor despite the legacy %s file", async legacy => {
    const f = await createRefFixture({}, layout);
    const commonGitDir = join(f.root, ".git");
    const directory = join(f.root, ".arc", "user", identity, ".internal");
    await mkdir(directory, { recursive: true });
    await writeFile(join(directory, legacy === "machine-id" ? ".machine-id" : ".sync-state.json"),
      legacy === "machine-id" ? `${existingId}\n` : JSON.stringify({ machineId: existingId }));
    const actor = await createProjectionEnginePorts(f.root).actor(identity, commonGitDir);
    const id = (await readFile(join(commonGitDir, "arc", "user", identity, ".internal", ".machine-id"), "utf8")).trim();
    expect(id).not.toBe(existingId);
    expect(isMachineId(id)).toBe(true);
    expect(actor).toBe(`${identity}@${id}`);
  });
});
