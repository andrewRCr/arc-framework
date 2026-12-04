/** Shared diagnostics for checking the package install. */

/** A package defect and the change needed to resolve it. */
export interface InstallCheckDiagnostic {
  /** Stable identifier for the kind of defect. */
  code: string;
  /** Package source path or claim target that locates the defect. */
  path: string;
  message: string;
  remedy: string;
}
