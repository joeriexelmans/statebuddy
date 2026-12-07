type Callbacks<T> = {
  null: () => T,
  undefined: () => T,
  number: (n: number) => T,
  string: (s: string) => T,
  boolean: (b: boolean) => T,
  array: (arr: any[]) => T,
  object: (obj: {[key: string]: any}) => T,
  map: (m: Map<string, any>) => T,
  set: (s: Set<any>) => T,
  error: () => T,
}

// If you wanna recursively work with JSON data, there's some (accidental) complexity in figuring out what that type is at each level. This function takes care of that (and nothing more).
// Not entirely JSON btw: JSON doesn't have 'undefined'.
export function transformJSON<T>(
  value: any,
  {
    number: onNumber,
    string: onString,
    boolean: onBoolean,
    object: onObject,
    map: onMap,
    set: onSet,
    array: onArray,
    null: onNull,
    undefined: onUndefined,
    error: onError,
  }: Callbacks<T>,
) {
  if (value === null) return onNull();
  if (value === undefined) return onUndefined();

  switch (typeof value) {
    case "number":  return onNumber(value);
    case "string":  return onString(value);
    case "boolean": return onBoolean(value);
    case "object":
      if (Array.isArray(value)) {
        return onArray(value);
      }
      if (value instanceof Map) {
        return onMap(value);
      }
      if (value instanceof Set) {
        return onSet(value);
      }
      return onObject(value);
    default:
      return onError();
  }
}
