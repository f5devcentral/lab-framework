import { normalizeApiCheckTlsProps } from "./mdxUtils";

jest.mock("next-mdx-remote/rsc", () => ({ compileMDX: jest.fn() }));
jest.mock("remark-gfm", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("remark-emoji", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@pondorasti/remark-img-links", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("@/lib/mdxComponents", () => ({}));
jest.mock("./variables", () => ({ getVariable: jest.fn(), getEnvVariable: jest.fn() }));

describe("normalizeApiCheckTlsProps", () => {
  it("turns a template literal url into a string prop and keeps placeholders", () => {
    const source = '<APICheck\n  url={`https://${process.env["PETNAME"]}-nginxplus4:8443`}\n  targetStatusCode={200}\n/>';
    expect(normalizeApiCheckTlsProps(source)).toBe(
      '<APICheck\n  url="https://${process.env[&quot;PETNAME&quot;]}-nginxplus4:8443"\n  targetStatusCode="200"\n/>'
    );
  });

  it("turns quoted string expressions for url and path into string props", () => {
    const source = `<APIResponseCheck url={"https://example.com"} path={'/a?x=1&y=2'} />`;
    expect(normalizeApiCheckTlsProps(source)).toBe(
      `<APIResponseCheck url="https://example.com" path="/a?x=1&amp;y=2" />`
    );
  });

  it("turns number expression props into string props", () => {
    const source = "<APIHeaderCheck targetStatusCode={ 404 } url=\"https://example.com\" />";
    expect(normalizeApiCheckTlsProps(source)).toBe(
      "<APIHeaderCheck targetStatusCode=\"404\" url=\"https://example.com\" />"
    );
  });

  it("leaves plain string props and other tags alone", () => {
    const source = '<APICheck url="https://example.com" />\n<Other url={`x`} />';
    expect(normalizeApiCheckTlsProps(source)).toBe(source);
  });
});
