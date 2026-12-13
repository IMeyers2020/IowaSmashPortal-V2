import { render, screen } from "@testing-library/react";
import NotFound from "../src/app/not-found";

describe("not-found page", () => {
  it("is friendly and links back home", () => {
    render(<NotFound />);
    expect(screen.getByRole("heading")).toHaveTextContent(/couldn.t find/i);
    expect(screen.getByRole("link", { name: /home/i })).toHaveAttribute("href", "/");
  });
});
