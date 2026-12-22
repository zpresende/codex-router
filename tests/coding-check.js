// Evaluated only by the disposable JavaScriptCore helper. Capture the built-ins
// before calling the candidate. Only the input is visible to that function.
Object.freeze((candidate, fixture) => {
  "use strict";
  const [input, expected] = fixture;
  const { freeze, getOwnPropertyDescriptor, hasOwn, is } = Object;
  const { ownKeys } = Reflect;
  const { isArray } = Array;

  function protect(value) {
    if (value === null || typeof value !== "object") return;
    for (const key of ownKeys(value)) protect(value[key]);
    freeze(value);
  }

  // Compare against the finite tree from the fixture. Serialization would
  // coerce non-finite numbers, omit properties and invoke user-defined toJSON.
  function matches(actual, wanted) {
    if (wanted === null || typeof wanted !== "object") return is(actual, wanted);
    if (actual === null || typeof actual !== "object" || isArray(actual) !== isArray(wanted))
      return false;
    const keys = ownKeys(wanted);
    if (ownKeys(actual).length !== keys.length) return false;
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const field = getOwnPropertyDescriptor(actual, key);
      if (
        !field ||
        !hasOwn(field, "value") ||
        field.enumerable !== getOwnPropertyDescriptor(wanted, key).enumerable ||
        !matches(field.value, wanted[key])
      )
        return false;
    }
    return true;
  }

  protect(input);
  return matches(candidate(input), expected);
});
