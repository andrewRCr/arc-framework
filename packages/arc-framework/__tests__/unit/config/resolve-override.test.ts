/**
 * Unit tests for git-config-backed config override resolution.
 */

import { resolve as resolvePath } from "node:path";

import { describe, expect, it, vi } from "vitest";
import { resolveGitConfigOverride } from "../../../src/lib/config/resolve-override.js";
import { makeGitProcessError } from "../../helpers/git-exec-fake.js";

const VALID_VALUES = ["always", "prompt", "manual"] as const;
type TestPolicy = (typeof VALID_VALUES)[number];
const YAML_KEY = "session.init_pull.base";

function isValidTestPolicy(value: string): value is TestPolicy {
  return (VALID_VALUES as readonly string[]).includes(value);
}

function gitExecWithOverride(value: string | undefined) {
  return vi.fn().mockImplementation((cmd: string, args: string[]) => {
    if (cmd === "git" && args[0] === "config" && args[1] === "--get" && args[2] === "arc.testPolicy") {
      if (value === undefined) return Promise.reject(makeGitProcessError({ command: cmd, args, exitCode: 1 }));
      return Promise.resolve({ stdout: `${value}\n` });
    }
    return Promise.reject(new Error(`unexpected call: ${cmd} ${args.join(" ")}`));
  });
}

function readFileWithYaml(yamlContent: string | undefined) {
  return vi.fn().mockImplementation((path: string) => {
    if (path.endsWith("arc-config.yml")) {
      if (yamlContent === undefined) return Promise.reject(new Error("ENOENT"));
      return Promise.resolve(yamlContent);
    }
    return Promise.reject(new Error(`unexpected readFile: ${path}`));
  });
}

function resolveTestPolicy(opts: {
  gitConfigValue?: string;
  yamlContent?: string;
  warn?: (message: string) => void;
}) {
  return resolveGitConfigOverride<TestPolicy>({
    exec: gitExecWithOverride(opts.gitConfigValue),
    readFile: readFileWithYaml(opts.yamlContent),
    cwd: resolvePath("/fake/repo"),
    gitConfigKey: "arc.testPolicy",
    yamlKey: YAML_KEY,
    defaultValue: "always",
    isValidValue: isValidTestPolicy,
    validValues: VALID_VALUES,
    warn: opts.warn,
  });
}

describe("resolveGitConfigOverride", () => {
  it("returns a valid git-config override with source metadata", async () => {
    await expect(
      resolveTestPolicy({
        gitConfigValue: "manual",
        yamlContent: `${YAML_KEY}: prompt\n`,
      }),
    ).resolves.toEqual({ value: "manual", source: "git-config" });
  });

  it("falls through to yaml when git-config is unset", async () => {
    await expect(
      resolveTestPolicy({
        yamlContent: `${YAML_KEY}: prompt\n`,
      }),
    ).resolves.toEqual({ value: "prompt", source: "yaml" });
  });

  it("falls through to default when git-config and yaml are unset", async () => {
    await expect(resolveTestPolicy({})).resolves.toEqual({
      value: "always",
      source: "default",
    });
  });

  it("warns and falls through from invalid git-config values", async () => {
    const warn = vi.fn();

    await expect(
      resolveTestPolicy({
        gitConfigValue: "invalid",
        yamlContent: `${YAML_KEY}: manual\n`,
        warn,
      }),
    ).resolves.toEqual({ value: "manual", source: "yaml" });
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain("invalid");
    expect(warn.mock.calls[0]?.[0]).toContain("arc.testPolicy");
  });

  it("warns and falls through from invalid yaml values", async () => {
    const warn = vi.fn();

    await expect(
      resolveTestPolicy({
        yamlContent: `${YAML_KEY}: invalid\n`,
        warn,
      }),
    ).resolves.toEqual({ value: "always", source: "default" });
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0]?.[0]).toContain("invalid");
    expect(warn.mock.calls[0]?.[0]).toContain(YAML_KEY);
  });

  it("treats empty configured values as unset", async () => {
    await expect(
      resolveTestPolicy({
        gitConfigValue: "",
        yamlContent: `${YAML_KEY}: ''\n`,
      }),
    ).resolves.toEqual({ value: "always", source: "default" });
  });
});


it("refuses an unreadable Git policy instead of falling through, then accepts a repaired read", async () => {
  const failure = makeGitProcessError({ command: "git", args: ["config", "--get", "arc.testPolicy"],
    exitCode: 1, signal: "SIGTERM", stdout: "", stderr: "" });
  const exec = vi.fn().mockRejectedValueOnce(failure).mockResolvedValueOnce({ stdout: "manual\n" });
  const readFile = readFileWithYaml(`${YAML_KEY}: prompt\n`);
  const resolve = () => resolveGitConfigOverride<TestPolicy>({ exec, readFile, cwd: "/fake/repo",
    gitConfigKey: "arc.testPolicy", yamlKey: YAML_KEY, defaultValue: "always",
    isValidValue: isValidTestPolicy, validValues: VALID_VALUES });
  await expect(resolve()).rejects.toBe(failure);
  expect(readFile).not.toHaveBeenCalled();
  await expect(resolve()).resolves.toEqual({ value: "manual", source: "git-config" });
  expect(readFile).not.toHaveBeenCalled();
});
