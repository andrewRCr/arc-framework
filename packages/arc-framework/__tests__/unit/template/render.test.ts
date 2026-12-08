import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { buildConfigMap } from "../../../src/lib/config/index.js";
import { renderTokens, renderConditionals, renderConfigOverrides } from "../../../src/lib/template/index.js";

describe("renderTokens", () => {
  it("replaces a single token", () => {
    const result = renderTokens("Hello {{PROJECT_NAME}}!", {
      PROJECT_NAME: "My App",
    });
    expect(result).toBe("Hello My App!");
  });

  it("replaces multiple different tokens", () => {
    const result = renderTokens(
      "{{PROJECT_NAME}} uses {{BASE_BRANCH}} branch",
      { PROJECT_NAME: "My App", BASE_BRANCH: "main" },
    );
    expect(result).toBe("My App uses main branch");
  });

  it("replaces a token that appears multiple times", () => {
    const result = renderTokens(
      "{{INSTALL_DIR}}/config and {{INSTALL_DIR}}/docs",
      { INSTALL_DIR: "framework" },
    );
    expect(result).toBe("framework/config and framework/docs");
  });

  it("passes through content with no tokens", () => {
    const result = renderTokens("No tokens here.", {
      PROJECT_NAME: "unused",
    });
    expect(result).toBe("No tokens here.");
  });

  it("leaves unknown tokens as-is", () => {
    const result = renderTokens("Hello {{UNKNOWN_TOKEN}}!", {
      PROJECT_NAME: "My App",
    });
    expect(result).toBe("Hello {{UNKNOWN_TOKEN}}!");
  });

  it("substitutes token values containing replacement metacharacters literally", () => {
    const value = "$&\\1.*+?^${}()|[]";
    const result = renderTokens("Value: {{PROJECT_NAME}}", { PROJECT_NAME: value });

    expect(result).toBe(`Value: ${value}`);
  });
});

describe("renderConditionals", () => {
  it.each(["none", "arc-in-git", "external"])(
    "renders the project definition template with pm.mode=%s",
    async (mode) => {
      const template = readFileSync(
        new URL("../../../arc/system/workflows/arc/initial-setup/02_define-project.template.md", import.meta.url),
        "utf8",
      );
      const config = buildConfigMap({ pm_mode: mode, tools: [] });

      await expect(renderConditionals(template, config))
        .toMatchFileSnapshot(`./__snapshots__/project-definition.${mode}.txt`);
    },
  );

  it("rejects an unclosed conditional with source context", () => {
    const input = [
      "before",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "never closed",
    ].join("\n");

    expect(() =>
      renderConditionals(input, { "pm.mode": "arc-in-git" }, "templates/example.md"),
    ).toThrow("Unclosed arc:if directive at templates/example.md:2");
  });

  it("rejects a stray closing directive with source context", () => {
    const input = ["before", "<!-- arc:endif -->", "after"].join("\n");

    expect(() => renderConditionals(input, {}, "templates/example.md")).toThrow(
      "Stray arc:endif directive at templates/example.md:2",
    );
  });

  it("includes section when condition is true", () => {
    const input = [
      "before",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "included content",
      "<!-- arc:endif -->",
      "after",
    ].join("\n");
    const result = renderConditionals(input, { "pm.mode": "arc-in-git" });
    expect(result).toBe("before\nincluded content\nafter");
  });

  it("excludes section when condition is false", () => {
    const input = [
      "before",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "excluded content",
      "<!-- arc:endif -->",
      "after",
    ].join("\n");
    const result = renderConditionals(input, { "pm.mode": "none" });
    expect(result).toBe("before\nafter");
  });

  it("collapses multiple blank lines left by stripped blocks", () => {
    const input = [
      "before",
      "",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "",
      "### Conditional Heading",
      "",
      "Conditional content",
      "",
      "<!-- arc:endif -->",
      "",
      "after",
    ].join("\n");
    const result = renderConditionals(input, { "pm.mode": "none" });
    expect(result).toBe("before\n\nafter");
  });

  it("handles nested conditionals", () => {
    const input = [
      "top",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "outer",
      "<!-- arc:if team.mode == true -->",
      "inner",
      "<!-- arc:endif -->",
      "outer-after",
      "<!-- arc:endif -->",
      "bottom",
    ].join("\n");
    // Both conditions true — all included
    expect(
      renderConditionals(input, { "pm.mode": "arc-in-git", "team.mode": "true" }),
    ).toBe("top\nouter\ninner\nouter-after\nbottom");
    // Outer true, inner false — inner excluded
    expect(
      renderConditionals(input, { "pm.mode": "arc-in-git", "team.mode": "false" }),
    ).toBe("top\nouter\nouter-after\nbottom");
    // Outer false — everything inside excluded
    expect(
      renderConditionals(input, { "pm.mode": "none", "team.mode": "true" }),
    ).toBe("top\nbottom");
  });

  it("handles multiple independent conditions", () => {
    const input = [
      "start",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "pm section",
      "<!-- arc:endif -->",
      "middle",
      "<!-- arc:if team.mode == true -->",
      "team section",
      "<!-- arc:endif -->",
      "end",
    ].join("\n");
    const result = renderConditionals(input, {
      "pm.mode": "arc-in-git",
      "team.mode": "false",
    });
    expect(result).toBe("start\npm section\nmiddle\nend");
  });

  it("passes through content with no conditionals", () => {
    const input = "no conditionals here\njust text";
    const result = renderConditionals(input, { "pm.mode": "arc-in-git" });
    expect(result).toBe("no conditionals here\njust text");
  });

  it("includes section when != condition is true (values differ)", () => {
    const input = [
      "before",
      "<!-- arc:if pm.mode != none -->",
      "included content",
      "<!-- arc:endif -->",
      "after",
    ].join("\n");
    const result = renderConditionals(input, { "pm.mode": "arc-in-git" });
    expect(result).toBe("before\nincluded content\nafter");
  });

  it("excludes section when != condition is false (values match)", () => {
    const input = [
      "before",
      "<!-- arc:if pm.mode != none -->",
      "excluded content",
      "<!-- arc:endif -->",
      "after",
    ].join("\n");
    const result = renderConditionals(input, { "pm.mode": "none" });
    expect(result).toBe("before\nafter");
  });

  it("handles != with nested conditionals", () => {
    const input = [
      "top",
      "<!-- arc:if pm.mode != none -->",
      "outer",
      "<!-- arc:if team.mode == true -->",
      "inner",
      "<!-- arc:endif -->",
      "<!-- arc:endif -->",
      "bottom",
    ].join("\n");
    // != true, inner == true
    expect(
      renderConditionals(input, { "pm.mode": "arc-in-git", "team.mode": "true" }),
    ).toBe("top\nouter\ninner\nbottom");
    // != true, inner == false
    expect(
      renderConditionals(input, { "pm.mode": "arc-in-git", "team.mode": "false" }),
    ).toBe("top\nouter\nbottom");
    // != false (values match) — everything inside excluded
    expect(
      renderConditionals(input, { "pm.mode": "none", "team.mode": "true" }),
    ).toBe("top\nbottom");
  });

  it("handles deeply nested conditionals (3+ levels)", () => {
    const input = [
      "top",
      "<!-- arc:if a == yes -->",
      "level-1",
      "<!-- arc:if b == yes -->",
      "level-2",
      "<!-- arc:if c == yes -->",
      "level-3",
      "<!-- arc:endif -->",
      "after-level-3",
      "<!-- arc:endif -->",
      "after-level-2",
      "<!-- arc:endif -->",
      "bottom",
    ].join("\n");
    // All true
    expect(renderConditionals(input, { a: "yes", b: "yes", c: "yes" })).toBe(
      "top\nlevel-1\nlevel-2\nlevel-3\nafter-level-3\nafter-level-2\nbottom",
    );
    // Outer true, middle true, innermost false
    expect(renderConditionals(input, { a: "yes", b: "yes", c: "no" })).toBe(
      "top\nlevel-1\nlevel-2\nafter-level-3\nafter-level-2\nbottom",
    );
    // Outer true, middle false — everything inside middle excluded
    expect(renderConditionals(input, { a: "yes", b: "no", c: "yes" })).toBe(
      "top\nlevel-1\nafter-level-2\nbottom",
    );
    // Outer false — everything inside excluded
    expect(renderConditionals(input, { a: "no", b: "yes", c: "yes" })).toBe(
      "top\nbottom",
    );
  });

  it("collapses trailing newlines to a single newline when stripping a near-EOF block", () => {
    const input = [
      "content",
      "",
      "<!-- arc:if platform.type != github -->",
      "",
      "## Conditional Section",
      "",
      "body",
      "",
      "<!-- arc:endif -->",
      "",
    ].join("\n");
    const result = renderConditionals(input, { "platform.type": "github" });
    expect(result).toBe("content\n");
  });

  it("preserves a single trailing newline when no stripping is needed", () => {
    const input = "just text\n";
    const result = renderConditionals(input, {});
    expect(result).toBe("just text\n");
  });

  it("existing == behavior unchanged alongside !=", () => {
    const input = [
      "start",
      "<!-- arc:if pm.mode == arc-in-git -->",
      "equals section",
      "<!-- arc:endif -->",
      "middle",
      "<!-- arc:if pm.mode != none -->",
      "not-equals section",
      "<!-- arc:endif -->",
      "end",
    ].join("\n");
    // Both true
    expect(
      renderConditionals(input, { "pm.mode": "arc-in-git" }),
    ).toBe("start\nequals section\nmiddle\nnot-equals section\nend");
    // == false, != true
    expect(
      renderConditionals(input, { "pm.mode": "external" }),
    ).toBe("start\nmiddle\nnot-equals section\nend");
    // == false, != false
    expect(
      renderConditionals(input, { "pm.mode": "none" }),
    ).toBe("start\nmiddle\nend");
  });
});

describe("renderConfigOverrides", () => {
  it.each(["\n", "\r\n"])("overrides keys in a template with %j line endings", (eol) => {
    const template = ["# Settings", "pm.mode: arc-in-git", "team.mode: false", "commit.custom_pattern: ", "user.name:", ""]
      .join(eol);
    expect(renderConfigOverrides(template, { "pm.mode": "none", "team.mode": "true", "commit.custom_pattern": "x",
      "user.name": "andrew" }))
      .toBe(["# Settings", "pm.mode: none", "team.mode: true", "commit.custom_pattern: x", "user.name: andrew", ""]
        .join(eol));
  });
});
