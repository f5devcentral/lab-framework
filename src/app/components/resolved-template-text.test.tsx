import { act, render, screen, waitFor } from "@testing-library/react";
import { ResolvedTemplateText } from "./resolved-template-text";

jest.mock("@/lib/variables", () => ({ LOCAL_VARIABLES_STORAGE_KEY: "test-variables" }));

function setLocalVariables(variables: Record<string, string>) {
  localStorage.setItem("test-variables", JSON.stringify(variables));
}

describe("ResolvedTemplateText", () => {
  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn().mockResolvedValue({ ok: true, text: async () => JSON.stringify({ value: null }) });
  });

  it("shows text without placeholders straight away", () => {
    render(<ResolvedTemplateText template="https://api.example.com" />);
    expect(screen.getByText("https://api.example.com")).toBeInTheDocument();
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("shows the URL with variables filled in", async () => {
    setLocalVariables({ PETNAME: "happy-cat" });
    render(<ResolvedTemplateText template={'https://${process.env["PETNAME"]}-nginxplus4:8443'} />);

    expect(screen.getByText("resolving...")).toBeInTheDocument();
    expect(await screen.findByText("https://happy-cat-nginxplus4:8443")).toBeInTheDocument();
  });

  it("shows the original text and names the missing variable", async () => {
    render(<ResolvedTemplateText template="https://${MISSING}-x" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Missing value for variable: MISSING");
    expect(screen.getByText("https://${MISSING}-x", { exact: false })).toBeInTheDocument();
  });

  it("updates when a variable changes in browser storage", async () => {
    setLocalVariables({ PETNAME: "happy-cat" });
    render(<ResolvedTemplateText template="https://${PETNAME}" />);
    expect(await screen.findByText("https://happy-cat")).toBeInTheDocument();

    setLocalVariables({ PETNAME: "sad-dog" });
    act(() => {
      window.dispatchEvent(new CustomEvent("local-storage-change", { detail: { key: "PETNAME" } }));
    });

    await waitFor(() => expect(screen.getByText("https://sad-dog")).toBeInTheDocument());
  });
});
