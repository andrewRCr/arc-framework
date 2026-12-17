import eslint from "@eslint/js";
import jsdoc from "eslint-plugin-jsdoc";
import sonarjs from "eslint-plugin-sonarjs";
import { join } from "node:path";
import tseslint from "typescript-eslint";
import { composeArchitectureBans, TYPESCRIPT_SCOPE } from "./eslint/architecture-config.ts";
import { ARCHITECTURE_RULES, createArchitectureImportsRule } from "./eslint/architecture-imports.ts";
import { commentFinalPeriodRule } from "./eslint/comment-style.ts";
import { timeLimitClassRule, timeLimitDisableReasonRule } from "./eslint/time-limit-class.ts";
import { moduleDocCommentRule } from "./eslint/module-doc-comment.ts";
import { refCompletedFailureRule } from "./eslint/ref-completed-failure.ts";
import { projectionRemovalBindingRule } from "./eslint/projection-removal-binding.ts";

const src = (path) => `src/${path}`;
const subtree = (path) => `src/${path}/${TYPESCRIPT_SCOPE}`;
const installCommentStyle = ["lib/manifest", "lib/template", "lib/skills", "lib/install-check"].map(subtree);
const smallLibraryCommentStyle = ["lib/coupling-audit", "lib/user-sync", "lib/load-set", "lib/task-list"].map(subtree);
const promptAndViewCommentStyle = ["lib/compaction-seed", "lib/view", "prompts"].map(subtree);
const dependencyMessage = "Use the owning architecture boundary";
const referenceSyntax = (regex) => [
  `ImportExpression[source.value=${regex}]`,
  `TSImportType[source.value=${regex}]`,
  `CallExpression[callee.name="require"][arguments.0.value=${regex}]`,
  `CallExpression[callee.object.name="module"][callee.property.name="require"][arguments.0.value=${regex}]`,
].map((selector) => ({ selector, message: dependencyMessage }));
const symbolSyntax = (regex, message) => [
  `Identifier[name=${regex}]`,
  `ImportSpecifier[imported.value=${regex}]`,
  `ExportSpecifier[local.value=${regex}]`,
  `MemberExpression[property.value=${regex}]`,
].map((selector) => ({ selector, message }));
const referencePattern = (regex) => ({ regex, caseSensitive: true });
const restrictedReference = (regex, caseSensitive = true) => ({
  patterns: [{ regex, caseSensitive }],
  syntax: referenceSyntax(`/${regex.replaceAll("/", "\\/")}/${caseSensitive ? "" : "i"}`),
});
const schemaOwners = ["lib/change-facts.schema.ts", "scripts/review-gate/core/gate-contract-v2-schema.ts",
  "scripts/review-gate/core/review-primitives.ts", "scripts/review-gate/policy/assurance-schema.ts",
  "scripts/review-gate/policy/standard-review-projection-schema.ts", "scripts/review-gate/policy/standard-review-schema.ts",
  "scripts/review-gate/policy/project-promotion-schema.ts", "scripts/review-gate/policy/routing-schema.ts"].map(src);
const viewerFiles = ["lib/view-artifact.ts", "lib/view-renderer.ts", "lib/view/types.ts", "lib/view/format.ts", "lib/view/clock.ts"].map(src);
const validationBan = restrictedReference("(?:^|/)validation\\.js$");
const architectureBans = [
  {
    files: [subtree("lib/store/projection")],
    patterns: [referencePattern("(?:^|/)user-surface-migration[.]js$")],
    syntax: [
      ...referenceSyntax('/(?:user-surfaces|user-surface-migration)[.]js$/'),
      ...["ImportDefaultSpecifier", "ImportNamespaceSpecifier",
        'ImportSpecifier:not([imported.name="IDENTITY_STATUS_FILENAME"]):not([imported.value="IDENTITY_STATUS_FILENAME"])']
        .map((specifier) => ({ selector: `ImportDeclaration[source.value=/user-surfaces[.]js$/] > ${specifier}`,
          message: "Keep projected personal files checkout-local" })),
      ...["ExportAllDeclaration", "ExportNamedDeclaration"].map((declaration) => ({
        selector: `${declaration}[source.value=/(?:user-surfaces|user-surface-migration)[.]js$/]`,
        message: "Keep projected personal files checkout-local",
      })),
    ],
  },
  { files: [`src/${TYPESCRIPT_SCOPE}`],
    ignores: [src("lib/terminal.ts"), src("lib/command-input/prompt-renderer.ts")], paths: ["@clack/prompts"],
    syntax: referenceSyntax('/^@clack\\/prompts$/'), predicates: ["clack"] },
  { files: [`src/lib/kernel/${TYPESCRIPT_SCOPE}`], predicates: ["kernel"] },
  { files: [`src/${TYPESCRIPT_SCOPE}`], predicates: ["store-production"] },
  { files: [`src/${TYPESCRIPT_SCOPE}`], predicates: ["store-reference"] },
  { files: [`__tests__/${TYPESCRIPT_SCOPE}`], predicates: ["store-tests"] },
  { files: [`src/${TYPESCRIPT_SCOPE}`], ignores: [`src/lib/layout/${TYPESCRIPT_SCOPE}`], predicates: ["layout-private"] },
  { files: [`src/lib/layout/${TYPESCRIPT_SCOPE}`], predicates: ["layout-dependencies"] },
  { files: [`src/commands/${TYPESCRIPT_SCOPE}`, `src/handlers/${TYPESCRIPT_SCOPE}`], predicates: ["layout-downward"] },
  { files: [`src/lib/store/concurrency/${TYPESCRIPT_SCOPE}`], predicates: ["store-concurrency"] },
  { files: [`src/${TYPESCRIPT_SCOPE}`], ignores: ["src/lib/git/identity.ts"], predicates: ["configured-identity"] },
  // Ratchets: today's violations are recorded in eslint-suppressions.json as a floor, drained to zero by rerouting.
  { files: [`src/${TYPESCRIPT_SCOPE}`], predicates: ["store-raw-state"] },
  { files: [`src/${TYPESCRIPT_SCOPE}`], ignores: [`src/lib/layout/${TYPESCRIPT_SCOPE}`, src("lib/store/registry.ts")], predicates: ["surface-names"] },
  { files: [`src/${TYPESCRIPT_SCOPE}`], ignores: [`src/lib/layout/${TYPESCRIPT_SCOPE}`], predicates: ["work-unit-paths"] },
  {
    files: [src("lib/kernel/canonical/canonical-json.ts")],
    ...restrictedReference("^zod(?:/.*)?$"),
  },
  {
    files: [`src/${TYPESCRIPT_SCOPE}`],
    ignores: [src("lib/active/meta-reader.ts"), src("lib/store/in-repo/write-admission.ts")],
    syntax: [{ selector: 'CallExpression[callee.name="parseMetaProjectionRecord"]', message: "Read semantic meta through its owner" }],
  },
  {
    files: [`src/${TYPESCRIPT_SCOPE}`],
    ignores: [src("lib/active/meta-reader.ts"), subtree("lib/store/kinds/meta")],
    syntax: [{ selector: 'CallExpression[callee.name="parseIdentifierList"]', message: "Read identifier lists through their owner" }],
  },
  {
    files: [src("lib/active/meta-reader.ts")],
    syntax: ["ImportDeclaration", "ExportNamedDeclaration", "ExportAllDeclaration"].map((node) => ({
      selector: `${node}[source.value=/\\/store\\//]:not([importKind="type"]):not([source.value=/\\/store\\/kinds\\/meta\\/(?:writers|projection|empty-record|line-reading|preformatted-writer)\\.js$/])`,
      message: "Keep the store delegate dynamic",
    })),
  },
  {
    files: ["lib/errand/promote.ts", "lib/git/worktree-scaffold.ts",
      "lib/work-unit/verbs/park-resume.ts", "lib/work-unit/verbs/stub.ts"].map(src),
    syntax: symbolSyntax("/^(MetaProjectionOverrides|renderMetaProjectionFile)$/", "Produce complete semantic meta records"),
  },
  {
    files: ["lib/config/index.ts", "lib/config/status-reader.ts", "lib/config/resolve-override.ts", "lib/config/resolved-settings.ts",
      "lib/commit-check/config.ts", "lib/git/worktree-location.ts", "lib/git/worktree-harness-dirs.ts", "commands/config/validate.ts"].map(src),
    syntax: [{ selector: 'VariableDeclaration[kind="const"] > VariableDeclarator[id.name="DEFAULTS"]', message: "Use the config catalog defaults" }],
  },
  {
    files: [src("lib/locus/role-derivation.ts")],
    ...restrictedReference("^(?!\\.\\./git/worktree-roster\\.js$).*"),
  },
  {
    files: viewerFiles,
    paths: ["node:child_process", "node:fs", "node:fs/promises", "../io-context.js"],
    patterns: [referencePattern("/commands/")],
    syntax: [...referenceSyntax('/^(node:child_process|node:fs|node:fs\\/promises|\\.\\.\\/io-context\\.js)$/'),
      ...referenceSyntax('/\\/commands\\//'),
      { selector: 'MemberExpression[object.name="process"][computed=false]', message: "Inject viewer process effects" }],
  },
  {
    files: [subtree("scripts/review-gate/core")],
    ...restrictedReference("\\.\\./(?:hosts|providers|runtime)/"),
  },
  {
    files: [subtree("scripts/review-gate")], ignores: [src("scripts/review-gate/core/identity.ts")],
    syntax: symbolSyntax('"canonicalizePlainJson"', "Keep canonical helper use in its owner"),
  },
  {
    files: [subtree("scripts/review-gate")],
    ignores: [src("scripts/review-gate/core/request-key.ts"), src("scripts/review-gate/core/legacy-canonical-v1.ts")],
    syntax: symbolSyntax('"canonicalizeReviewGateV1"', "Keep frozen canonical helper use at its boundary"),
  },
  {
    files: [subtree("scripts/review-gate")],
    syntax: ["name", "value"].map((field) => ({
      selector: `ExportNamedDeclaration > ExportSpecifier[local.${field}=/^(canonicalizePlainJson|canonicalizeReviewGateV1)$/]`,
      message: "Import canonical helpers directly from their owners",
    })),
  },
  {
    files: [subtree("scripts/review-gate")],
    ignores: ["contracts", "evidence", "execution", "receipt-payload"].map((name) => src(`scripts/review-gate/core/${name}.ts`)),
    ...validationBan,
  },
  {
    files: schemaOwners,
    patterns: validationBan.patterns,
    syntax: [...validationBan.syntax,
      { selector: 'TSInterfaceDeclaration', message: "Derive schema-owned types from Zod" },
      { selector: 'FunctionDeclaration[id.name=/^(parse|project|validate)/]', message: "Use the schema validator or registrar" },
      { selector: 'VariableDeclarator[id.type="Identifier"][id.name=/^(parse|project|validate)/]', message: "Use the schema validator or registrar" }],
  },
  {
    files: [src("cli.ts")],
    patterns: [{ ...referencePattern("^\\./(?:handlers|commands|scripts)/"), allowTypeImports: true }],
  },
  {
    files: [src("commands/active/status.ts")],
    paths: ["../../lib/store/active-review-access.js", "../../lib/config/status-reader.js", "../../lib/store/kinds/review/integration-boundary/access.js",
      "../../lib/store/kinds/review/candidate/access.js", "../../lib/work-unit/candidate-attestation.js",
      "../../lib/work-unit/git-candidate-effective-target.js", "../../scripts/review-gate/policy/integration-boundary-locus.js",
      "../../scripts/review-gate/policy/candidate-review-fix-continuation.js"].map((name) => ({ name, allowTypeImports: true })),
  },
  {
    files: [src("handlers/view.ts")], paths: ["../commands/active.js", "../lib/git/index.js"],
    syntax: referenceSyntax('/^(\\.\\.\\/commands\\/active\\.js|\\.\\.\\/lib\\/git\\/index\\.js)$/'),
  },
  {
    files: [src("commands/active/status.ts")], paths: ["../../lib/git/index.js"],
    syntax: referenceSyntax('/^\\.\\.\\/\\.\\.\\/lib\\/git\\/index\\.js$/'),
  },
];

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  {
    plugins: {
      arc: {
        rules: {
          ...Object.fromEntries(Object.entries(ARCHITECTURE_RULES).map(([rule, predicates]) =>
            [rule, createArchitectureImportsRule(join(import.meta.dirname, "src"), predicates)])),
          "comment-final-period": commentFinalPeriodRule,
          "module-doc-comment": moduleDocCommentRule,
          "ref-completed-failure": refCompletedFailureRule,
          "projection-removal-binding": projectionRemovalBindingRule,
          "time-limit-class": timeLimitClassRule,
          "time-limit-disable-reason": timeLimitDisableReasonRule,
        },
      },
    },
  },
  {
    languageOptions: {
      parserOptions: {
        project: ["tsconfig.json", "tsconfig.test.json"],
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        { allowNumber: true },
      ],
    },
  },
  {
    files: ["src/**/*.ts"],
    plugins: { sonarjs },
    rules: {
      "max-lines-per-function": [
        "error",
        { max: 100, skipBlankLines: true, skipComments: true, IIFEs: true },
      ],
      "max-lines": ["error", { max: 1000, skipBlankLines: true, skipComments: true }],
      "sonarjs/cognitive-complexity": ["error", 15],
      "max-depth": ["error", { max: 4 }],
      "max-nested-callbacks": ["error", { max: 4 }],
      // A `default` never stands in for an unlisted union member, so adding a member fails every switch that
      // ignores it. Switches over open types such as `string` need no `default`.
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: false },
      ],
    },
  },
  {
    files: [`src/${TYPESCRIPT_SCOPE}`],
    plugins: { jsdoc },
    rules: {
      // Presence only: tags are written where they say what the name and type do not.
      "jsdoc/require-jsdoc": ["error", {
        publicOnly: true,
        enableFixer: false,
        require: { FunctionDeclaration: true, ArrowFunctionExpression: true, FunctionExpression: true },
      }],
      "arc/module-doc-comment": "error",
    },
  },
  {
    files: ["__tests__/**/*.{ts,mjs}"],
    ...tseslint.configs.disableTypeChecked,
    rules: {
      ...tseslint.configs.disableTypeChecked.rules,
      "@typescript-eslint/no-non-null-assertion": "off",
      "max-lines": ["error", { max: 1500, skipBlankLines: true, skipComments: true }],
    },
  },
  // A focused test narrows every run of its file, so a pass recorded with one never covers the whole file.
  {
    files: ["__tests__/**/*.ts"],
    rules: {
      "no-restricted-properties": ["error", ...["it", "test", "describe", "suite"].map((object) => ({
        object, property: "only", message: "Remove .only; a focused test narrows every run of its file.",
      }))],
    },
  },
  {
    files: ["src/lib/store/ref/**/*.ts"],
    rules: { "arc/ref-completed-failure": "error" },
  },
  // files whose declared time limits name a class; a group joins when its conversion lands
  {
    files: [
      "__tests__/helpers/**/*.ts",
      "__tests__/e2e/**/*.ts",
      "__tests__/benchmarks/**/*.{ts,mjs}",
      "__tests__/unit/**/*.ts",
      "__tests__/integration/store-ref-[a-c]*.ts",
      "__tests__/integration/store-ref-[d-f]*.ts",
      "__tests__/integration/store-ref-[h-m]*.ts",
      "__tests__/integration/store-ref-[n-q]*.ts",
      "__tests__/integration/store-ref-r*.ts",
      "__tests__/integration/store-ref-[s-w]*.ts",
      "__tests__/integration/store/**/*.ts",
      "__tests__/integration/store-*.ts",
      "__tests__/integration/[a-c]*.ts",
      "__tests__/integration/[d-g]*.ts",
      "__tests__/integration/[h-m]*.ts",
      "__tests__/integration/[n-r]*.ts",
      "__tests__/integration/[s-z]*.ts",
      "__tests__/integration/*/**/*.ts",
      "__tests__/fixtures/**/*.ts",
    ],
    rules: { "arc/time-limit-class": "error", "arc/time-limit-disable-reason": "error" },
  },
  // files whose comments follow the house comment style; an area joins when its sweep lands
  {
    files: [
      src("scripts/comment-style-check.ts"),
      "__tests__/unit/comment-style.test.ts",
      "__tests__/unit/comment-style-check.test.ts",
      "__tests__/integration/eslint-comment-style.test.ts",
      subtree("lib/decompose"),
      subtree("lib/markdown"),
      ...installCommentStyle,
      ...smallLibraryCommentStyle,
      ...promptAndViewCommentStyle,
    ],
    rules: { "arc/comment-final-period": "error" },
  },
  {
    files: [subtree("lib/decompose")],
    rules: { "capitalized-comments": ["error", "never", { ignorePattern: String.raw`JSON\b` }] },
  },
  {
    files: [subtree("lib/markdown")],
    rules: { "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:Git|I/O|Promise|Windows)\b` }] },
  },
  {
    files: installCommentStyle,
    rules: { "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:Configurable|Framework|I/O|Scaffolded|Windows)\b` }] },
  },
  {
    files: smallLibraryCommentStyle,
    rules: { "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:ARC|HTML|ISO)\b` }] },
  },
  {
    files: promptAndViewCommentStyle,
    rules: { "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:Git|HEAD|PM)\b` }] },
  },
  {
    files: [subtree("lib/errand")],
    ignores: [src("lib/errand/terminal-result.ts")],
    rules: {
      "arc/comment-final-period": "error",
      "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:Errand|Git|JSON)\b` }],
    },
  },
  {
    files: [subtree("lib/status")],
    ignores: [src("lib/status/store-conflicts.ts")],
    rules: {
      "arc/comment-final-period": "error",
      "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:Errand|Git|ROADMAP)\b` }],
    },
  },
  {
    files: [subtree("lib/active")],
    rules: {
      "arc/comment-final-period": "error",
      "capitalized-comments": ["error", "never", { ignorePattern: String.raw`(?:Candidate|State)\b` }],
    },
  },
  {
    files: [subtree("lib/release")],
    rules: {
      "arc/comment-final-period": "error",
      "capitalized-comments": ["error", "never", { ignorePattern: String.raw`Git\b` }],
    },
  },
  {
    files: [src("commands/start.ts"), src("commands/rename.ts"), src("commands/rename-store.ts"), src("handlers/lifecycle.ts")],
    rules: { "arc/projection-removal-binding": "error" },
  },
  ...composeArchitectureBans(architectureBans),
  {
    ignores: ["dist/", "eslint.config.js",
      // bundle-require uses a lowercase base36 token truncated to 13 characters, including an empty token.
      ...Array.from({ length: 14 }, (_, length) =>
        `**/*.bundled_${"[a-z0-9]".repeat(length)}.{mjs,cjs}`),
    ],
  },
);
