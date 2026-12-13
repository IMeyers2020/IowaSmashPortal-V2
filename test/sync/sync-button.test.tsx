import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SyncNow } from "../../src/app/admin/SyncNow";

describe("SyncNow", () => {
  it("POSTs /sync with the admin token and confirms", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 202, json: async () => ({ started: true }) });
    vi.stubGlobal("fetch", fetchMock);
    render(<SyncNow token="tok" apiUrl="https://api.test" />);
    fireEvent.click(screen.getByRole("button", { name: /sync now/i }));
    await screen.findByText(/sync started/i);
    expect(fetchMock).toHaveBeenCalledWith("https://api.test/sync", expect.objectContaining({ method: "POST", headers: expect.objectContaining({ authorization: "Bearer tok" }) }));
    vi.unstubAllGlobals();
  });

  it("shows an error when the call fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    render(<SyncNow token="tok" apiUrl="https://api.test" />);
    fireEvent.click(screen.getByRole("button", { name: /sync now/i }));
    await waitFor(() => expect(screen.getByText(/sync failed/i)).toBeInTheDocument());
    vi.unstubAllGlobals();
  });
});
