/** Source contract for import-time effects at the CLI implementation boundary. */

import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

import ts from "typescript";
import { describe, expect, it } from "vitest";

const packageRoot = resolve(import.meta.dirname, "../..");
const cliPath = join(packageRoot, "src", "cli.ts");
const activeStatusPath = join(packageRoot, "src", "commands", "active", "status.ts");
const viewHandlerPath = join(packageRoot, "src", "handlers", "view.ts");
const implementationPrefixes = ["./handlers/", "./commands/", "./scripts/"] as const;
const expectedImplementationModules = [
  "./commands/agenda/index.js",
  "./handlers/init.js",
  "./handlers/schema.js",
  "./handlers/join.js",
  "./handlers/start.js",
  "./handlers/errand.js",
  "./handlers/errand-merge.js",
  "./handlers/autonomy.js",
  "./handlers/autonomy-log.js",
  "./handlers/autonomy-boundary.js",
  "./handlers/base.js",
  "./handlers/projection-stub.js",
  "./handlers/delivery.js",
  "./handlers/delivery-execution.js",
  "./handlers/delivery-entry.js",
  "./handlers/delivery-member-checks.js",
  "./handlers/delivery-transfer.js",
  "./handlers/candidate.js",
  "./handlers/installation.js",
  "./handlers/lifecycle.js",
  "./handlers/cohort.js",
  "./handlers/decompose.js",
  "./handlers/lifecycle-delivery-review.js",
  "./handlers/user.js",
  "./handlers/config.js",
  "./handlers/active.js",
  "./handlers/status.js",
  "./handlers/save.js",
  "./handlers/selection.js",
  "./handlers/edit.js",
  "./handlers/editor.js",
  "./handlers/locus.js",
  "./handlers/locus-release.js",
  "./handlers/inbox-review.js",
  "./handlers/inbox-triage.js",
  "./handlers/inbox.js",
  "./handlers/entry.js",
  "./handlers/route.js",
  "./handlers/errand-queue.js",
  "./handlers/handoff-write.js",
  "./handlers/view.js",
  "./handlers/recover.js",
  "./handlers/sync.js",
  "./handlers/task.js",
  "./handlers/log.js",
  "./handlers/integration.js",
  "./handlers/review-launch.js",
  "./handlers/review-stop.js",
  "./handlers/review-adversarial.js",
  "./handlers/review-report.js",
  "./handlers/review.js",
  "./handlers/reconcile.js",
  "./commands/check.js",
  "./commands/release.js",
  "./commands/store-conflict.js",
  "./commands/store-migrate.js",
  "./commands/store-personal.js",
  "./commands/store-remote.js",
  "./commands/store-review-root-repair.js",
  "./scripts/validate-frontmatter.js",
] as const;
const deferredActiveProjectionModules = [
  "../../lib/store/active-review-access.js",
  "../../lib/config/status-reader.js",
  "../../lib/store/kinds/review/integration-boundary/access.js",
  "../../lib/store/kinds/review/candidate/access.js",
  "../../lib/work-unit/candidate-attestation.js",
  "../../lib/work-unit/git-candidate-effective-target.js",
  "../../scripts/review-gate/policy/integration-boundary-locus.js",
  "../../scripts/review-gate/policy/candidate-review-fix-continuation.js",
] as const;

interface ModuleLoading {
  specifier: string;
  eager: boolean;
  lazy: boolean;
}

function isImplementationSpecifier(specifier: string): boolean {
  return implementationPrefixes.some((prefix) => specifier.startsWith(prefix));
}

function collectModuleLoading(
  source: string,
  fileName: string,
  included: (specifier: string) => boolean,
): ModuleLoading[] {
  const sourceFile = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const modules = new Map<string, ModuleLoading>();
  const entryFor = (specifier: string): ModuleLoading => {
    const existing = modules.get(specifier);
    if (existing !== undefined) return existing;
    const created = { specifier, eager: false, lazy: false };
    modules.set(specifier, created);
    return created;
  };

  const visit = (node: ts.Node): void => {
    const [argument] = ts.isCallExpression(node) ? node.arguments : [];
    if (
      ts.isCallExpression(node)
      && node.expression.kind === ts.SyntaxKind.ImportKeyword
      && node.arguments.length === 1
      && argument !== undefined
      && ts.isStringLiteral(argument)
      && included(argument.text)
    ) {
      entryFor(argument.text).lazy = true;
    }
    ts.forEachChild(node, visit);
  };

  for (const statement of sourceFile.statements) {
    if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const specifier = statement.moduleSpecifier.text;
      if (!included(specifier)) continue;
      const clause = statement.importClause;
      const named = clause?.namedBindings;
      const hasRuntimeBinding = clause === undefined
        || (!clause.isTypeOnly && (
          clause.name !== undefined
          || (named !== undefined && ts.isNamespaceImport(named))
          || (named !== undefined && ts.isNamedImports(named) && named.elements.some((element) => !element.isTypeOnly))
        ));
      if (hasRuntimeBinding) entryFor(specifier).eager = true;
      else entryFor(specifier);
    }
  }
  visit(sourceFile);

  return [...modules.values()];
}

function collectImplementationModules(source: string): ModuleLoading[] {
  return collectModuleLoading(source, "cli.ts", isImplementationSpecifier);
}

function findTopLevelRegistrationCalls(source: string): string[] {
  const sourceFile = ts.createSourceFile("module.ts", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const calls: string[] = [];

  const visitExecutedNode = (node: ts.Node): void => {
    if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee)
        ? callee.text
        : ts.isPropertyAccessExpression(callee)
          ? callee.name.text
          : null;
      if (name !== null && /^register/u.test(name)) calls.push(node.getText(sourceFile));
    }
    ts.forEachChild(node, visitExecutedNode);
  };

  for (const statement of sourceFile.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.initializer !== undefined) visitExecutedNode(declaration.initializer);
      }
    } else if (
      !ts.isImportDeclaration(statement)
      && !ts.isExportDeclaration(statement)
      && !ts.isFunctionDeclaration(statement)
      && !ts.isClassDeclaration(statement)
      && !ts.isInterfaceDeclaration(statement)
      && !ts.isTypeAliasDeclaration(statement)
    ) {
      visitExecutedNode(statement);
    }
  }

  return calls;
}

describe("CLI loading boundary", () => {
  it("detects registrations that execute while a module loads", () => {
    const source = `
      registerImmediate();
      export function deferred(): void { registerDeferred(); }
      export const alsoDeferred = (): void => { registry.registerDeferred(); };
    `;

    expect(findTopLevelRegistrationCalls(source)).toEqual(["registerImmediate()"]);
  });

  it("keeps import-time registrations outside the lazy module set", async () => {
    const modules = collectImplementationModules(await readFile(cliPath, "utf8"));
    expect(modules.map(({ specifier }) => specifier).sort()).toEqual([...expectedImplementationModules].sort());

    const violations: string[] = [];
    for (const module of modules) {
      if (!module.lazy) continue;
      const sourcePath = resolve(dirname(cliPath), module.specifier.replace(/\.js$/u, ".ts"));
      const registrations = findTopLevelRegistrationCalls(await readFile(sourcePath, "utf8"));
      if (registrations.length > 0) violations.push(`${module.specifier}: ${registrations.join(", ")}`);
    }

    expect(violations).toEqual([]);
  });

  it("retains the representative lazy view handler", async () => {
    const modules = collectImplementationModules(await readFile(cliPath, "utf8"));
    expect(modules.find(({ specifier }) => specifier === "./handlers/view.js")).toMatchObject({
      specifier: "./handlers/view.js",
      lazy: true,
    });
  });

  it("retains the complete lazy implementation module inventory", async () => {
    const modules = collectImplementationModules(await readFile(cliPath, "utf8"));
    expect(modules.filter(({ lazy }) => lazy).map(({ specifier }) => specifier).sort()).toEqual(
      [...expectedImplementationModules].sort(),
    );
  });

  it("defers path-conditional active candidate projection modules", async () => {
    const included = new Set<string>(deferredActiveProjectionModules);
    const modules = collectModuleLoading(
      await readFile(activeStatusPath, "utf8"),
      "status.ts",
      (specifier) => included.has(specifier),
    );

    expect(modules.filter(({ lazy }) => lazy).map(({ specifier }) => specifier).sort()).toEqual(
      [...deferredActiveProjectionModules].sort(),
    );
  });

  it("retains the direct active status authority import", async () => {
    const activeModules = new Set(["../commands/active/status.js"]);
    const modules = collectModuleLoading(
      await readFile(viewHandlerPath, "utf8"),
      "view.ts",
      (specifier) => activeModules.has(specifier),
    );

    expect(modules).toEqual([{
      specifier: "../commands/active/status.js",
      eager: true,
      lazy: false,
    }]);
  });

  it("retains the owning Git operation imports", async () => {
    const viewGitModules = new Set([
      "../lib/git/exec.js",
      "../lib/git/identity.js",
    ]);
    const statusGitModules = new Set(["../../lib/git/exec.js"]);

    expect(collectModuleLoading(
      await readFile(viewHandlerPath, "utf8"),
      "view.ts",
      (specifier) => viewGitModules.has(specifier),
    )).toEqual([
      { specifier: "../lib/git/exec.js", eager: true, lazy: false },
      { specifier: "../lib/git/identity.js", eager: true, lazy: false },
    ]);
    expect(collectModuleLoading(
      await readFile(activeStatusPath, "utf8"),
      "status.ts",
      (specifier) => statusGitModules.has(specifier),
    )).toEqual([
      { specifier: "../../lib/git/exec.js", eager: true, lazy: false },
    ]);
  });
});
