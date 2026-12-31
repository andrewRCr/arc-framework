/** a person's own direction document in the store: who can read it, its conflicts and its tip */
import { expect, it } from "vitest";
import { formatConflictToken } from "../../src/lib/status/conflict-token.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { seed, success, testProvenance } from "../helpers/store/suite-tools.js";

const person = (name: string) => OwnerIdentitySchema.parse({ type: "person", name });
const own = recordReferences["user-vector/direction"](person("test-user"));
const document = (reason: string) => `### Learn to weld\n\n- _Id:_ \`aaaaaaaa\`\n- _Why here:_ ${reason}\n`;

/** a clone whose owner's document has a conflict over its one entry */
async function conflicted() {
  const f = await readSessionFixture(), base = await seed(f, own, document("It can wait."));
  const write = async (reason: string) => success(await f.store.write({ action: "put", reference: own, expected: base.version, content: document(reason), provenance: testProvenance }));
  await write("The gate is broken.");
  await write("Spring is close.");
  const { conflicts: [conflict] } = success(await f.store.read({ reference: own }));
  if (conflict === undefined) throw new Error("The stale write left no conflict");
  return { f, token: formatConflictToken(conflict) };
}

it("opens a conflict over the document by its token once the clone has an identity, which it says is what is missing", async () => {
  const { f, token } = await conflicted(), open = () => readSessionCli(f.root, ["status", "--conflicts", token]);
  await f.exec("git", ["config", "--unset", "arc.identity"]);
  await f.exec("git", ["config", "user.name", ""]);
  const before = await open();
  expect(before.exitCode).toBe(1);
  expect(before.stderr).toContain("Run git config arc.identity <name>, then retry the conflict token.");
  expect(before.stderr + before.stdout).not.toMatch(/weld|gate|Spring/u);
  await f.exec("git", ["config", "arc.identity", "test-user"]);
  const after = await open();
  expect(after.exitCode, after.stderr).toBe(0);
  for (const words of [token, "The gate is broken.", "Spring is close."]) expect(after.stdout).toContain(words);
});

it("is there for its owner alone, as the owner's inbox is", async () => {
  const f = await readSessionFixture(), inbox = recordReferences["personal/inbox"](person("test-user"));
  const documents = [await seed(f, own, document("It can wait.")), await seed(f, inbox)];
  f.identity("bea");
  for (const { reference } of documents) {
    expect(await f.store.read({ reference }), reference.kind).toMatchObject({ status: "refused", refusal: { code: "not-found", condition: expect.stringContaining("test-user is not the configured identity bea") } });
  }
  expect(await f.store.list({ family: "user-vector" })).toMatchObject({ status: "ok", result: { status: "absent" } });
  f.identity("test-user");
  for (const { reference, version } of documents) expect(success(await f.store.read({ reference })).version, reference.kind).toBe(version);
});

it("has its tip read with the state token under its owner's name, without asking who is reading", async () => {
  const f = await readSessionFixture();
  await seed(f, own, document("It can wait."));
  f.identity("bea");
  await seed(f, recordReferences["user-vector/direction"](person("bea")), document("Not mine."));
  const [beas, users] = (await f.exec("git", ["for-each-ref", "--format=%(objectname)", "refs/arc/user/*/direction"])).stdout.trim().split("\n");
  const store = createRefStore({ ...f.ports, identity: async () => { throw new Error("The version read asked for an identity"); } });
  const read = await store.versionWithDocuments?.();
  if (read === undefined) throw new Error("The store gives no documents beside its version");
  expect(success(read).documents).toEqual(expect.arrayContaining([
    { kind: "user-vector/direction", owner: "bea", tip: beas }, { kind: "user-vector/direction", owner: "test-user", tip: users }]));
});
