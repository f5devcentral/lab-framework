import { getEnvVariableServer, getVariableServer, setEnvVariableServer } from "./variables-action";
import { fetchLabInfoServer, fetchUDFInfoServer } from "./udf-action";

jest.mock("./udf-action", () => ({
  fetchLabInfoServer: jest.fn(),
  fetchUDFInfoServer: jest.fn(),
}));

jest.mock("./deployment-identifier-action", () => ({
  fetchDeploymentIdentifierServer: jest.fn().mockResolvedValue(null),
}));

describe("variables-action with BLOCKED_VARIABLES", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    process.env.BLOCKED_VARIABLES = "SECRET_TOKEN,*_PASSWORD";
    process.env.SECRET_TOKEN = "s3cret";
    process.env.DB_PASSWORD = "hunter2";
    process.env.LAB_HOST = "nginx.example";
    (fetchLabInfoServer as jest.Mock).mockResolvedValue("from-lab-info");
    (fetchUDFInfoServer as jest.Mock).mockResolvedValue(null);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("returns allowed environment variables", async () => {
    await expect(getEnvVariableServer("LAB_HOST")).resolves.toBe("nginx.example");
    await expect(getVariableServer("LAB_HOST")).resolves.toBe("nginx.example");
  });

  it("returns null for blocked names, including lower-case lookups", async () => {
    await expect(getEnvVariableServer("SECRET_TOKEN")).resolves.toBeNull();
    await expect(getEnvVariableServer("DB_PASSWORD")).resolves.toBeNull();
    await expect(getVariableServer("secret_token")).resolves.toBeNull();
  });

  it("does not fall back to lab info or UDF metadata for blocked names", async () => {
    await expect(getVariableServer("DB_PASSWORD")).resolves.toBeNull();
    expect(fetchLabInfoServer).not.toHaveBeenCalled();
    expect(fetchUDFInfoServer).not.toHaveBeenCalled();
  });

  it("never exposes the block list itself", async () => {
    await expect(getEnvVariableServer("BLOCKED_VARIABLES")).resolves.toBeNull();
    await expect(getVariableServer("BLOCKED_VARIABLES")).resolves.toBeNull();
  });

  it("refuses to change blocked names or the block list", async () => {
    await expect(setEnvVariableServer("SECRET_TOKEN", "x")).rejects.toThrow("Variable cannot be changed: SECRET_TOKEN");
    await expect(setEnvVariableServer("BLOCKED_VARIABLES", "")).rejects.toThrow("Variable cannot be changed");
    expect(process.env.SECRET_TOKEN).toBe("s3cret");
    expect(process.env.BLOCKED_VARIABLES).toBe("SECRET_TOKEN,*_PASSWORD");

    await setEnvVariableServer("LAB_HOST", "changed");
    expect(process.env.LAB_HOST).toBe("changed");
  });
});
