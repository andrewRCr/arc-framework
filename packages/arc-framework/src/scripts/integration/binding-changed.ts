/** the error that tells a changed binding from a read that failed */

/** an authoritative read proves that an approved integration binding changed */
export class IntegrationBindingChangedError extends Error {
  constructor(
    readonly binding: "identity" | "target",
    message: string,
  ) {
    super(message);
    this.name = "IntegrationBindingChangedError";
  }
}
