/** three versions of one thing, and the plain choice between them */

/** what the base and the two copies of a merge have */
export interface Copies<T> { readonly base: T; readonly current: T; readonly incoming: T }

/** take what one copy changed, or what both agree on
 * @param base - what both copies found
 * @param current - what the one copy has
 * @param incoming - what the other copy has
 * @returns the choice, or undefined when they changed it apart
 */
export function threeWay<T>(base: T, current: T, incoming: T): T | undefined {
  if (current === incoming || incoming === base) return current;
  return current === base ? incoming : undefined;
}
