/** Shared data-only corpus for ARC configuration compatibility adapters. */

// Keep these rendered checks hand-maintained: deriving them from the production catalog or
// validator would let a missing check update both sides of the assertion. The file check counts too.
export const EMPTY_CONFIG_VALIDATION_PASS_LINES = [
  "PASS  Config file exists: selected.yml",
  "PASS  branch.base: [absent, default: main]",
  "PASS  branch.protection: [absent, default: partial]",
  "PASS  commit.format: [absent, default: conventional]",
  "PASS  commit.context_footer: [absent, default: required]",
  "PASS  hooks.pre_commit: [absent, default: enabled]",
  "PASS  hooks.commit_msg: [absent, default: enabled]",
  "PASS  hooks.pre_push: [absent, default: enabled]",
  "PASS  hooks.subject_max_length: 72",
  "PASS  hooks.body_max_lines: 100",
  "PASS  hooks.body_max_line_length: 100",
  "PASS  merge.strategy: [absent, default: merge]",
  "PASS  merge.lock: [absent, default: none]",
  "PASS  platform.type: [absent, default: github]",
  "PASS  review.standard_max_passes: 2",
  "PASS  review.hosted_await_timeout_seconds: 120",
  "PASS  review.hosted_await_initial_poll_interval_seconds: 15",
  "PASS  review.hosted_await_attention_after_minutes: 15",
  "PASS  review.checks_await_timeout_seconds: 300",
  "PASS  review.checks_await_initial_poll_interval_seconds: 5",
  "PASS  changeset.advisory_threshold_lines: 0",
  "PASS  changeset.advisory_threshold_files: 0",
  "PASS  autonomy.ceiling: [absent, default: merge-ready]",
  "PASS  pm.mode: [absent, default: none]",
  "PASS  team.mode: [absent, default: false]",
  "PASS  session.remote_sync: [absent, default: enabled]",
  "PASS  session.init_pull.worktree: [absent, default: prompt]",
  "PASS  session.init_pull.base: [absent, default: prompt]",
  "PASS  sync.auto_pull: [absent, default: false]",
  "PASS  archive.cadence: [absent, default: with-integration]",
  "PASS  storage.track_design_docs: [absent, default: none]",
  "PASS  layout.active: [absent, default: nested]",
  "PASS  review.standard_sources entry is a standard source",
] as const;

// Counts follow the independent rendered inventory, not the full configuration catalog size.
export const EMPTY_CONFIG_VALIDATION_PASSES = EMPTY_CONFIG_VALIDATION_PASS_LINES.length;

export const CONFIG_COMPATIBILITY_KINDS = [
  "valid",
  "invalid",
  "absent",
  "bare-empty",
  "quoted-empty",
  "unknown",
  "duplicate",
] as const;

export type ConfigCompatibilityKind = (typeof CONFIG_COMPATIBILITY_KINDS)[number];

interface StatusExpectation {
  readonly settings: Readonly<Record<string, string>>;
  readonly defaulted: readonly string[];
  readonly notDefaulted: readonly string[];
  readonly warningIncludes: readonly string[];
}

interface CommitCheckExpectation {
  readonly kind: "active" | "disabled" | "invalid";
  readonly findingCodes: readonly string[];
}

type ValueOrThrow =
  | { readonly kind: "value"; readonly value: string | readonly string[] }
  | { readonly kind: "throws"; readonly messageIncludes: string };

interface WorktreeExpectation {
  readonly location: ValueOrThrow;
  readonly harnessDirs: ValueOrThrow;
}

interface ValidatorExpectation {
  readonly passes: number;
  readonly warnings: number;
  readonly errors: number;
  readonly exitCode: 0 | 1 | 2;
  readonly lineIncludes: readonly string[];
}

export interface ConfigCompatibilityCase {
  readonly id: string;
  readonly kinds: readonly ConfigCompatibilityKind[];
  /** Null represents a selected config path that does not exist. */
  readonly config: string | null;
  readonly expected: {
    readonly status: StatusExpectation;
    readonly commitCheck: CommitCheckExpectation;
    readonly worktree: WorktreeExpectation;
    readonly validator: ValidatorExpectation;
  };
}

export const CONFIG_COMPATIBILITY_CASES: readonly ConfigCompatibilityCase[] = [
  {
    id: "missing-file-selects-adapter-defaults",
    kinds: ["absent"],
    config: null,
    expected: {
      status: {
        settings: {
          "commit.format": "conventional",
          "worktree.location_template": "../{repo}.{name}",
          "worktree.harness_dirs": ".claude,.codex,.gemini,.opencode",
        },
        defaulted: ["commit.format", "worktree.location_template", "worktree.harness_dirs"],
        notDefaulted: [],
        warningIncludes: ["Unable to read arc-config.yml"],
      },
      commitCheck: { kind: "active", findingCodes: [] },
      worktree: {
        location: { kind: "value", value: "../arc-framework.example" },
        harnessDirs: { kind: "value", value: [".claude", ".codex", ".gemini", ".opencode"] },
      },
      validator: {
        passes: 0,
        warnings: 0,
        errors: 1,
        exitCode: 2,
        lineIncludes: ["ERROR Config file not found: selected.yml", "Summary: 0 passed, 0 warnings, 1 error"],
      },
    },
  },
  {
    id: "valid-values-survive-each-policy-boundary",
    kinds: ["valid"],
    config: [
      "commit.format: any",
      "hooks.subject_max_length: 00080",
      "sync.auto_pull: true",
      "worktree.location_template: ../{repo}.{branch}",
      "worktree.harness_dirs: .codex, .claude,.codex",
    ].join("\n"),
    expected: {
      status: {
        settings: {
          "commit.format": "any",
          "sync.auto_pull": "true",
          "worktree.location_template": "../{repo}.{branch}",
          "worktree.harness_dirs": ".codex, .claude,.codex",
        },
        defaulted: [],
        notDefaulted: [
          "commit.format",
          "sync.auto_pull",
          "worktree.location_template",
          "worktree.harness_dirs",
        ],
        warningIncludes: [],
      },
      commitCheck: { kind: "active", findingCodes: [] },
      worktree: {
        location: { kind: "value", value: "../arc-framework.feat-example" },
        harnessDirs: { kind: "value", value: [".codex", ".claude"] },
      },
      validator: {
        passes: EMPTY_CONFIG_VALIDATION_PASSES,
        warnings: 0,
        errors: 0,
        exitCode: 0,
        lineIncludes: ["PASS  commit.format: any", "PASS  hooks.subject_max_length: 00080"],
      },
    },
  },
  {
    id: "invalid-values-retain-adapter-specific-failure-policy",
    kinds: ["invalid"],
    config: [
      "commit.format: strict",
      "hooks.subject_max_length: 9",
      "sync.auto_pull: sometimes",
      "worktree.location_template: ''",
      "worktree.harness_dirs: .git",
    ].join("\n"),
    expected: {
      status: {
        settings: {
          "commit.format": "strict",
          "sync.auto_pull": "false",
          "worktree.location_template": "",
          "worktree.harness_dirs": ".git",
        },
        defaulted: [],
        notDefaulted: ["commit.format", "sync.auto_pull", "worktree.location_template"],
        warningIncludes: ["sync.auto_pull", "sometimes"],
      },
      commitCheck: {
        kind: "invalid",
        findingCodes: ["config.invalid-value", "config.invalid-number"],
      },
      worktree: {
        location: { kind: "throws", messageIncludes: "Too small" },
        harnessDirs: { kind: "throws", messageIncludes: "reserved directory" },
      },
      validator: {
        // Three baseline key checks fail; the location-template error adds no pass.
        passes: EMPTY_CONFIG_VALIDATION_PASSES - 3,
        warnings: 0,
        errors: 4,
        exitCode: 2,
        lineIncludes: [
          "ERROR commit.format: 'strict' is not valid",
          "ERROR hooks.subject_max_length: '9' must be an unsigned base-10 safe integer >= 10",
          "ERROR worktree.location_template: '' is not valid",
        ],
      },
    },
  },
  {
    id: "bare-empty-definitions-select-defaults",
    kinds: ["bare-empty"],
    config: [
      "commit.format:",
      "sync.auto_pull:",
      "worktree.location_template:",
      "worktree.harness_dirs:",
    ].join("\n"),
    expected: {
      status: {
        settings: {
          "commit.format": "conventional",
          "sync.auto_pull": "false",
          "worktree.location_template": "../{repo}.{name}",
          "worktree.harness_dirs": ".claude,.codex,.gemini,.opencode",
        },
        defaulted: [
          "commit.format",
          "sync.auto_pull",
          "worktree.location_template",
          "worktree.harness_dirs",
        ],
        notDefaulted: [],
        warningIncludes: [],
      },
      commitCheck: { kind: "active", findingCodes: [] },
      worktree: {
        location: { kind: "value", value: "../arc-framework.example" },
        harnessDirs: { kind: "value", value: [".claude", ".codex", ".gemini", ".opencode"] },
      },
      validator: {
        passes: EMPTY_CONFIG_VALIDATION_PASSES,
        warnings: 0,
        errors: 0,
        exitCode: 0,
        lineIncludes: ["PASS  commit.format: [absent, default: conventional]"],
      },
    },
  },
  {
    id: "quoted-empty-definitions-remain-present",
    kinds: ["quoted-empty"],
    config: [
      "commit.format: ''",
      "sync.auto_pull: ''",
      "worktree.location_template: \"\"",
      "worktree.harness_dirs: ''",
    ].join("\n"),
    expected: {
      status: {
        settings: {
          "commit.format": "",
          "sync.auto_pull": "false",
          "worktree.location_template": "",
          "worktree.harness_dirs": "",
        },
        defaulted: [],
        notDefaulted: [
          "commit.format",
          "sync.auto_pull",
          "worktree.location_template",
          "worktree.harness_dirs",
        ],
        warningIncludes: ["sync.auto_pull"],
      },
      commitCheck: { kind: "invalid", findingCodes: ["config.invalid-value"] },
      worktree: {
        location: { kind: "throws", messageIncludes: "Too small" },
        harnessDirs: { kind: "value", value: [] },
      },
      validator: {
        passes: EMPTY_CONFIG_VALIDATION_PASSES,
        warnings: 0,
        errors: 1,
        exitCode: 2,
        lineIncludes: [
          "PASS  commit.format: [absent, default: conventional]",
          "ERROR worktree.location_template: '' is not valid",
        ],
      },
    },
  },
  {
    id: "unknown-keys-are-tolerated-or-warned-at-the-owning-boundary",
    kinds: ["unknown"],
    config: "unknown.setting: first\nunknown.setting: second",
    expected: {
      status: {
        settings: { "commit.format": "conventional" },
        defaulted: ["commit.format"],
        notDefaulted: [],
        warningIncludes: [],
      },
      commitCheck: { kind: "active", findingCodes: [] },
      worktree: {
        location: { kind: "value", value: "../arc-framework.example" },
        harnessDirs: { kind: "value", value: [".claude", ".codex", ".gemini", ".opencode"] },
      },
      validator: {
        passes: EMPTY_CONFIG_VALIDATION_PASSES,
        warnings: 2,
        errors: 0,
        exitCode: 1,
        lineIncludes: ["WARN  Unknown key: 'unknown.setting' (possible typo?)"],
      },
    },
  },
  {
    id: "duplicate-known-keys-use-the-first-definition",
    kinds: ["duplicate"],
    config: [
      "commit.format: any",
      "commit.format: custom",
      "worktree.location_template: ../{repo}.{name}",
      "worktree.location_template: ../ignored/{branch}",
    ].join("\n"),
    expected: {
      status: {
        settings: {
          "commit.format": "any",
          "worktree.location_template": "../{repo}.{name}",
        },
        defaulted: [],
        notDefaulted: ["commit.format", "worktree.location_template"],
        warningIncludes: [],
      },
      commitCheck: { kind: "active", findingCodes: [] },
      worktree: {
        location: { kind: "value", value: "../arc-framework.example" },
        harnessDirs: { kind: "value", value: [".claude", ".codex", ".gemini", ".opencode"] },
      },
      validator: {
        passes: EMPTY_CONFIG_VALIDATION_PASSES,
        warnings: 0,
        errors: 0,
        exitCode: 0,
        lineIncludes: ["PASS  commit.format: any"],
      },
    },
  },
] as const;
