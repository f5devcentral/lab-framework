import {
  extractTemplateVariableNames,
  formatMissingVariablesMessage,
  getRequiredEnvVariableNames,
  hasVariableValue,
  isEnvEntryRequired,
} from "./required-variables";

describe("required-variables", () => {
  describe("extractTemplateVariableNames", () => {
    it("returns unique placeholder names in order", () => {
      expect(extractTemplateVariableNames("${A}-${ B }-${A}")).toEqual(["A", "B"]);
    });

    it("returns an empty list for values without placeholders", () => {
      expect(extractTemplateVariableNames("plain")).toEqual([]);
      expect(extractTemplateVariableNames(undefined)).toEqual([]);
      expect(extractTemplateVariableNames("${}")).toEqual([]);
    });
  });

  describe("isEnvEntryRequired", () => {
    it("defaults secret variables to required", () => {
      expect(isEnvEntryRequired({ name: "TOKEN", isVariable: true, isSecret: true })).toBe(true);
      expect(isEnvEntryRequired({ name: "VAR", isVariable: true })).toBe(false);
    });

    it("honours an explicit required flag", () => {
      expect(isEnvEntryRequired({ name: "TOKEN", isVariable: true, isSecret: true, required: false })).toBe(false);
      expect(isEnvEntryRequired({ name: "VAR", isVariable: true, required: true })).toBe(true);
    });
  });

  describe("getRequiredEnvVariableNames", () => {
    it("collects required variable names and template placeholders", () => {
      expect(
        getRequiredEnvVariableNames([
          { name: "TOKEN", isVariable: true, isSecret: true },
          { name: "LABELS", value: "group=${PETNAME},lab=${LabID}", required: true },
          { name: "HOST", value: "${HOST_NAME}" },
          { name: "OPTIONAL", isVariable: true },
          { name: "WITH_DEFAULT", isVariable: true, required: true, value: "fallback" },
          { name: "DUP", value: "${PETNAME}", required: true },
        ])
      ).toEqual(["TOKEN", "PETNAME", "LabID"]);
    });

    it("returns an empty list when env is undefined", () => {
      expect(getRequiredEnvVariableNames()).toEqual([]);
    });
  });

  it("hasVariableValue treats null, undefined and blank strings as missing", () => {
    expect(hasVariableValue(null)).toBe(false);
    expect(hasVariableValue(undefined)).toBe(false);
    expect(hasVariableValue("  ")).toBe(false);
    expect(hasVariableValue("x")).toBe(true);
    expect(hasVariableValue(0)).toBe(true);
    expect(hasVariableValue(false)).toBe(true);
  });

  it("formats singular and plural messages", () => {
    expect(formatMissingVariablesMessage(["A"])).toBe(
      "Missing required variable: A. Set it before running this component."
    );
    expect(formatMissingVariablesMessage(["A", "B"])).toBe(
      "Missing required variables: A, B. Set them before running this component."
    );
  });
});
