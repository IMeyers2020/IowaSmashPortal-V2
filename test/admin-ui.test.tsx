import { fireEvent, render, screen } from "@testing-library/react";
import { AdminArea } from "../src/app/admin.htmlAdminArea";
import { AuthNav } from "../src/app/AuthNav";
import { ID_TOKEN_KEY } from "../src/lib/auth";

function fakeToken(claims: Record<string, unknown>) {
  const b64 = (o: unknown) => btoa(JSON.stringify(o)).replace(/=+$/, "");
  return `${b64({ alg: "RS256" })}.${b64({ exp: Math.floor(Date.now() / 1000) + 3600, ...claims })}.sig`;
}

beforeEach(() => {
  sessionStorage.clear();
  vi.stubEnv("NEXT_PUBLIC_COGNITO_DOMAIN", "https://example.auth.us-east-2.amazoncognito.com");
  vi.stubEnv("NEXT_PUBLIC_COGNITO_CLIENT_ID", "client123");
});
afterEach(() => vi.unstubAllEnvs());

describe("sign-in", () => {
  it("offers only Sign in with Google, no password or Discord", () => {
    render(<AuthNav />);
    const link = screen.getByRole("link", { name: /sign in with google/i });
    const href = link.getAttribute("href")!;
    expect(href).toContain("https://example.auth.us-east-2.amazoncognito.com/oauth2/authorize");
    expect(href).toContain("identity_provider=Google");
    expect(href).toContain("client_id=client123");
    expect(document.querySelector("input[type=password]")).toBeNull();
    expect(screen.queryByText(/discord/i)).toBeNull();
  });

  it("shows an Admin link only to admins", () => {
    sessionStorage.setItem(ID_TOKEN_KEY, fakeToken({ "cognito:groups": ["admin"] }));
    render(<AuthNav />);
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin.html");
  });

  it("hides the Admin link from signed-in non-admins", () => {
    sessionStorage.setItem(ID_TOKEN_KEY, fakeToken({}));
    render(<AuthNav />);
    expect(screen.queryByRole("link", { name: "Admin" })).toBeNull();
  });
});

describe("Admin area", () => {
  it("shows nothing to anonymous visitors and non-admins", () => {
    const { container, unmount } = render(<AdminArea />);
    expect(screen.queryByRole("tab")).toBeNull();
    expect(container).toHaveTextContent(/admin only/i);
    unmount();
    sessionStorage.setItem(ID_TOKEN_KEY, fakeToken({ "cognito:groups": ["fantasy"] }));
    render(<AdminArea />);
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("treats an expired admin token as signed out", () => {
    sessionStorage.setItem(ID_TOKEN_KEY, fakeToken({ "cognito:groups": ["admin"], exp: 1 }));
    render(<AdminArea />);
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("renders the three tab shells for the Admin", () => {
    sessionStorage.setItem(ID_TOKEN_KEY, fakeToken({ "cognito:groups": ["admin"] }));
    render(<AdminArea />);
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Players", "Needs a main", "Fantasy tournaments"]);
    expect(screen.getByRole("tabpanel")).toHaveTextContent(/players/i);
    fireEvent.click(screen.getByRole("tab", { name: "Needs a main" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent(/needs a main/i);
    fireEvent.click(screen.getByRole("tab", { name: "Fantasy tournaments" }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent(/fantasy tournaments/i);
  });
});
