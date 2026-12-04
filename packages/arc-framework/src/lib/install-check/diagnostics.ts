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

/** Describe a reference whose definition is missing from the installed document. */
export function undefinedReference(label: string): Omit<InstallCheckDiagnostic, "path"> {
  return {
    code: "undefined-reference",
    message: `undefined reference -> [${label}]`,
    remedy: "Add the definition, or keep the usage inside the same arc:if block as its definition.",
  };
}
