import { getCandidateKeys } from "@/lib/variable-keys";
import { LOCAL_VARIABLES_STORAGE_KEY } from "@/lib/variables";
import { hasVariableValue } from "@/lib/required-variables";

const inflightVariableRequests = new Map<string, Promise<unknown | null>>();

function setLocalVariableValue(name: string, value: string): void {
  if (typeof window === "undefined") {
    return;
  }

  const raw = localStorage.getItem(LOCAL_VARIABLES_STORAGE_KEY);
  let variableMap: Record<string, unknown> = {};

  if (raw) {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        variableMap = parsed as Record<string, unknown>;
      }
    } catch {
      variableMap = {};
    }
  }

  if (variableMap[name] === value) {
    return;
  }

  variableMap[name] = value;
  localStorage.setItem(LOCAL_VARIABLES_STORAGE_KEY, JSON.stringify(variableMap));
  window.dispatchEvent(new CustomEvent("local-storage-change", { detail: { key: name } }));
}

function getLocalVariableValue(name: string): unknown | null {
  if (typeof window === "undefined") {
    return null;
  }

  const raw = localStorage.getItem(LOCAL_VARIABLES_STORAGE_KEY);
  if (!raw) {
    return null;
  }

  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }

    const variableMap = parsed as Record<string, unknown>;
    for (const key of getCandidateKeys(name)) {
      if (Object.prototype.hasOwnProperty.call(variableMap, key)) {
        return variableMap[key] ?? null;
      }
    }

    return null;
  } catch {
    return null;
  }
}

export async function resolveClientVariable<T = unknown>(name: string): Promise<T | null> {
  const localValue = getLocalVariableValue(name);
  if (localValue !== null && localValue !== undefined) {
    return localValue as T;
  }

  const inflightRequest = inflightVariableRequests.get(name);
  if (inflightRequest) {
    return (await inflightRequest) as T | null;
  }

  const request = (async () => {
    const response = await fetch("/api/variables/resolve", {
      body: JSON.stringify({ name }),
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
      },
      method: "POST",
    });

    if (!response.ok) {
      return null;
    }

    const bodyText = await response.text();
    if (bodyText.trim().length === 0) {
      return null;
    }

    let resolvedValue: T | null = null;
    try {
      const data = JSON.parse(bodyText) as { value?: T | null };
      resolvedValue = data.value ?? null;
    } catch {
      resolvedValue = null;
    }

    if (typeof resolvedValue === "string") {
      setLocalVariableValue(name, resolvedValue);
    }
    return resolvedValue;
  })().finally(() => {
    inflightVariableRequests.delete(name);
  });

  inflightVariableRequests.set(name, request);
  return (await request) as T | null;
}

/**
 * Returns the names from `names` that have no value in browser storage or on the server.
 * The server is only asked whether a variable exists, so secret values are never sent to the browser.
 *
 * @param {string[]} names - The variable names to check.
 * @returns {Promise<string[]>} The names with no value.
 * @throws {Error} When the server check fails.
 */
export async function findMissingClientVariables(names: string[]): Promise<string[]> {
  const unresolvedLocally = names.filter((name) => !hasVariableValue(getLocalVariableValue(name)));
  if (unresolvedLocally.length === 0) {
    return [];
  }

  const response = await fetch("/api/variables/missing", {
    body: JSON.stringify({ names: unresolvedLocally }),
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
    },
    method: "POST",
  });

  if (!response.ok) {
    throw new Error(`Unable to check variables (HTTP ${response.status})`);
  }

  const data = (await response.json()) as { missing?: unknown };
  if (!Array.isArray(data.missing)) {
    throw new Error("Unable to check variables");
  }

  const missingOnServer = new Set(data.missing.filter((name): name is string => typeof name === "string"));
  return unresolvedLocally.filter((name) => missingOnServer.has(name));
}

const TEMPLATE_PLACEHOLDER_PATTERN =
  /\$\{\s*(?:process\.env(?:\[\s*(?:"([^"]+)"|'([^']+)')\s*\]|\.([A-Za-z_][\w]*))|([A-Za-z_][\w]*))\s*\}/g;

/**
 * Reports whether a string contains template placeholders that resolveClientTemplate would replace.
 *
 * @param {string} value - The string to inspect.
 * @returns {boolean} True when at least one placeholder is present.
 */
export function hasTemplatePlaceholders(value: string): boolean {
  // Use a non-global copy: test() on the shared global pattern would move its lastIndex,
  // and matchAll() copies lastIndex, so later resolving would skip placeholders.
  return new RegExp(TEMPLATE_PLACEHOLDER_PATTERN.source).test(value);
}

/**
 * Replaces template placeholders in a string with variable values.
 * Supports `${process.env["NAME"]}`, `${process.env['NAME']}`, `${process.env.NAME}` and `${NAME}`.
 * Values are looked up with resolveClientVariable, so the same rules apply as for other variables.
 *
 * @param {string} template - The string that may contain placeholders.
 * @returns {Promise<string>} The string with every placeholder replaced.
 * @throws {Error} When a placeholder has no value.
 */
export async function resolveClientTemplate(template: string): Promise<string> {
  const names = Array.from(template.matchAll(TEMPLATE_PLACEHOLDER_PATTERN), (match) =>
    match[1] ?? match[2] ?? match[3] ?? match[4]
  );
  if (names.length === 0) {
    return template;
  }

  const values = new Map<string, string>();
  for (const name of new Set(names)) {
    const value = await resolveClientVariable<unknown>(name);
    if (!hasVariableValue(value)) {
      throw new Error(`Missing value for variable: ${name}`);
    }
    values.set(name, String(value));
  }

  return template.replace(TEMPLATE_PLACEHOLDER_PATTERN, (_match, dq?: string, sq?: string, dot?: string, bare?: string) =>
    values.get((dq ?? sq ?? dot ?? bare) as string) as string
  );
}
