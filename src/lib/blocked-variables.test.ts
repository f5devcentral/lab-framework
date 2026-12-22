import { isVariableBlocked } from "./blocked-variables";

describe("isVariableBlocked", () => {
  const original = process.env.BLOCKED_VARIABLES;

  afterEach(() => {
    if (original === undefined) {
      delete process.env.BLOCKED_VARIABLES;
    } else {
      process.env.BLOCKED_VARIABLES = original;
    }
  });

  it("blocks nothing but itself when BLOCKED_VARIABLES is unset", () => {
    delete process.env.BLOCKED_VARIABLES;
    expect(isVariableBlocked("PETNAME")).toBe(false);
    expect(isVariableBlocked("GITHUB_TOKEN")).toBe(false);
    expect(isVariableBlocked("BLOCKED_VARIABLES")).toBe(true);
    expect(isVariableBlocked("blocked_variables")).toBe(true);
  });

  it("matches listed names case-insensitively, separated by commas or spaces", () => {
    process.env.BLOCKED_VARIABLES = "GITHUB_TOKEN, aws_secret_access_key  DB_PASSWORD";
    expect(isVariableBlocked("GITHUB_TOKEN")).toBe(true);
    expect(isVariableBlocked("github_token")).toBe(true);
    expect(isVariableBlocked("AWS_SECRET_ACCESS_KEY")).toBe(true);
    expect(isVariableBlocked(" DB_PASSWORD ")).toBe(true);
    expect(isVariableBlocked("GITHUB_TOKEN_2")).toBe(false);
    expect(isVariableBlocked("PETNAME")).toBe(false);
  });

  it("supports * wildcards and treats other characters literally", () => {
    process.env.BLOCKED_VARIABLES = "*_TOKEN,AWS_*,A.B";
    expect(isVariableBlocked("GITHUB_TOKEN")).toBe(true);
    expect(isVariableBlocked("AWS_REGION")).toBe(true);
    expect(isVariableBlocked("A.B")).toBe(true);
    expect(isVariableBlocked("AXB")).toBe(false);
    expect(isVariableBlocked("TOKEN_COUNT")).toBe(false);
  });
});
