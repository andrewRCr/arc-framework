import { Ajv2020, type AnySchema } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { resolve } from "node:path";
import { readFile } from "node:fs/promises";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../helpers/schema-assertion.js";

import {
  createCommandInputRegistry,
  commandInputSchemaId,
  parseCommandInput,
  scanCommanderSource,
} from "../../../src/lib/command-input/index.js";
import { commandInputRegistrations } from "../../../src/command-input-registrations.js";

describe("command-input schema adapter and registry", () => {
  it("registers the archive edit path and machine output in one owned schema", () => {
    const registry = createCommandInputRegistry(commandInputRegistrations);
    const schema = registry.getCommand("edit");
    expect(schema).toBeDefined();
    expect(schema?.safeParse({ path: ".arc/completed/2026-q4/example.txt", json: true }).success).toBe(true);
    expect(schema?.safeParse({}).success).toBe(false);
  });

  it("parses equivalent argument and prompt values through one command-owned schema", () => {
    const schema = z.object({ name: z.string().trim().min(1) }).strict();

    expect(parseCommandInput(schema, { name: " example " }, "argument"))
      .toEqual({ kind: "resolved", value: { name: "example" }, source: "argument" });
    expect(parseCommandInput(schema, { name: " example " }, "prompt"))
      .toEqual({ kind: "resolved", value: { name: "example" }, source: "prompt" });
    expect(parseCommandInput(schema, { name: "" }, "argument"))
      .toMatchObject({ kind: "invalid", issues: [{ path: ["name"] }] });
  });

  it("registers reconcile input under the design-unit schema ID", () => {
    const registry = createCommandInputRegistry(commandInputRegistrations);
    const id = "command-design-unit-reconcile-input";
    expect(registry.meta(id)?.id).toBe(id);
    expect(registry.get(id)).toBe(registry.getCommand("design-unit reconcile"));
  });

  it("starts with only kernel identities and adds isolated canonical command schemas", () => {
    const empty = createCommandInputRegistry();
    expect(empty.ids()).toEqual([
      "priority",
      "remote-evidence",
      "remote-failure-reason",
      "slug",
      "work-class",
      "work-unit-state",
    ]);

    const schema = z.object({ value: z.string() });
    const registry = createCommandInputRegistry([{
      commandPath: "example create",
      aliases: ["example add"],
      schema,
    }]);

    expect(registry.ids()).toEqual([
      "command-example-create-input",
      "priority",
      "remote-evidence",
      "remote-failure-reason",
      "slug",
      "work-class",
      "work-unit-state",
    ]);
    expect(registry.getCommand("example create")).toBe(schema);
    expect(registry.getCommand("example add")).toBe(schema);
    expect(registry.meta("command-example-create-input")).toEqual({
      id: "command-example-create-input",
      version: 1,
      migrationPosture: "strict-current",
    });
  });

  it("registers every command-owned schema in the live Commander tree", async () => {
    const cliText = await readFile(resolve(import.meta.dirname, "../../../src/cli.ts"), "utf8");
    const source = scanCommanderSource({ file: "cli.ts", sourceText: cliText });
    const flagOnlySchemaPaths = [
      "check increment",
      "check pre-commit",
      "check segment",
      "delivery compose",
      "delivery plan abandon",
      "delivery plan inventory schema",
      "direction",
      "direction history",
      "direction tidy",
      "errand next",
      "errand queue",
      "selection",
      "schema list",
      "schema install",
    ];
    const expectedPaths = source.commands
      .filter((command) => command.path !== "release commit" && command.path !== "release push")
      .filter((command) => flagOnlySchemaPaths.includes(command.path)
        || command.operands.length > 0
        || command.options.some((option) => option.valueName !== null))
      .map((command) => command.path)
      .sort();
    const registeredPaths = commandInputRegistrations.map((registration) => registration.commandPath).sort();

    expect(registeredPaths).toEqual(expectedPaths);

    const registry = createCommandInputRegistry(commandInputRegistrations);
    expect(registry.ids()).toEqual([
      ...expectedPaths.map(commandInputSchemaId),
      "priority",
      "remote-evidence",
      "remote-failure-reason",
      "slug",
      "work-class",
      "work-unit-state",
    ].sort());
  });

  it("preserves stub cohort-path acceptance in the JSON Schema projection", () => {
    const registry = createCommandInputRegistry(commandInputRegistrations);
    const runtime = registry.getCommand("stub");
    if (runtime === undefined) throw new Error("Missing stub command schema");

    const bundle = registry.toJSONSchema({ io: "output" });
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    for (const schema of Object.values(bundle.schemas)) ajv.addSchema(schema as AnySchema);
    const projected = ajv.getSchema("urn:arc:schema:command-stub-input");
    if (projected === undefined) throw new Error("Missing projected stub command schema");

    const base = { name: "member", commitment: "planned", priority: "P1" };
    for (const { cohort, accepted } of [
      { cohort: "parent", accepted: true },
      { cohort: "parent/child", accepted: true },
      { cohort: "parent/child/grandchild", accepted: false },
      { cohort: "../../escape", accepted: false },
    ]) {
      const input = { ...base, cohort };
      if (accepted) assertSchemaAccepts(runtime, input);
      else assertSchemaRefuses(runtime, input);
      expect(projected(input) as boolean, `${cohort}: projected ${JSON.stringify(projected.errors)}`).toBe(accepted);
    }
  });
});
