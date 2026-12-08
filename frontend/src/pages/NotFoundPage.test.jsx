import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Provider } from "react-redux";
import Store from "../redux/store";
import Logo from "../components/Layout/Logo";
import Footer from "../components/Layout/Footer";

describe("shared layout", () => {
  it("Logo renders the brand name without any network image", () => {
    const { container } = render(<Logo />);
    expect(container.textContent).toContain("ShopHub");
    expect(container.querySelector("img")).toBeNull();
  });
  it("Footer has working internal links and no tutorial leftovers", () => {
    render(<MemoryRouter><Provider store={Store}><Footer /></Provider></MemoryRouter>);
    expect(screen.getByText("Open your store").closest("a").getAttribute("href")).toBe("/shop-create");
    expect(document.body.textContent).not.toMatch(/becodemy|lorem ipsum/i);
    expect(document.body.textContent).toContain(String(new Date().getFullYear()));
  });
});
