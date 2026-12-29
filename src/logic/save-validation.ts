export type Parser<T> = (value: unknown, path: string) => T;

export function invalidSave(path: string, reason: string): never {
  throw new Error(`Invalid save at ${path}: ${reason}.`);
}

export const numberValue = (min = -Number.MAX_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER, integer = false): Parser<number> =>
  (value, path) => typeof value === "number" && Number.isFinite(value) && value >= min && value <= max && (!integer || Number.isSafeInteger(value))
    ? value : invalidSave(path, `expected ${integer ? "an integer" : "a finite number"} between ${min} and ${max}`);

export const booleanValue: Parser<boolean> = (value, path) =>
  typeof value === "boolean" ? value : invalidSave(path, "expected a boolean");

export const stringValue: Parser<string> = (value, path) =>
  typeof value === "string" && value.length <= 2000 ? value : invalidSave(path, "expected a string of at most 2000 characters");

export function enumValue<T extends string | number>(values: readonly T[]): Parser<T> {
  return (value, path) => values.find((entry) => entry === value) ?? invalidSave(path, "unrecognized value");
}

export function nullable<T>(parse: Parser<T>): Parser<T | null> {
  return (value, path) => value === null ? null : parse(value, path);
}

export function optional<T>(parse: Parser<T>): Parser<T | undefined> {
  return (value, path) => value === undefined ? undefined : parse(value, path);
}

/** Uses `fallback` when an older save lacks the field. */
export function withDefault<T>(parse: Parser<T>, fallback: () => T): Parser<T> {
  return (value, path) => value === undefined ? fallback() : parse(value, path);
}

export function arrayValue<T>(parse: Parser<T>, max = 100000): Parser<T[]> {
  return (value, path) => {
    if (!Array.isArray(value) || value.length > max) return invalidSave(path, `expected an array of at most ${max} items`);
    return value.map((entry, index) => parse(entry, `${path}[${index}]`));
  };
}

export function recordValue(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return invalidSave(path, "expected an object");
  return value as Record<string, unknown>;
}

export function objectValue<S extends Record<string, Parser<unknown>>>(shape: S): Parser<{ [K in keyof S]: ReturnType<S[K]> }> {
  return (value, path) => {
    const source = recordValue(value, path);
    for (const key of Object.keys(source)) {
      if (!Object.prototype.hasOwnProperty.call(shape, key)) invalidSave(`${path}.${key}`, "unknown field");
    }
    // Each output key is parsed with the matching member of the schema.
    return Object.fromEntries(Object.entries(shape).map(([key, parse]) => [key, parse(source[key], `${path}.${key}`)])) as { [K in keyof S]: ReturnType<S[K]> };
  };
}

export function dictionaryValue<T>(parse: Parser<T>, keyValid: (key: string) => boolean): Parser<Record<string, T>> {
  return (value, path) => {
    const source = recordValue(value, path);
    const entries = Object.entries(source);
    if (entries.length > 100000) return invalidSave(path, "too many entries");
    return Object.fromEntries(entries.map(([key, entry]) => {
      if (!keyValid(key)) invalidSave(`${path}.${key}`, "invalid key");
      return [key, parse(entry, `${path}.${key}`)];
    }));
  };
}

export const idValue = numberValue(1, Number.MAX_SAFE_INTEGER - 1, true);
export const indexValue = numberValue(0, 100000, true);
export const numericKey = (key: string) => /^(0|[1-9]\d*)$/.test(key) && Number.isSafeInteger(Number(key));

export function uniqueIds(values: readonly number[], path: string) {
  if (new Set(values).size !== values.length) invalidSave(path, "duplicate identity");
}
