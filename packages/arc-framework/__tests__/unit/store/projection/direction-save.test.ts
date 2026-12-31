/** the day that a save puts on a direction document's order: the machine's own at the save, for the store's replay of it too */
import { afterEach, describe, expect, it } from "vitest";
import { createKindRegistry } from "../../../../src/lib/store/registry.js";
import { PRODUCTION_REGISTRATIONS } from "../../../../src/lib/store/kinds/registrations.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { writeBackFile } from "../../../../src/lib/store/projection/read-back.js";
import { createReferenceFixture } from "../../../helpers/store/reference-fixture.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { createWriteBackFixture } from "../../../helpers/store/projection/write-back-fixture.js";

const fixtures: Awaited<ReturnType<typeof createWriteBackFixture>>[] = [];
afterEach(async () => { await Promise.all(fixtures.splice(0).map(fixture => fixture.dispose())); });

const document = (confirmed: string, ...entries: readonly string[]) => `# Direction: the project's order\n\n- _Order confirmed:_ \`${confirmed}\`\n\n## Ready by spring\n\n- _Id:_ \`aaaaaaaa\`\n`
  + entries.map(entry => `\n${entry}`).join("");
const shared = "### A shared inbox\n\n- _Id:_ `00000001`\n", help = "### Tidy the help\n\n- _Id:_ `00000002`\n";
/** half an hour before midnight on the machine's own calendar, which may be the next day elsewhere, in a year that no real clock
 * shows yet */
const evening = () => new Date(2099, 11, 30, 23, 30), midnight = () => new Date(2099, 11, 31, 0, 0);

/** save an edit of a stored document with this clock */
async function save(before: string, after: string, now: () => Date): Promise<string> {
  const { parser } = createKindRegistry(PRODUCTION_REGISTRATIONS)["project-vector/direction"];
  const source = createReferenceFixture({}, { "project-vector/direction": { parser } });
  await seed(source, source.reference("project-registry/identity"));
  const fixture = await createWriteBackFixture({ kind: "project-vector/direction", content: before, fixture: source });
  fixtures.push(fixture);
  await fixture.edit(after);
  const { result } = await writeBackFile({ ...fixture.context, now }, fixture.index, fixture.request);
  expect(fixture.reports).toEqual([]);
  expect(result.answer).toBe("taken-in");
  const { content } = success(await fixture.store.read({ reference: fixture.entry.reference }));
  expect(parseStampedFile(await fixture.file()).content).toBe(content);
  return content;
}

describe("the day on an order", () => {
  it("is the machine's local date when an item moved", async () => {
    expect(await save(document("2026-01-05", shared, help), document("2026-01-05", help, shared), evening)).toBe(document("2099-12-30", help, shared));
  });

  it("is left alone when only text changed", async () => {
    expect(await save(document("2026-01-05", shared, help), document("2026-01-05", shared, help.replace("help", "command help")), evening))
      .toBe(document("2026-01-05", shared, help.replace("help", "command help")));
  });

  it("stays a question until the person types a date over it", async () => {
    expect(await save(document("unconfirmed", shared, help), document("unconfirmed", help, shared), evening)).toBe(document("unconfirmed", help, shared));
    expect(await save(document("unconfirmed", shared, help), document("2026-12-29", help, shared), evening)).toBe(document("2026-12-29", help, shared));
  });

  it("is one day through the whole save when midnight passes during it", async () => {
    const clock = [evening(), midnight(), new Date(2100, 0, 1)];
    const content = await save(document("2026-01-05", shared, help), document("2026-01-05", help, shared), () => clock.length > 1 ? clock.shift()! : clock[0]!);
    expect([document("2099-12-30", help, shared), document("2099-12-31", help, shared)]).toContain(content);
  });
});
