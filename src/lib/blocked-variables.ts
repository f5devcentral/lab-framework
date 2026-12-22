/**
 * Operator-controlled block list for variables that lab documents must not read or change.
 *
 * Lab documents are trusted like code: they can read any variable the framework can see
 * (environment variables, lab info, UDF metadata) through templates, GetVariable, API checks
 * and Docker env/attrs. Operators who keep platform secrets in the framework's environment
 * can list them in BLOCKED_VARIABLES so documents and browsers cannot reach them.
 *
 * This module is deliberately not a "use server" file, so its functions are not exposed
 * as public server actions.
 */

export const BLOCKED_VARIABLES_KEY = "BLOCKED_VARIABLES";

function parseBlockedPatterns(raw: string | undefined): RegExp[] {
  if (!raw) {
    return [];
  }

  return raw
    .split(/[\s,]+/)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      // "*" matches any run of characters; everything else is literal.
      const source = entry
        .split("*")
        .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))
        .join(".*");
      return new RegExp(`^${source}$`, "i");
    });
}

/**
 * Reports whether a variable name is blocked.
 * Names are compared case-insensitively, and "*" in BLOCKED_VARIABLES matches any characters
 * (for example "*_TOKEN"). BLOCKED_VARIABLES itself is always blocked, so it cannot be read
 * or overwritten from a document or the browser.
 *
 * @param {string} name - The variable name to check.
 * @returns {boolean} True when the name must not be read or changed.
 */
export function isVariableBlocked(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length === 0) {
    return false;
  }

  if (trimmed.toUpperCase() === BLOCKED_VARIABLES_KEY) {
    return true;
  }

  return parseBlockedPatterns(process.env[BLOCKED_VARIABLES_KEY]).some((pattern) => pattern.test(trimmed));
}
