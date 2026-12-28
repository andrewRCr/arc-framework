/** the command's category lines, decoded for assertions */
export function readListingLines(stdout: string): unknown[] {
  return stdout.trimEnd().split("\n").filter(Boolean).map(line => JSON.parse(line) as unknown);
}

/** expected category lines for the time-limit command */
export function expectedListingLines({ defaultStatus, categories = {} }: {
  readonly defaultStatus: ListingStatus;
  readonly categories?: Partial<Record<string, { readonly status?: ListingStatus; readonly items?: readonly unknown[] }>>;
}): unknown[] {
  return [
    "what could come down",
    "suspected hangs",
    "helper and hook limits a stop reached",
    "time limits that ended no test",
    "cases too slow for the ceiling and changes the script could not make consistent",
    "rows it could not map",
    "cases held off the come-down list",
    "the project defaults' cases that need a class of their own",
    "other diagnostics",
  ].map(category => ({
    category,
    status: categories[category]?.status ?? defaultStatus,
    items: categories[category]?.items ?? [],
  }));
}

type ListingStatus = "listed" | "unavailable";
