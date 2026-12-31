/** the registered entry commands pass every option for a direction document on, and say in words what they did to it */
import { expect, it } from "vitest";
import { RouteResultSchema } from "../../src/lib/inbox/route.js";
import { DIRECTION, directionNow, directionText, idOf, orderIn, seedDirection } from "../helpers/direction-commands.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { repairCli, repairCliFixture } from "../helpers/repair-cli.js";
import { assertSchemaAccepts } from "../helpers/schema-assertion.js";

async function direction(order: string) {
  const f = await repairCliFixture();
  await seedDirection(f.h, directionText(order));
  return { f, order: async () => orderIn(await directionNow(f.h)), arc: (args: readonly string[], stdin?: string) => repairCli(f, args, stdin === undefined ? {} : { stdin }) };
}

it("adds an item from standard input at the place that each option gives", async () => {
  const { order, arc } = await direction("a 1 2 | b"), add = (title: string, ...place: string[]) => arc(["route", "--to", DIRECTION, ...place], title);
  for (const [title, ...place] of [["### Third", "--before", idOf("2")], ["### Fourth", "--after", idOf("2")], ["### Fifth", "--under", idOf("b")], ["### Sixth", "--under", "none"], ["## Seventh"]] as const) {
    const added = await add(title, ...place);
    expect(added).toMatchObject({ exitCode: 0, result: { state: "routed", destination: { list: DIRECTION } } });
    assertSchemaAccepts(RouteResultSchema, added.result);
  }
  expect(await order()).toBe("a 1 Third 2 Fourth | b Fifth | Seventh | last Sixth");
  expect(await add("### Lost", "--before", idOf("9"))).toMatchObject({ exitCode: 1, result: { state: "refused", code: "place-gone" } });
  expect(await arc(["route", "--to", "project", "--under", "none"], "### **Lost**")).toMatchObject({ exitCode: 1, result: { state: "refused", code: "invalid-input" } });
  const printed = await arc(["route", "--to", DIRECTION, "--template"]);
  expect(printed).toMatchObject({ exitCode: 0, result: { state: "template", template: expect.stringMatching(/^### /u), outcome: { template: expect.stringMatching(/^## /u) } } });
  assertSchemaAccepts(RouteResultSchema, printed.result);
}, 6 * CALL_LIMIT);
