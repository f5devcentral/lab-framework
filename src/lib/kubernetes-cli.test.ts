import {
  CLUSTER_UNAVAILABLE_HINT,
  KUBERNETES_CLI_ALLOWED_COMMANDS,
  buildClusterUnavailableMessage,
  buildKubernetesCliTargetArgs,
  buildMissingKubeconfigMessage,
  isClusterUnavailableOutput,
  parseKubernetesCliCommand,
  parseKubernetesCliCommandChain,
  buildKubernetesCliCommandChain,
  quoteShellArgument,
} from "./kubernetes-cli";

describe("parseKubernetesCliCommand", () => {
  it("allows oc and kubectl as cluster CLIs", () => {
    expect(KUBERNETES_CLI_ALLOWED_COMMANDS).toEqual(["oc", "kubectl"]);
  });

  it("parses a kubectl command with arguments", () => {
    expect(parseKubernetesCliCommand("kubectl get pods -n default")).toEqual({
      command: "kubectl",
      args: ["get", "pods", "-n", "default"],
    });
  });

  it("parses an oc command with quoted arguments", () => {
    expect(
      parseKubernetesCliCommand(`oc get pods -o jsonpath='{.items[0].metadata.name}'`)
    ).toEqual({
      command: "oc",
      args: ["get", "pods", "-o", "jsonpath={.items[0].metadata.name}"],
    });
  });

  it("preserves quoted values that contain spaces", () => {
    expect(parseKubernetesCliCommand('kubectl label pod app "my app"')).toEqual({
      command: "kubectl",
      args: ["label", "pod", "app", "my app"],
    });
  });

  it("ignores surrounding whitespace", () => {
    expect(parseKubernetesCliCommand("   kubectl   version   ")).toEqual({
      command: "kubectl",
      args: ["version"],
    });
  });

  it("rejects an empty command", () => {
    expect(() => parseKubernetesCliCommand("   ")).toThrow("Enter a command to run.");
  });

  it.each(["ls -la", "docker ps", "sh", "kubectl.exe get pods"])(
    "rejects disallowed command %s",
    (input) => {
      expect(() => parseKubernetesCliCommand(input)).toThrow(
        "Only oc, kubectl, grep, and jq commands are allowed."
      );
    }
  );

  it.each([
    ["kubectl get pods && oc whoami", [{ command: "kubectl", args: ["get", "pods"] }, { command: "oc", args: ["whoami"] }]],
    ["kubectl get pods | kubectl get services", [{ command: "kubectl", args: ["get", "pods"] }, { command: "kubectl", args: ["get", "services"] }]],
  ])("allows safe shell chaining in %s", (input, expected) => {
    expect(parseKubernetesCliCommandChain(input)).toEqual(expected);
  });

  it.each([
    ["kubectl get pods; rm -rf /", /Shell operators are not supported/],
    ["kubectl get pods | sh", /Only oc, kubectl, grep, and jq commands are allowed\./],
    ["kubectl get pods && whoami", /Only oc, kubectl, grep, and jq commands are allowed\./],
    ["kubectl get pods > /tmp/out", /Shell operators are not supported/],
    ["kubectl get pods `whoami`", /Shell operators are not supported/],
    ["kubectl get pods $(whoami)", /Shell operators are not supported/],
  ])("rejects unsupported shell composition in %s", (input, expected) => {
    expect(() => parseKubernetesCliCommandChain(input)).toThrow(expected);
  });

  it("rejects an unterminated quote", () => {
    expect(() => parseKubernetesCliCommand(`kubectl get pod "name`)).toThrow(
      "Unterminated quote in command."
    );
  });
});

describe("buildKubernetesCliTargetArgs", () => {
  it("returns no flags when no target is supplied", () => {
    expect(buildKubernetesCliTargetArgs()).toEqual([]);
    expect(buildKubernetesCliTargetArgs({})).toEqual([]);
  });

  it("builds context and namespace flags", () => {
    expect(
      buildKubernetesCliTargetArgs({ context: "lab-cluster", namespace: "demo" })
    ).toEqual(["--context=lab-cluster", "--namespace=demo"]);
  });

  it("builds only the supplied flag", () => {
    expect(buildKubernetesCliTargetArgs({ namespace: "demo" })).toEqual(["--namespace=demo"]);
  });

  it("ignores blank values", () => {
    expect(buildKubernetesCliTargetArgs({ context: "   ", namespace: "" })).toEqual([]);
  });

  it("allows OpenShift style context names", () => {
    expect(
      buildKubernetesCliTargetArgs({ context: "default/api-openshift-example:6443/admin" })
    ).toEqual(["--context=default/api-openshift-example:6443/admin"]);
  });

  it.each(["--all-namespaces", "-n", "demo namespace", "demo;rm", "$demo"])(
    "rejects unsafe target value %s",
    (value) => {
      expect(() => buildKubernetesCliTargetArgs({ namespace: value })).toThrow(
        /Invalid --namespace value/
      );
    }
  );
});

describe("cluster availability messages", () => {
  it.each([
    'dial tcp: lookup k3s-single-node on 127.0.0.11:53: no such host',
    "The connection to the server localhost:8080 was refused",
    "Unable to connect to the server: i/o timeout",
    "error: no configuration has been provided, try setting KUBERNETES_MASTER",
  ])("detects unreachable cluster output: %s", (output) => {
    expect(isClusterUnavailableOutput(output)).toBe(true);
  });

  it.each([
    'Error from server (NotFound): pods "missing" not found',
    "error: the server doesn't have a resource type \"widgets\"",
  ])("does not treat normal errors as unreachable: %s", (output) => {
    expect(isClusterUnavailableOutput(output)).toBe(false);
  });

  it("prefixes the hint to the original output", () => {
    const message = buildClusterUnavailableMessage("dial tcp: no such host");

    expect(message).toContain(CLUSTER_UNAVAILABLE_HINT);
    expect(message).toContain("dial tcp: no such host");
  });

  it("returns only the hint when there is no detail", () => {
    expect(buildClusterUnavailableMessage("   ")).toBe(CLUSTER_UNAVAILABLE_HINT);
  });

  it("names the missing kubeconfig path", () => {
    const message = buildMissingKubeconfigMessage("/app/.kube/k3s.yaml");

    expect(message).toContain(CLUSTER_UNAVAILABLE_HINT);
    expect(message).toContain("Kubeconfig not found at /app/.kube/k3s.yaml.");
  });
});

describe("grep and jq filters", () => {
  it.each([
    ["kubectl get pods | grep nginx", [{ command: "kubectl", args: ["get", "pods"] }, { command: "grep", args: ["nginx"] }]],
    [
      "kubectl get pods -o json | jq '.items[] | .metadata.name' | grep web",
      [
        { command: "kubectl", args: ["get", "pods", "-o", "json"] },
        { command: "jq", args: [".items[] | .metadata.name"] },
        { command: "grep", args: ["web"] },
      ],
    ],
  ])("allows filters after a pipe in %s", (input, expected) => {
    expect(parseKubernetesCliCommandChain(input)).toEqual(expected);
  });

  it.each([
    "grep root /etc/passwd",
    "jq env",
    "kubectl get pods && grep nginx",
  ])("rejects a filter that does not follow a pipe: %s", (input) => {
    expect(() => parseKubernetesCliCommandChain(input)).toThrow(
      'grep and jq can only be used after "|" to filter oc and kubectl output.'
    );
  });

  it("does not add target flags to filters", () => {
    expect(
      buildKubernetesCliCommandChain("kubectl get pods | grep nginx", { context: "lab", namespace: "demo" })
    ).toBe("kubectl --context=lab --namespace=demo get pods | grep nginx");
  });

  it("re-quotes arguments so quoted text is not reinterpreted by the shell", () => {
    expect(
      buildKubernetesCliCommandChain(`kubectl get pods -o json | jq -r '.items[] | .metadata.name' | grep "web 1"`)
    ).toBe(`kubectl get pods -o json | jq -r '.items[] | .metadata.name' | grep 'web 1'`);
  });

  it("neutralises shell syntax hidden inside quoted arguments", () => {
    expect(
      buildKubernetesCliCommandChain(`kubectl version && kubectl get pods "x|curl evil.example" '$(id)'`)
    ).toBe(`kubectl version && kubectl get pods 'x|curl evil.example' '$(id)'`);
  });
});

describe("quoteShellArgument", () => {
  it.each([
    ["nginx", "nginx"],
    ["--context=lab", "--context=lab"],
    ["a b", "'a b'"],
    ["", "''"],
    ["it's", `'it'\\''s'`],
    [".items[]", "'.items[]'"],
  ])("quotes %p as %p", (input, expected) => {
    expect(quoteShellArgument(input)).toBe(expected);
  });
});
