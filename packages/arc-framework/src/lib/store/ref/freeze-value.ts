/** Keep only data whose entire value can be made immutable. */
import { types } from "node:util";

/** Freeze the whole graph after checking that it consists of acyclic data. */
export function freezeValueLike(value: unknown): boolean {
  const complete = new Set<object>();
  if (!collectValueObjects(value, new Set(), complete)) return false;
  for (const object of complete) Object.freeze(object);
  return true;
}

function collectValueObjects(value: unknown, ancestors: Set<object>, complete: Set<object>): boolean {
  if (value === null || typeof value !== "object") return typeof value !== "function";
  if (complete.has(value)) return true;
  if (ancestors.has(value) || !isPlainData(value)) return false;
  ancestors.add(value);
  for (const key of Reflect.ownKeys(value)) {
    const property = Object.getOwnPropertyDescriptor(value, key);
    if (!property || !("value" in property) || !collectValueObjects(property.value, ancestors, complete)) return false;
  }
  ancestors.delete(value);
  complete.add(value);
  return true;
}

function isPlainData(value: object): boolean {
  if (types.isProxy(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return Array.isArray(value) ? prototype === Array.prototype : prototype === Object.prototype || prototype === null;
}
