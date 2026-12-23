/**
 * schema-backed path-safe identity shared by work units and cohorts
 */

import { z } from "zod";

/** lowercase alphanumeric segments joined by single hyphens */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** runtime authority for path-safe slugs */
export const SlugSchema = z.string().regex(SLUG_PATTERN).brand<"Slug">();

/** a schema-validated path-safe slug */
export type Slug = z.infer<typeof SlugSchema>;

/**
 * check and narrow a string to the branded slug type
 *
 * @param value - candidate path identity
 * @returns whether the candidate satisfies {@link SlugSchema}
 */
export function isSlugSafe(value: string): value is Slug {
  return SlugSchema.safeParse(value).success;
}
