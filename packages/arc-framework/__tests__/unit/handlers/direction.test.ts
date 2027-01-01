/** `arc direction` prints the whole order, or says in one line why there is none, in text and in JSON */
import { describe, expect, it } from "vitest";
import { handleDirection, handleDirectionTidy } from "../../../src/handlers/direction.js";
import { DirectionResultSchema } from "../../../src/lib/direction/result.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { directionConflict, directionReference, entryText, fileConflicts, outcomeText } from "../../helpers/direction-document.js";
import { saveDirection } from "../../helpers/direction-states.js";
import { assertSchemaAccepts } from "../../helpers/schema-assertion.js";
import { createProject } from "../lib/direction/project-fixture.js";

async function run(store: Store, json = false) {
  let stdout = "", stderr = "", exit = -1;
  await handleDirection({ json }, undefined, { store, identity: "test-user", cwd: "/repo", now: () => new Date(2026, 11, 30, 12),
    output: { stdout: text => { stdout += text; }, stderr: text => { stderr += text; }, exit: code => { exit = code; } } });
  return { stdout, stderr, exit };
}
const result = ({ stdout }: { stdout: string }) => assertSchemaAccepts(DirectionResultSchema, JSON.parse(stdout));

describe("arc direction", () => {
  it("prints the document's version and when it was confirmed, then every item with its ID and version", async () => {
    const project = createProject(), many = Array.from({ length: 12 }, (_, index) => entryText(`b00000${index + 10}`, `Work ${index + 1}`)).join("");
    const document = await project.seed(directionReference, `# Direction\n\n- _Order confirmed:_ \`2026-12-01\`\n\n${outcomeText("aaaaaaaa", "Goal")}${many}`);
    const { stdout, stderr, exit } = await run(project.store), json = result(await run(project.store, true));
    if (json.state === "refused" || json.direction.kind !== "readable") throw new Error("Expected an order");
    const [group] = json.direction.groups, lines = stdout.split("\n");
    expect({ stderr, exit }).toEqual({ stderr: "", exit: 0 });
    expect(lines.slice(0, 4)).toEqual([`Direction at version ${document.version}, confirmed on 2026-12-01.`, "", `**1. Goal** · 0 Now, 0 Next, 12 Later · aaaaaaaa ${group?.outcome?.version}`, ""]);
    expect(lines.slice(4, 27).join("\n")).toBe(group?.entries.map(({ id, version }, index) => `${index + 1}. Work ${index + 1} · Later · ${id} ${version}`).join("\n\n"));
    expect(json.confirmation).toEqual({ due: false });
  });

  it.each([{ line: "", said: "never confirmed", reason: "undated" }, { line: "- _Order confirmed:_ `unconfirmed`\n\n", said: "not confirmed since a merge changed it", reason: "unconfirmed" }])(
    "says that the order is $said", async ({ line, said, reason }) => {
      const project = createProject();
      await project.seed(directionReference, `# Direction\n\n${line}${entryText("a0000001", "Work")}`);
      expect((await run(project.store)).stdout).toMatch(new RegExp(`^Direction at version \\S+, ${said}\\.\\n`, "u"));
      expect(result(await run(project.store, true))).toMatchObject({ confirmation: { due: true, reason } });
    });

  it("says what the project view says when nobody has written an order, and exits 0", async () => {
    const { store } = createProject();
    expect(await run(store)).toEqual({ exit: 0, stderr: "", stdout: "No direction is written yet. arc route --to project-direction adds a first entry, and its --template prints the shape.\n" });
    expect(await run(store, true)).toMatchObject({ exit: 0, stderr: "" });
  });

  it.each([undefined, "a0000001"])("shows the conflict of an empty current order for subject %s", async id => {
    const project = createProject();
    await project.seed(directionReference, "# Direction\n\n## No outcome\n");
    await fileConflicts(project.store, directionConflict("open", id));
    const store: Store = Object.assign(Object.create(project.store) as Store, { list: () => Promise.reject(new Error("Units cannot be read")) });
    const { stdout, exit } = await run(store);
    expect(exit).toBe(0);
    expect(stdout).toContain("arc save --resolve project-vector/project/project/open");
    expect(stdout).not.toContain("No direction is written");
  });

  it("names the repair of a document that cannot be read, and exits 1", async () => {
    const { store } = createProject(), broken = Object.assign(Object.create(store) as Store, { read: async () => ({ status: "refused",
      refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project", condition: "It is damaged.", remedy: { text: "Repair it." } } }) });
    expect(await run(broken)).toEqual({ exit: 1, stdout: "", stderr: "Error [direction-unreadable]: It is damaged. Repair it.\n" });
    const json = await run(broken, true);
    expect({ ...json, stdout: "" }).toEqual({ exit: 1, stdout: "", stderr: "" });
    expect(result(json)).toMatchObject({ state: "refused", code: "direction-unreadable", reason: "It is damaged.", remedy: { text: "Repair it." } });
  });
});

it("tidy exits 1 for an unread unit only when it blocks removal", async () => {
  const project = createProject();
  await project.add("one", "shipped");
  await project.add("open", "building");
  const store: Store = Object.assign(Object.create(project.store) as Store, { list: async (input: Parameters<Store["list"]>[0]) => {
    const read = await project.store.list(input);
    return input.kind !== "work-item/meta" || read.status === "refused" ? read
      : { status: "ok", result: { ...read.result, missed: true } };
  } });
  const tidy = async (source: Store) => {
    let exit = -1;
    await handleDirectionTidy({ json: true }, undefined, { store: source, identity: "test-user", cwd: "/repo",
      output: { stdout: () => {}, stderr: () => {}, exit: code => { exit = code; } } });
    return exit;
  };
  await project.seed(directionReference, entryText("a0000001", "Open", ["open"]) + entryText("a0000002", "Unknown", ["unknown"]));
  expect(await tidy(store)).toBe(0);
  await saveDirection(project.store, () => entryText("a0000003", "Delivered", ["one"]));
  expect(await tidy(store)).toBe(1);
  expect(await tidy(project.store)).toBe(0);
});
