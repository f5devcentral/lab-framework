/**
 * Kubernetes CLIs the lab shell is allowed to run. These receive the pinned --context/--namespace flags.
 */
export const KUBERNETES_CLI_ALLOWED_COMMANDS = ["oc", "kubectl"] as const;

/**
 * Text-filter commands the lab shell allows, only after a `|` so they process Kubernetes CLI output.
 * They never receive the cluster target flags.
 */
export const KUBERNETES_SHELL_FILTER_COMMANDS = ["grep", "jq"] as const;

/**
 * Every command the lab shell accepts.
 */
export const KUBERNETES_SHELL_ALLOWED_COMMANDS = [
  ...KUBERNETES_CLI_ALLOWED_COMMANDS,
  ...KUBERNETES_SHELL_FILTER_COMMANDS,
] as const;

/**
 * Maximum time a single CLI invocation may run before it is terminated.
 */
export const KUBERNETES_CLI_TIMEOUT_MS = 30_000;

/**
 * Maximum number of output bytes captured from a single CLI invocation.
 */
export const KUBERNETES_CLI_MAX_OUTPUT_BYTES = 1_000_000;

/**
 * Characters that are rejected because they imply shell composition rather than a single CLI call.
 */
const DISALLOWED_SHELL_CHARACTERS = [";", "`", "$", ">", "<", "\n", "\r"];

export type KubernetesCliName = (typeof KUBERNETES_SHELL_ALLOWED_COMMANDS)[number];

type KubernetesShellFilterName = (typeof KUBERNETES_SHELL_FILTER_COMMANDS)[number];

/**
 * Whether a command is a text filter (grep, jq) rather than a Kubernetes CLI.
 *
 * @param {string} command - The command name.
 * @returns {boolean} True for filter commands.
 */
export function isKubernetesShellFilterCommand(command: string): command is KubernetesShellFilterName {
  return (KUBERNETES_SHELL_FILTER_COMMANDS as readonly string[]).includes(command);
}

function formatCommandList(commands: readonly string[]): string {
  return commands.length <= 2
    ? commands.join(" and ")
    : `${commands.slice(0, -1).join(", ")}, and ${commands[commands.length - 1]}`;
}

/**
 * Error shown when a command outside the allow-list is entered.
 */
export const DISALLOWED_COMMAND_MESSAGE = `Only ${formatCommandList(KUBERNETES_SHELL_ALLOWED_COMMANDS)} commands are allowed.`;

/**
 * Error shown when a filter command is used anywhere other than after a pipe.
 */
export const FILTER_COMMAND_POSITION_MESSAGE = `${formatCommandList(KUBERNETES_SHELL_FILTER_COMMANDS)} can only be used after "|" to filter ${formatCommandList(KUBERNETES_CLI_ALLOWED_COMMANDS)} output.`;

export type KubernetesCliTarget = {
  context?: string;
  namespace?: string;
};

export type ParsedKubernetesCliCommand = {
  command: KubernetesCliName;
  args: string[];
};

export type KubernetesCliResult = {
  command: string;
  output: string;
  exitCode: number;
  isError: boolean;
};

/**
 * Splits a command string into tokens, honoring single and double quoted segments.
 *
 * @param {string} input - The raw command string.
 * @returns {string[]} The parsed tokens.
 * @throws {Error} When a quote is left unterminated or a shell control character is used.
 */
function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let hasCurrent = false;
  let quoteCharacter: '"' | "'" | null = null;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];

    if (quoteCharacter !== null) {
      if (character === quoteCharacter) {
        quoteCharacter = null;
        continue;
      }
      current += character;
      continue;
    }

    if (character === '"' || character === "'") {
      quoteCharacter = character;
      hasCurrent = true;
      continue;
    }

    if (character === "&" || character === "|") {
      if (character === "&" && input[index + 1] === "&") {
        throw new Error(
          'Shell operators are not supported. Remove "&&" and run a single command.'
        );
      }

      if (character === "|" && input[index + 1] === "|") {
        throw new Error(
          'Shell operators are not supported. Remove "||" and run a single command.'
        );
      }

      throw new Error(
        `Shell operators are not supported. Remove "${character}" and run a single command.`
      );
    }

    if (DISALLOWED_SHELL_CHARACTERS.includes(character)) {
      throw new Error(
        `Shell operators are not supported. Remove "${character}" and run a single command.`
      );
    }

    if (character === " " || character === "\t") {
      if (hasCurrent) {
        tokens.push(current);
        current = "";
        hasCurrent = false;
      }
      continue;
    }

    current += character;
    hasCurrent = true;
  }

  if (quoteCharacter !== null) {
    throw new Error("Unterminated quote in command.");
  }

  if (hasCurrent) {
    tokens.push(current);
  }

  return tokens;
}

function splitKubernetesCliCommandChainSegments(
  input: string
): { segments: string[]; operators: Array<"&&" | "|"> } {
  const segments: string[] = [];
  const operators: Array<"&&" | "|"> = [];
  let current = "";
  let quoteCharacter: '"' | "'" | null = null;

  for (let index = 0; index < input.length; index += 1) {
    const character = input[index];
    const nextCharacter = input[index + 1];

    if (quoteCharacter !== null) {
      if (character === quoteCharacter) {
        quoteCharacter = null;
        current += character;
        continue;
      }

      current += character;
      continue;
    }

    if (character === '"' || character === "'") {
      quoteCharacter = character;
      current += character;
      continue;
    }

    if (character === "&") {
      if (nextCharacter !== "&") {
        throw new Error(
          'Shell operators are not supported. Remove "&" and run a single command.'
        );
      }

      const trimmed = current.trim();
      if (trimmed.length === 0) {
        throw new Error(
          'Shell operators are not supported. Remove "&&" and run a single command.'
        );
      }

      segments.push(trimmed);
      current = "";
      operators.push("&&");
      index += 1;
      continue;
    }

    if (character === "|") {
      if (nextCharacter === "|") {
        throw new Error(
          'Shell operators are not supported. Remove "||" and run a single command.'
        );
      }

      const trimmed = current.trim();
      if (trimmed.length === 0) {
        throw new Error(
          'Shell operators are not supported. Remove "|" and run a single command.'
        );
      }

      segments.push(trimmed);
      current = "";
      operators.push("|");
      continue;
    }

    if (DISALLOWED_SHELL_CHARACTERS.includes(character)) {
      throw new Error(
        `Shell operators are not supported. Remove "${character}" and run a single command.`
      );
    }

    current += character;
  }

  if (quoteCharacter !== null) {
    throw new Error("Unterminated quote in command.");
  }

  const finalSegment = current.trim();
  if (finalSegment.length === 0) {
    if (segments.length === 0) {
      throw new Error("Enter a command to run.");
    }

    throw new Error(
      'Shell operators are not supported. Remove the trailing operator and run a single command.'
    );
  }

  segments.push(finalSegment);
  return { segments, operators };
}

/**
 * Validates that a command string invokes an allowed Kubernetes CLI and parses its arguments.
 *
 * @param {string} input - The raw command string entered by the lab user.
 * @returns {ParsedKubernetesCliCommand} The allowed command name and its arguments.
 * @throws {Error} When the command is empty or is not an allowed CLI.
 */
export function parseKubernetesCliCommand(input: string): ParsedKubernetesCliCommand {
  const tokens = tokenizeCommand(input.trim());

  if (tokens.length === 0) {
    throw new Error("Enter a command to run.");
  }

  const [command, ...args] = tokens;
  const allowedCommand = KUBERNETES_SHELL_ALLOWED_COMMANDS.find(
    (candidate) => candidate === command
  );

  if (allowedCommand === undefined) {
    throw new Error(DISALLOWED_COMMAND_MESSAGE);
  }

  return { command: allowedCommand, args };
}

/**
 * Parses and validates every segment of a chain, enforcing that filters only follow a pipe.
 */
function parseValidatedChain(input: string): {
  parsed: ParsedKubernetesCliCommand[];
  operators: Array<"&&" | "|">;
} {
  const { segments, operators } = splitKubernetesCliCommandChainSegments(input.trim());
  const parsed = segments.map((segment) => parseKubernetesCliCommand(segment));

  parsed.forEach((entry, index) => {
    if (isKubernetesShellFilterCommand(entry.command) && operators[index - 1] !== "|") {
      throw new Error(FILTER_COMMAND_POSITION_MESSAGE);
    }
  });

  return { parsed, operators };
}

/**
 * Parses a command chain that combines allowed commands with && or |.
 * grep and jq are only accepted directly after a `|`.
 *
 * @param {string} input - The raw command string entered by the lab user.
 * @returns {ParsedKubernetesCliCommand[]} Each command segment in order.
 */
export function parseKubernetesCliCommandChain(input: string): ParsedKubernetesCliCommand[] {
  return parseValidatedChain(input).parsed;
}

/**
 * Quotes a single argument so bash treats it as one literal word.
 *
 * @param {string} value - The argument.
 * @returns {string} The shell-safe argument.
 */
export function quoteShellArgument(value: string): string {
  if (/^[A-Za-z0-9_@%+=:,./-]+$/.test(value)) {
    return value;
  }

  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Rebuilds a validated shell chain with target flags injected into each command segment.
 *
 * @param {string} input - The raw command string entered by the lab user.
 * @param {KubernetesCliTarget} target - The pinned cluster context and namespace.
 * @returns {string} The shell-safe chain string.
 */
export function buildKubernetesCliCommandChain(
  input: string,
  target: KubernetesCliTarget = {}
): string {
  const { parsed, operators } = parseValidatedChain(input);
  const targetArgs = buildKubernetesCliTargetArgs(target);

  // Arguments were unquoted by the tokenizer, so re-quote each one before handing the chain to bash.
  // Without this, quoted text such as "a|b" or a jq filter would be re-interpreted by the shell.
  const renderedSegments = parsed.map((entry) => {
    const commandTargetArgs = isKubernetesShellFilterCommand(entry.command) ? [] : targetArgs;
    return [entry.command, ...commandTargetArgs, ...entry.args].map(quoteShellArgument).join(" ");
  });

  return renderedSegments.reduce((result, segment, index) => {
    const next = result + (index > 0 ? ` ${operators[index - 1]} ` : "") + segment;
    return next;
  }, "");
}

// Rejects values that could be read as additional flags rather than a target name.
const TARGET_VALUE_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/@-]*$/;

/**
 * Builds the global flags that pin a command to a specific cluster context and namespace.
 *
 * @param {KubernetesCliTarget} target - The context and namespace supplied by the lab author.
 * @returns {string[]} The flags to place directly after the CLI name.
 * @throws {Error} When a supplied value is not a valid context or namespace name.
 */
export function buildKubernetesCliTargetArgs(target: KubernetesCliTarget = {}): string[] {
  const flagValues: ReadonlyArray<readonly [string, string | undefined]> = [
    ["--context", target.context],
    ["--namespace", target.namespace],
  ];

  const args: string[] = [];

  for (const [flag, value] of flagValues) {
    const trimmed = value?.trim() ?? "";
    if (trimmed.length === 0) {
      continue;
    }

    if (!TARGET_VALUE_PATTERN.test(trimmed)) {
      throw new Error(`Invalid ${flag} value: "${trimmed}".`);
    }

    args.push(`${flag}=${trimmed}`);
  }

  return args;
}

/**
 * Guidance shown when the configured cluster cannot be reached.
 */
export const CLUSTER_UNAVAILABLE_HINT =
  "Kubernetes cluster unavailable. Start the peer K3s cluster with the k3s Compose profile, or point KUBECONFIG at a reachable cluster.";

const CLUSTER_UNAVAILABLE_PATTERNS = [
  /no such host/i,
  /dial tcp/i,
  /connection refused/i,
  /i\/o timeout/i,
  /unable to connect to the server/i,
  /no configuration has been provided/i,
  /the connection to the server .* was refused/i,
];

/**
 * Reports whether CLI output indicates the cluster could not be reached.
 *
 * @param {string} output - The combined CLI output.
 * @returns {boolean} True when the failure looks like a connectivity problem.
 */
export function isClusterUnavailableOutput(output: string): boolean {
  return CLUSTER_UNAVAILABLE_PATTERNS.some((pattern) => pattern.test(output));
}

/**
 * Prefixes connectivity failures with actionable guidance.
 *
 * @param {string} detail - The original CLI output.
 * @returns {string} The guidance followed by the original output.
 */
export function buildClusterUnavailableMessage(detail: string): string {
  const trimmed = detail.trim();
  return trimmed.length > 0 ? `${CLUSTER_UNAVAILABLE_HINT}\n\n${trimmed}` : CLUSTER_UNAVAILABLE_HINT;
}

/**
 * Builds the message shown when the configured kubeconfig file does not exist.
 *
 * @param {string} kubeconfigPath - The configured KUBECONFIG value.
 * @returns {string} The guidance including the missing path.
 */
export function buildMissingKubeconfigMessage(kubeconfigPath: string): string {
  return `${CLUSTER_UNAVAILABLE_HINT}\n\nKubeconfig not found at ${kubeconfigPath}.`;
}
