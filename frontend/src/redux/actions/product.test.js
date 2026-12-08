import axios from "axios";
import { getAllProducts } from "./product";

vi.mock("axios", () => ({ default: { get: vi.fn() } }));

describe("getAllProducts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("dispatches a failure for network errors without an HTTP response", async () => {
    axios.get.mockRejectedValue(new Error("Network Error"));
    const actions = [];

    await getAllProducts()((action) => actions.push(action));

    expect(actions).toEqual([
      { type: "getAllProductsRequest" },
      { type: "getAllProductsFailed", payload: "Network Error" },
    ]);
  });
});