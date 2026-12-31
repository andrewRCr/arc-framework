import { resolve } from "node:path";

import { Command } from "commander";
import { beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import {
  buildRepositoryCommandInputInventory,
  buildRepositoryCommandInputInventoryFromSnapshot,
  loadRepositoryCommandInputSnapshot,
  renderCommandInputInventory,
} from "../../../src/lib/command-input/repository-inventory.js";
import { NO_INPUT_MATRIX } from "../../fixtures/command-input/no-input-matrix.js";
import {
  commandInputPolicyDeclarations,
  commandInputRegistrations,
} from "../../../src/command-input-registrations.js";
import { addEntryOptions } from "../../../src/lib/command-input/entry-options.js";
import type { CommandInputDeclaration } from "../../../src/lib/command-input/declaration.js";

const REPOSITORY_SCAN_TIMEOUT = 30_000;

const sourceRoot = resolve(import.meta.dirname, "../../../src");

describe("repository command-input inventory", () => {
  let snapshot!: Awaited<ReturnType<typeof loadRepositoryCommandInputSnapshot>>;
  let inventory!: Awaited<ReturnType<typeof buildRepositoryCommandInputInventory>>;

  beforeAll(async () => {
    snapshot = await loadRepositoryCommandInputSnapshot(sourceRoot);
    inventory = buildRepositoryCommandInputInventoryFromSnapshot(
      snapshot,
      commandInputRegistrations,
      commandInputPolicyDeclarations,
    );
  }, REPOSITORY_SCAN_TIMEOUT);

  it("reconciles every live syntax site and declared interaction use", () => {
    const syntaxCount = snapshot.source.commands.reduce(
      (count, command) => count + command.operands.length + command.options.length,
      0,
    );
    const declaredInteractionCount = commandInputPolicyDeclarations.reduce(
      (count, declaration) => count + declaration.sites.filter(
        (site) => site.origin === "prompt" || ("interaction" in site.source && site.source.interaction !== undefined),
      ).length,
      0,
    );
    const declaredSemanticSites = inventory.entries
      .filter((entry) => entry.origin === "declaration" && !entry.siteId.startsWith("interaction."))
      .map((entry) => entry.identity);

    expect(inventory.entries).toHaveLength(
      syntaxCount + declaredInteractionCount + declaredSemanticSites.length,
    );
    expect(declaredSemanticSites).toEqual([
      "agenda:semantic.interaction-context",
      "status:semantic.interaction-context",
    ]);
    expect(inventory.entries).toEqual(expect.arrayContaining([
      expect.objectContaining({ identity: "status:option.conflicts", schemaField: "conflicts" }),
      expect.objectContaining({ identity: "pause:option.no-waits-on", schemaField: "waitsOn" }),
      expect.objectContaining({ identity: "pause:option.no-resume-notes", schemaField: "resumeNotes" }),
      expect.objectContaining({ identity: "pause:option.no-open", schemaField: "open" }),
      expect.objectContaining({ identity: "handover:option.to", schemaField: "to" }),
      expect.objectContaining({
        identity: "task close:operand.ids",
        schemaField: "ids",
      }),
      expect.objectContaining({
        identity: "task close:option.commit",
        schemaField: "commit",
      }),
      expect.objectContaining({
        identity: "task defer:operand.id",
        schemaField: "id",
      }),
      expect.objectContaining({
        identity: "task uncapture:operand.ids",
        schemaField: "ids",
      }),
      expect.objectContaining({
        identity: "task uncapture:option.commit",
        schemaField: "commit",
      }),
      expect.objectContaining({
        identity: "init:option.name",
        schemaField: "projectName",
      }),
      expect.objectContaining({
        identity: "init:option.pm-mode",
        schemaField: "pmMode",
      }),
      expect.objectContaining({
        identity: "init:option.team",
        schemaField: "teamMode",
      }),
      expect.objectContaining({
        identity: "delivery plan from-tasks:option.design-inventory",
        acquisition: "handler-required",
        schemaOwnership: "owned",
        schemaField: "designInventory",
      }),
      expect.objectContaining({
        identity: "delivery plan from-tasks:option.task-list",
        acquisition: "safe-default",
        schemaOwnership: "owned",
        schemaField: "taskList",
        noInput: "use-default",
      }),
      expect.objectContaining({
        identity: "delivery plan from-branch:option.design-inventory",
        acquisition: "handler-required",
        schemaOwnership: "owned",
        schemaField: "designInventory",
      }),
      expect.objectContaining({
        identity: "delivery compose:option.landed-prefix",
        acquisition: "required-evidence",
        schemaOwnership: "owned",
        schemaField: "landedPrefix",
      }),
      expect.objectContaining({
        identity: "delivery compose:option.json",
        schemaOwnership: "owned",
        schemaField: "json",
      }),
      expect.objectContaining({
        identity: "delivery plan abandon:option.json",
        schemaOwnership: "owned",
        schemaField: "json",
      }),
      expect.objectContaining({
        identity: "review change-request resolve:option.head-ref",
        acquisition: "parser-required",
      }),
      expect.objectContaining({
        identity: "review change-request resolve:option.head-sha",
        acquisition: "parser-required",
      }),
    ]));
    expect(new Set(inventory.entries.map((entry) => entry.identity)).size).toBe(inventory.entries.length);
    expect(inventory.entries.map((entry) => entry.identity)).toEqual(
      [...inventory.entries.map((entry) => entry.identity)].sort(),
    );
  });

  it.each(["inbox", "route", "entry edit", "entry split", "entry remove", "entry removals", "direction", "direction check", "direction history", "direction confirm", "direction tidy"])("gives every input of %s a field in its schema", path => {
    const command = snapshot.source.commands.find(candidate => candidate.path === path);
    const registration = commandInputRegistrations.find(({ commandPath }) => commandPath === path);
    if (command === undefined || !(registration?.schema instanceof z.ZodObject)) throw new Error(`${path} has no registered inputs`);
    const names = command.options.map(({ flags }) => /--([a-z-]+)/u.exec(flags)?.[1] ?? flags);
    const fields: Record<string, string> = registration.schemaFields ?? {};
    expect(Object.keys(fields).sort()).toEqual([...command.operands.map(({ name }) => `operand.${name}`), ...names.map(name => `option.${name}`)].sort());
    expect(Object.values(fields).sort()).toEqual(Object.keys(registration.schema.shape).sort());
    if (path !== "route" && path !== "entry edit") return;
    for (const option of addEntryOptions(new Command()).options) {
      expect(fields[`option.${option.name()}`]).toBe(option.attributeName());
    }
  });

  it("excludes rejection-only review JSON flags from accepted inputs", () => {
    const rejectedPaths = [
      "review merge-method resolve",
      "review changeset resolve",
      "review report",
      "review terminus accept",
    ];
    for (const path of rejectedPaths) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.options.some((option) => option.flags === "--json"), path).toBe(false);
      expect(inventory.entries.some((entry) => entry.identity === `${path}:option.json`), path).toBe(false);
    }
    // a result that reads first takes the flag that prints its JSON instead
    for (const path of ["review change-request resolve", "review status", "review resolve", "review checks await",
      "review pre-publication", "integrate checkpoint", "integrate merge", "base merge"]) {
      expect(inventory.entries.find((entry) => entry.identity === `${path}:option.json`)?.acquisition, path).toBe("optional");
    }
  });

  it("joins all seven start confirmations to their own declared callers", () => {
    const questions = inventory.entries.filter((entry) => entry.commandPath === "start" && entry.origin === "prompt");
    expect(questions.map((entry) => ({ id: entry.siteId, noInput: entry.noInput, callee: "callee" in entry.liveSource ? entry.liveSource.callee : undefined })))
      .toEqual([
        { id: "safety.indeterminate-lifecycle", noInput: "refuse", callee: "confirmStep" },
        { id: "prompt.start.create-new", noInput: "proceed", callee: "confirmStep" },
        { id: "prompt.start.graduate-here", noInput: "proceed", callee: "confirmStep" },
        { id: "prompt.start.graduate-worktree", noInput: "proceed", callee: "confirmStep" },
        { id: "prompt.start.resume-here", noInput: "proceed", callee: "confirmStep" },
        { id: "prompt.start.resume-worktree", noInput: "proceed", callee: "confirmStep" },
        { id: "prompt.start.cold-start", noInput: "proceed", callee: "prompt" },
      ].sort((left, right) => left.id.localeCompare(right.id)));
  });

  it("requires every discovered interaction policy to come from a command-owned declaration", () => {
    const declared = new Set(commandInputPolicyDeclarations.flatMap((declaration) => declaration.sites.flatMap(
      (site) => {
        if (site.origin === "prompt") return [site.id];
        if (!("interaction" in site.source) || site.source.interaction === undefined) return [];
        const { interaction } = site.source;
        return [
          `${site.source.file}|${interaction.kind}|${interaction.callee}|${String(interaction.occurrence)}`,
        ];
      },
    )));
    const counts = new Map<string, number>();
    const missing = snapshot.source.interactions.flatMap((site) => {
      if (site.declaredId !== undefined) return declared.has(site.declaredId) ? [] : [site.declaredId];
      const base = `${site.file}|${site.kind}|${site.callee}`;
      const occurrence = (counts.get(base) ?? 0) + 1;
      counts.set(base, occurrence);
      const selector = `${base}|${String(occurrence)}`;
      return declared.has(selector) ? [] : [selector];
    });

    expect(missing).toEqual([]);
  });

  it("requires semantic syntax policy to come from a command-owned declaration", () => {
    const declared = new Set(commandInputPolicyDeclarations.flatMap((declaration) => declaration.sites
      .filter((site) => site.origin === "syntax")
      .map((site) => `${declaration.commandPath}:${site.id}`)));
    const semanticSyntax = inventory.entries
      .filter((entry) => entry.origin === "syntax")
      .filter((entry) => [
        "safe-default",
        "machine-mode",
        "protected-confirmation",
        "opaque-passthrough",
      ].includes(entry.acquisition))
      .map((entry) => entry.identity);

    expect(semanticSyntax.filter((identity) => !declared.has(identity))).toEqual([]);
  });

  it("routes every machine-readable command through the interaction-context adapter", () => {
    const machineCommands = new Set(inventory.entries
      .filter((entry) => entry.acquisition === "machine-mode")
      .map((entry) => entry.commandPath));
    const bypasses = snapshot.source.commands
      .filter((command) => machineCommands.has(command.path))
      .filter((command) => command.action?.interactionContext !== true)
      .map((command) => command.path);

    expect(bypasses).toEqual([]);
  });

  it("routes merge-lock JSON commands under a constant machine-mode policy", () => {
    for (const path of ["merge lock resolve", "merge lock hold", "merge lock release"]) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.action?.interactionContext, path).toBe(true);
      expect(command?.action?.constantMachineMode, path).toBe(true);
    }
  });

  it("routes review resolve-family JSON commands under a constant machine-mode policy", () => {
    for (const path of [
      "review resolve", "review merge-method resolve", "review checks await",
      "review readiness", "review changeset resolve", "review launch",
    ]) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.action?.interactionContext, path).toBe(true);
      expect(command?.action?.constantMachineMode, path).toBe(true);
    }
  });

  it("routes hosted review JSON commands under a constant machine-mode policy", () => {
    for (const path of [
      "review hosted request", "review hosted await", "review hosted settle", "review hosted dismiss",
    ]) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.action?.interactionContext, path).toBe(true);
      expect(command?.action?.constantMachineMode, path).toBe(true);
    }
  });

  it("routes local review and response JSON commands under a constant machine-mode policy", () => {
    for (const path of [
      "review local prepare", "review local attest", "review local resume",
      "review respond", "review reduce",
    ]) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.action?.interactionContext, path).toBe(true);
      expect(command?.action?.constantMachineMode, path).toBe(true);
    }
  });

  it("declares JSON mode on attest, publish, rename, and locus", () => {
    for (const path of ["attest", "publish", "rename", "locus"]) {
      expect(inventory.entries.find((entry) => entry.identity === `${path}:option.json`)?.acquisition, path)
        .toBe("machine-mode");
    }
    const locus = snapshot.source.commands.find((entry) => entry.path === "locus");
    expect(locus?.action?.interactionContext).toBe(true);
  });

  it("routes value-bearing human-output commands through the interaction adapter", () => {
    for (const path of ["config validate", "release setup print-patterns", "log standalone"]) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.action?.interactionContext, path).toBe(true);
    }
  });

  it("routes release opt-in and opt-out through the interaction adapter", () => {
    for (const path of ["release opt-in", "release opt-out"]) {
      const command = snapshot.source.commands.find((entry) => entry.path === path);
      expect(command?.action?.interactionContext, path).toBe(true);
    }
  });

  it("routes every terminal-prompt subprocess command through the interaction-context adapter", () => {
    const subprocessCommands = new Set(inventory.entries
      .filter((entry) => entry.subprocess === "terminal-prompts")
      .map((entry) => entry.commandPath));
    const bypasses = snapshot.source.commands
      .filter((command) => subprocessCommands.has(command.path))
      .filter((command) => command.action?.interactionContext !== true)
      .map((command) => command.path);

    expect(bypasses).toEqual([]);
  });

  it("classifies runner protocol stdin independently of terminal input for every check form", () => {
    const runnerSites = inventory.entries
      .filter(entry => entry.siteId === "interaction.lib-checks-runner-session-process.ts-subprocess-execa-1")
      .map(entry => ({ command: entry.commandPath, stdin: entry.subprocess, noInput: entry.noInput }));
    expect(runnerSites).toEqual(["check gate", "check increment", "check new-head", "check pre-commit", "check pre-push",
      "check run", "check segment"].map(command => ({ command, stdin: "explicit-stdin", noInput: "same" })));
  });

  it("assigns the byte-preserving raw Git boundary to its command families", () => {
    const rawGitCommands = inventory.entries
      .filter((entry) => entry.siteId === "interaction.lib-git-process-executor.ts-subprocess-execa-2")
      .map((entry) => entry.commandPath)
      .sort();

    expect(rawGitCommands).toEqual([
      "abandon",
      "activate",
      "archive",
      "attest",
      "base merge",
      "candidate applicability resolve",
      "deactivate",
      "decompose",
      "delivery compose",
      "delivery eligibility close",
      "delivery eligibility prepare",
      "delivery entry inspect",
      "delivery land apply",
      "delivery land prepare",
      "delivery native land-prepare",
      "delivery native land-release",
      "delivery native land-select",
      "delivery native land-status",
      "delivery native land-submit",
      "delivery native link",
      "delivery native observe",
      "delivery native unlink",
      "delivery plan abandon",
      "delivery plan from-branch",
      "delivery plan from-tasks",
      "delivery position",
      "delivery publish",
      "delivery reconcile",
      "delivery refresh execute",
      "delivery rematerialize",
      "delivery rewrite",
      "delivery teardown",
      "delivery top-remedy",
      "demote",
      "design-unit reconcile",
      "finalize",
      "handover",
      "integrate checkpoint",
      "integrate merge",
      "materialize",
      "pause",
      "promote",
      "publish",
      "release commit",
      "rename",
      "reopen",
      "repoint-design",
      "resume",
      "review change-request resolve",
      "review changeset resolve",
      "review pre-publication",
      "review status",
      "review terminus accept",
      "set-class",
      "set-priority",
      "set-stage",
      "start",
      "status",
      "store conflict",
      "store migrate",
      "store remote",
      "store repair-review-roots",
      "stub",
      "task close",
      "task defer",
      "task uncapture",
      "teardown",
      "user reconcile-references",
    ]);
  });

  it("assigns the post-action development build refresh to its head-moving command families", () => {
    const refreshCommands = inventory.entries
      .filter((entry) => entry.siteId === "interaction.lib-dev-check.ts-subprocess-execfile-1")
      .map((entry) => entry.commandPath)
      .sort();

    expect(refreshCommands).toEqual([
      "base merge",
      "delivery review-fix continue",
      "errand close",
      "errand open",
    ]);
  });

  it("assigns the close-stdin hosted GitHub boundary to every reachable command family", () => {
    const hostedCommands = inventory.entries
      .filter((entry) => entry.siteId === "interaction.scripts-review-gate-hosted-gh-process.ts-subprocess-execa-1")
      .map((entry) => entry.commandPath)
      .sort();

    expect(hostedCommands).toEqual([
      "delivery native land-prepare",
      "delivery native land-release",
      "delivery native land-select",
      "delivery native land-status",
      "delivery native land-submit",
      "delivery native link",
      "delivery native observe",
      "delivery native unlink",
      "delivery refresh execute",
      "delivery top-remedy",
      "integrate checkpoint",
      "integrate merge",
      "review",
      "review pre-publication",
      "review status",
      "review terminus accept",
    ]);
  });

  it("routes lifecycle and errand command boundaries through the interaction-context adapter", () => {
    const adapterCommands = new Map(snapshot.source.commands.map((command) => [
      command.path,
      command.action?.interactionContext === true,
    ]));
    const expected = [
      "decompose",
      "rename",
      "demote",
      "resume",
      "materialize",
      "activate",
      "deactivate",
      "publish",
      "reopen",
      "archive",
      "teardown",
      "set-class",
      "set-priority",
      "set-stage",
      "finalize",
      "repoint-design",
      "pause",
      "handover",
      "task close",
      "task defer",
      "task uncapture",
    ];

    expect(expected.filter((command) => adapterCommands.get(command) !== true)).toEqual([]);
  });

  it("renders a stable descriptive table without writing a tracked artifact", () => {
    const rendered = renderCommandInputInventory(inventory);

    expect(rendered).toMatch(/^identity\torigin\tacquisition\tschema\tno-input\tsubprocess\tmutation-boundary\n/u);
    expect(rendered).toContain("release commit:operand.args\tsyntax\topaque-passthrough\topaque");
    expect(rendered.endsWith("\n")).toBe(true);
  });

  it("maps every schema-owned inventory site to a real command-schema field", () => {
    const propertiesByCommand = new Map(commandInputRegistrations.map((registration) => {
      const schema = z.toJSONSchema(registration.schema) as { properties?: Readonly<Record<string, unknown>> };
      return [registration.commandPath, new Set(Object.keys(schema.properties ?? {}))] as const;
    }));

    const mismatches = inventory.entries
      .filter((entry) => entry.schemaOwnership === "owned")
      .filter((entry) => !propertiesByCommand.get(entry.commandPath)?.has(entry.schemaField ?? ""))
      .map((entry) => `${entry.identity} -> ${String(entry.schemaField)}`);

    expect(mismatches).toEqual([]);
  });

  it("maps every registered syntax site to a real command-schema field", () => {
    const mismatches = commandInputRegistrations.flatMap((registration) => {
      const schema = z.toJSONSchema(registration.schema) as { properties?: Readonly<Record<string, unknown>> };
      const properties = new Set(Object.keys(schema.properties ?? {}));
      return Object.entries(registration.schemaFields ?? {})
        .filter(([, field]) => !properties.has(field))
        .map(([site, field]) => `${registration.commandPath}:${site} -> ${field}`);
    });

    expect(mismatches).toEqual([]);
  });

  it("represents every command-schema field in the authoritative inventory", () => {
    const represented = new Map<string, Set<string>>();
    for (const entry of inventory.entries.filter((candidate) => candidate.schemaOwnership === "owned")) {
      const fields = represented.get(entry.commandPath) ?? new Set<string>();
      fields.add(entry.schemaField ?? "");
      represented.set(entry.commandPath, fields);
    }
    const missing = commandInputRegistrations.flatMap((registration) => {
      const schema = z.toJSONSchema(registration.schema) as { properties?: Readonly<Record<string, unknown>> };
      return Object.keys(schema.properties ?? {})
        .filter((field) => !represented.get(registration.commandPath)?.has(field))
        .map((field) => `${registration.commandPath}:${field}`);
    });

    expect(missing).toEqual([]);
  });

  it("retains one matrix entry for every non-prompt interaction command", () => {
    const interactionCommands = new Set(inventory.entries
      .filter((entry) => entry.siteId.startsWith("interaction.") || entry.automationFlags.includes("--no-input"))
      .map((entry) => entry.commandPath));
    const promptCommands = new Set(NO_INPUT_MATRIX.filter((entry) => entry.promptSite !== undefined || entry.upstreamRefusalFor !== undefined)
      .map((entry) => entry.commandPath));
    const plain = NO_INPUT_MATRIX.filter((entry) => entry.promptSite === undefined && entry.upstreamRefusalFor === undefined).map((entry) => entry.commandPath);
    expect(plain.sort()).toEqual([...interactionCommands].filter((path) => !promptCommands.has(path)).sort());
    for (const command of interactionCommands) {
      expect(NO_INPUT_MATRIX.some((entry) => entry.commandPath === command), command).toBe(true);
    }
  });

  it("reconciles named native prompt kinds and the sole upstream refusal exception", () => {
    const kinds = new Set(inventory.entries.filter((entry) => entry.origin === "prompt").map((entry) => entry.noInput));
    const upstream = NO_INPUT_MATRIX.filter((entry) => entry.upstreamRefusalFor !== undefined);
    expect(upstream.map((entry) => ({ command: entry.commandPath, site: entry.upstreamRefusalFor }))).toEqual([
      { command: "start", site: "safety.indeterminate-lifecycle" },
    ]);
    const cases = NO_INPUT_MATRIX.filter((entry) => entry.promptSite !== undefined || entry.upstreamRefusalFor !== undefined);
    const reached = cases.map((entry) => inventory.entries.find((site) =>
      site.commandPath === entry.commandPath && site.siteId === (entry.promptSite ?? entry.upstreamRefusalFor) && site.origin === "prompt"));
    expect(reached.every((site) => site !== undefined)).toBe(true);
    const refusal = inventory.entries.find((site) => site.commandPath === "start"
      && site.siteId === "safety.indeterminate-lifecycle");
    expect(refusal).toMatchObject({ origin: "prompt", noInput: "refuse" });
    expect([...new Set(reached.map((site) => site?.noInput))].sort()).toEqual([...kinds].sort());
  });

  it("rejects duplicate explicit policy ownership instead of silently taking the last declaration", () => {
    const command = snapshot.source.commands.find((candidate) => candidate.path === "status");
    const option = command?.options[0];
    expect(option).toBeDefined();
    const policy: CommandInputDeclaration = {
      commandPath: "status",
      aliases: [],
      sites: [{
        id: `option.${option?.flags.match(/--([a-z0-9-]+)/u)?.[1] ?? "unknown"}`,
        source: { file: option?.file ?? "cli.ts", line: option?.line ?? 1 },
        origin: "syntax",
        acquisition: "optional",
        schemaOwnership: "none",
        cancellation: "not-applicable",
        automation: { noInput: "same", flags: [], acceptedSyntax: [] },
        mutationBoundary: "status handler",
        subprocess: "none",
      }],
    };

    expect(() => buildRepositoryCommandInputInventoryFromSnapshot(
      snapshot,
      commandInputRegistrations,
      [...commandInputPolicyDeclarations, policy, policy],
    )).toThrow(/duplicate site identity/ui);
  });
});
