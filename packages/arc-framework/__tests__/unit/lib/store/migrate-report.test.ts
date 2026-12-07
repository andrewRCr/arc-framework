/** Retained migration reports describe only supported ref effects. */
import { expect, it } from "vitest";
import { MigrateReportSchema } from "../../../../src/lib/store/commands.js";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../helpers/schema-assertion.js";

it("accepts copy, merge, and delete rows and refuses create rows", () => {
  const report = { move: "remote", notices: [], refs: ["copy", "merge", "delete"].map(action => ({
    ref: "refs/arc/project/registry", scope: "project", action,
  })) };
  expect(assertSchemaAccepts(MigrateReportSchema, report)).toEqual(report);
  assertSchemaRefuses(MigrateReportSchema, { ...report,
    refs: [{ ref: "refs/arc/project/registry", scope: "project", action: "create" }],
  }, ["refs", 0, "action"]);
});
