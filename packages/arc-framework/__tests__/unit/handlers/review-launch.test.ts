import { expect, it } from "vitest";
import { handleReviewRequestSchema } from "../../../src/handlers/review-request-schema.js";
import { HELP_GROUPS } from "../../../src/lib/cli-help-content.js";
import { REVIEW_LAUNCH_REQUEST_SCHEMA_ID } from "../../../src/scripts/review-gate/request-command-schemas.js";

it("discovers the launch request schema in the Run and respond group", () => {
  const output: string[] = [];
  handleReviewRequestSchema(REVIEW_LAUNCH_REQUEST_SCHEMA_ID, undefined, {
    write: value => output.push(value), setExitCode: () => {},
  });
  expect(JSON.parse(output.join(""))).toMatchObject({
    rootId: "urn:arc:schema:review-launch-request",
    schemas: { "review-launch-request": { properties: { sizedAt: {}, marks: {} } } },
  });
  expect(HELP_GROUPS.review?.find(([group]) => group === "Run and respond:")?.[1]).toContain("launch");
});
