/**
 * Helpers for working out which variables an MDX component needs before it can run.
 * Kept free of browser/server dependencies so it can be shared by both sides.
 */

import { InstanceDockerEnv } from "./types";

const TEMPLATE_PLACEHOLDER_PATTERN = /\$\{([^}]+)\}/g;

/**
 * Returns the unique variable names referenced by `${VAR}` placeholders in a value.
 *
 * @param {string | null | undefined} value - The raw value that may contain placeholders.
 * @returns {string[]} The referenced variable names, in order of first appearance.
 */
export function extractTemplateVariableNames(value?: string | null): string[] {
  if (typeof value !== "string" || value.length === 0) {
    return [];
  }

  const names = [...value.matchAll(TEMPLATE_PLACEHOLDER_PATTERN)]
    .map((match) => match[1]?.trim() ?? "")
    .filter((name) => name.length > 0);

  return Array.from(new Set(names));
}

/**
 * Whether an env entry must have its variables resolved before the container can start.
 * Secret variables are required by default because the server refuses to start without them.
 *
 * @param {InstanceDockerEnv} entry - The env entry to inspect.
 * @returns {boolean} True when the entry is required.
 */
export function isEnvEntryRequired(entry: InstanceDockerEnv): boolean {
  if (typeof entry.required === "boolean") {
    return entry.required;
  }

  return entry.isVariable === true && entry.isSecret === true;
}

/**
 * Returns the variable names that must exist for the given env entries to resolve.
 *
 * - Required entries containing `${VAR}` placeholders need every referenced variable.
 * - Required `isVariable` entries without a literal fallback value need a variable named after the entry.
 *
 * @param {InstanceDockerEnv[]} env - The env entries passed to a Docker component.
 * @returns {string[]} The unique required variable names.
 */
export function getRequiredEnvVariableNames(env: InstanceDockerEnv[] = []): string[] {
  const names: string[] = [];

  for (const entry of env) {
    if (!isEnvEntryRequired(entry)) {
      continue;
    }

    const templateNames = extractTemplateVariableNames(entry.value);
    if (templateNames.length > 0) {
      names.push(...templateNames);
      continue;
    }

    if (entry.isVariable && (entry.value ?? "") === "") {
      names.push(entry.name);
    }
  }

  return Array.from(new Set(names));
}

/**
 * Whether a resolved variable value counts as present.
 *
 * @param {unknown} value - The resolved value.
 * @returns {boolean} False for null, undefined, and blank strings.
 */
export function hasVariableValue(value: unknown): boolean {
  if (value === null || value === undefined) {
    return false;
  }

  return typeof value !== "string" || value.trim().length > 0;
}

/**
 * Builds the user-facing message shown when required variables are missing.
 *
 * @param {string[]} names - The missing variable names.
 * @returns {string} The message.
 */
export function formatMissingVariablesMessage(names: string[]): string {
  const label = names.length === 1 ? "variable" : "variables";
  return `Missing required ${label}: ${names.join(", ")}. Set ${names.length === 1 ? "it" : "them"} before running this component.`;
}
