/** Unit coverage for cross-work-unit entry schemas. */

import { describe, expect, expectTypeOf, it } from "vitest";
import { assertSchemaRefuses } from "../../helpers/schema-assertion.js";
import { z } from "zod";

import {
  CrossWuEntryParseSchema,
  CrossWuEntrySchema,
  type CrossWuEntry,
  type EntryParse,
} from "../../../src/lib/user-sync/schema.js";
import type { CrossWuShape } from "../../../src/lib/user-sync/types.js";

describe("CrossWuEntrySchema", () => {
  it.each(["Memories", "Errand", "Work Unit"] as const)("accepts the %s section", (section) => {
    const value = { section, key: "entry", raw: "preserved block" };

    expect(CrossWuEntrySchema.parse(value)).toEqual(value);
  });

  it.each([
    { section: "Unknown", key: "entry", raw: "preserved block" },
    { section: "Memories", key: "", raw: "preserved block" },
    { section: "Memories", key: "entry", raw: "" },
    { section: "Memories", key: "entry", raw: "preserved block", extra: true },
  ])("rejects an invalid entry %#", (value) => {
    assertSchemaRefuses(CrossWuEntrySchema, value);
  });
});

describe("CrossWuEntryParseSchema", () => {
  it("accepts the success arm", () => {
    const value = { ok: true, entry: { section: "Memories", key: "entry", raw: "preserved block" } } as const;

    expect(CrossWuEntryParseSchema.parse(value)).toEqual(value);
  });

  it("accepts the failure arm", () => {
    const value = { ok: false, reason: "malformed entry" } as const;

    expect(CrossWuEntryParseSchema.parse(value)).toEqual(value);
  });

  it.each([
    { ok: true, entry: { section: "Memories", key: "", raw: "preserved block" } },
    { ok: false, reason: "" },
    { ok: false, reason: "malformed entry", extra: true },
  ])("rejects an invalid parse outcome %#", (value) => {
    assertSchemaRefuses(CrossWuEntryParseSchema, value);
  });

  it("derives the public adapter types", () => {
    expectTypeOf<CrossWuEntry>().toEqualTypeOf<z.infer<typeof CrossWuEntrySchema>>();
    expectTypeOf<EntryParse>().toEqualTypeOf<z.infer<typeof CrossWuEntryParseSchema>>();
    expectTypeOf<CrossWuShape>().toEqualTypeOf<"working-memory" | "user-inbox">();
  });
});
