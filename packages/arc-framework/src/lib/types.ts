/**
 * Shared type definitions for the ARC CLI.
 *
 * Manifest schema, file entry metadata, install configuration, and init
 * recipe types used across manifest I/O, init, update, and status commands.
 */

import type { ReadFileFn, WriteFileFn, MkdirFn } from "./template/index.js";
import type { GitExec } from "./git/index.js";
import type { InstallClaimClass, InstallClaimsTable } from "./template/claims-schema.js";
import type { IgnoreSetupIO } from "./template/ignore-files.js";

// --- Core I/O ---

/** Read-only I/O — the minimal set shared by all commands. */
export interface ReadIO {
  readFile: ReadFileFn;
}

/** Full I/O for commands that write files and run git. */
export interface CoreIO extends ReadIO, IgnoreSetupIO {
  writeFile: WriteFileFn;
  mkdir: MkdirFn;
  exec: GitExec;
}

// --- Manifest and File Metadata ---

/** File classification determines update behavior during `arc update`. */
export type Classification = InstallClaimClass;

/** Per-file metadata tracked in the manifest. */
export interface FileEntry {
  classification: Classification;
  /** SHA-256 of pristine content. Omitted for Scaffolded files (adopter-owned, no baseline). */
  pristine_hash?: string;
}

/** Adopter's init configuration, stored in the manifest for re-rendering during updates. */
export interface InstallConfig {
  project_name: string;
  pm_mode: string;
  tools: string[];
  team_mode?: boolean;
}

/** Top-level manifest structure (`.arc/system/.internal/manifest.json`). */
export interface Manifest {
  schema_version: number;
  framework_version: string;
  installed_at: string;
  install_config: InstallConfig;
  files: Record<string, FileEntry>;
}

/** Parsed prompts and package install claims. */
export type Recipe = InstallClaimsTable;
