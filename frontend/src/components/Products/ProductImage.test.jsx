import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import ProductImage from "./ProductImage";

describe("ProductImage", () => {
  it("shows a fallback when no image URL is available", () => {
    render(<ProductImage alt="Cotton shirt" />);

    expect(screen.getByRole("img", { name: "Cotton shirt image unavailable" })).toBeTruthy();
  });

  it("shows a fallback when the image request fails", () => {
    render(<ProductImage src="/missing-product.jpg" alt="Cotton shirt" />);
    fireEvent.error(screen.getByRole("img", { name: "Cotton shirt" }));

    expect(screen.getByText("Image unavailable")).toBeTruthy();
  });
});
