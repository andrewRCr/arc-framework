/** Live decomposition authority and shipped methodology synchronization boundaries. */

import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { describe, expect, it } from "vitest";

import { shippedMethodForm } from "../../helpers/shipped-method-form.js";

const PACKAGE_ROOT = resolve(import.meta.dirname, "../../..");
const PROJECT_ROOT = resolve(PACKAGE_ROOT, "../..");

describe("decomposition v3 authority boundary", () => {
  it("keeps the shipped boundary-fit method and park workflow synchronized", () => {
    const packageMethod = readFileSync(join(PACKAGE_ROOT, "arc/system/methods/assess-boundary-fit.md"), "utf8");
    const projectMethod = readFileSync(
      join(PROJECT_ROOT, ".arc/system/methods/assess-boundary-fit.md"),
      "utf8",
    );
    const packagePark = readFileSync(
      join(PACKAGE_ROOT, "arc/system/workflows/arc/design-unit-lifecycle/park-design-unit.md"),
      "utf8",
    );
    const projectPark = readFileSync(
      join(PROJECT_ROOT, ".arc/system/workflows/arc/design-unit-lifecycle/park-design-unit.md"),
      "utf8",
    );

    expect(shippedMethodForm(projectMethod, "assess-boundary-fit")).toBe(packageMethod);
    const multiMemberPlacement =
      /Every decomposition with more than one new\s+member must select `cohort`, `subcohort`, or `at-cap`/u;
    expect(packageMethod).toMatch(multiMemberPlacement);
    expect(projectMethod).toMatch(multiMemberPlacement);
    expect(projectPark).toBe(packagePark);
  });
});
