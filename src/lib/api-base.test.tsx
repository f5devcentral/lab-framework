import { render, fireEvent, waitFor, act } from "@testing-library/react";
import { APIBase } from "./api-base";
import { checkAPI } from "@/lib/check-api";
import { getVariable } from "./variables";
import { getDockerInstanceSnapshot } from "@/app/lib/docker-lib";

jest.mock("@/lib/check-api", () => ({
  checkAPI: jest.fn(),
}));

jest.mock("./variables", () => ({
  getVariable: jest.fn(),
}));

jest.mock("@/app/lib/docker-lib", () => ({
  getDockerInstanceSnapshot: jest.fn(),
}));

describe("APIBase Component", () => {
  beforeEach(() => {
    (getVariable as jest.Mock).mockResolvedValue(null);
    (getDockerInstanceSnapshot as jest.Mock).mockResolvedValue(null);
  });

  it("should render the button and initial state correctly", () => {
    const { getByText, container } = render(<APIBase />);
    expect(getByText("Check")).toBeInTheDocument();
    expect(container.querySelector("div")).toBeInTheDocument();
  });

  it("should call checkAPI and update state on successful check", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: true, url: "https://api.example.com/" });
    const { getByText } = render(<APIBase />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(getByText("Check passed: https://api.example.com/ returned HTTP 200")).toBeInTheDocument();
    });
  });

  it("should call checkAPI and update state on failed check", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({
      ok: false,
      error: "Failed API request to https://api.example.com/: HTTP error 500: Internal Server Error",
    });
    const { getByText } = render(<APIBase />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(
        getByText("Error: Failed API request to https://api.example.com/: HTTP error 500: Internal Server Error")
      ).toBeInTheDocument();
    });
  });

  it("shows a short message when a server action throws a hidden production error", async () => {
    const hiddenError = Object.assign(new Error("An error occurred in the Server Components render."), { digest: "123" });
    (checkAPI as jest.Mock).mockRejectedValueOnce(hiddenError);
    const { getByText } = render(<APIBase />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(getByText("Error: The API check failed")).toBeInTheDocument();
    });
  });

  it("should apply correct classes based on state", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: true, url: "https://api.example.com/" });
    const { getByText, container } = render(<APIBase />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(container.querySelector(".bg-green-50")).toBeInTheDocument();
    });

    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: false, error: "API check failed" });

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(container.querySelector(".bg-red-50")).toBeInTheDocument();
    });
  });

  it("should forward tlsComponent to checkAPI", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: true, url: "https://api.example.com/" });
    const { getByText } = render(<APIBase url="http://localhost" tlsComponent={true} />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(checkAPI).toHaveBeenCalledWith(
        expect.objectContaining({
          tlsComponent: true,
          url: "http://localhost",
        })
      );
    });
  });

  it("should fall back to resolved componentId when local instance is missing", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: true, url: "https://api.example.com/" });
    (getDockerInstanceSnapshot as jest.Mock).mockResolvedValueOnce({
      type: 0,
      name: "nginx-plus-1",
      componentId: "happy-sloth-nginxplus1",
      image: "nginx:latest",
      status: "running",
      ports: [{ containerPort: 80, hostPort: 62226, protocol: "tcp" }],
    });

    const { getByText } = render(<APIBase componentName="nginx-plus-1" path="/nginx_status" />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(checkAPI).toHaveBeenCalledWith(
        expect.objectContaining({
          component: expect.objectContaining({
            name: "nginx-plus-1",
            componentId: "happy-sloth-nginxplus1",
          }),
          path: "/nginx_status",
          url: null,
        })
      );
    });
  });
  it("converts a string targetStatusCode from MDX into a number", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: true, url: "https://api.example.com/" });
    const { getByText } = render(<APIBase url="https://example.com" targetStatusCode="404" />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(checkAPI).toHaveBeenCalledWith(expect.objectContaining({ targetStatusCode: 404 }));
    });
  });

  it("shows the expected status code and checked URL when a non-200 check passes", async () => {
    (checkAPI as jest.Mock).mockResolvedValueOnce({ ok: true, url: "https://example.com/missing" });
    const { getByText } = render(<APIBase url="https://example.com" path="/missing" targetStatusCode="404" />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(getByText("Check passed: https://example.com/missing returned HTTP 404")).toBeInTheDocument();
    });
  });

  it("fails the check without calling the API when targetStatusCode is not a number", async () => {
    (checkAPI as jest.Mock).mockClear();
    const { getByText } = render(<APIBase url="https://example.com" targetStatusCode="abc" />);

    await act(async () => {
      fireEvent.click(getByText("Check"));
    });

    await waitFor(() => {
      expect(getByText("Error: Invalid targetStatusCode: abc")).toBeInTheDocument();
    });
    expect(checkAPI).not.toHaveBeenCalled();
  });
});
