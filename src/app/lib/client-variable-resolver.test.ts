import { resolveClientTemplate } from "./client-variable-resolver";
import { LOCAL_VARIABLES_STORAGE_KEY } from "@/lib/variables";

jest.mock("@/lib/variables", () => ({ LOCAL_VARIABLES_STORAGE_KEY: "test-variables" }));

describe("resolveClientTemplate", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ value: null }) });
  });

  it("returns strings without placeholders unchanged and does not fetch", async () => {
    await expect(resolveClientTemplate("https://example.com")).resolves.toBe("https://example.com");
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("replaces every supported placeholder form", async () => {
    localStorage.setItem(LOCAL_VARIABLES_STORAGE_KEY, JSON.stringify({ PETNAME: "happy-cat", PORT: "8443" }));
    await expect(
      resolveClientTemplate('https://${process.env["PETNAME"]}-a:${PORT}/${process.env.PETNAME}/${process.env[\'PETNAME\']}')
    ).resolves.toBe("https://happy-cat-a:8443/happy-cat/happy-cat");
  });

  it("asks the server for values that are not stored locally", async () => {
    (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, text: async () => JSON.stringify({ value: "from-server" }) });
    await expect(resolveClientTemplate("https://${process.env[\"PETNAME\"]}-x")).resolves.toBe("https://from-server-x");
  });

  it("throws when a placeholder has no value", async () => {
    await expect(resolveClientTemplate("https://${MISSING}")).rejects.toThrow("Missing value for variable: MISSING");
  });
});
