import { describe, it, expect, beforeEach } from "vitest";
import { userReducer } from "./reducers/user";
import { sellerReducer } from "./reducers/seller";
import { productReducer } from "./reducers/product";
import { eventReducer } from "./reducers/event";
import { orderReducer } from "./reducers/order";

// These reducers use string action types; they were converted to Redux Toolkit 2's builder syntax.
const act = (type, payload) => ({ type, payload });

describe("user reducer", () => {
  it("starts logged out", () => expect(userReducer(undefined, { type: "@@init" }).isAuthenticated).toBe(false));
  it("LoadUserRequest -> loading", () => expect(userReducer(undefined, act("LoadUserRequest")).loading).toBe(true));
  it("LoadUserSuccess -> authenticated with user", () => {
    const s = userReducer(undefined, act("LoadUserSuccess", { name: "Ann" }));
    expect(s).toMatchObject({ isAuthenticated: true, loading: false, user: { name: "Ann" } });
  });
  it("LoadUserFail -> logged out with error", () => {
    const s = userReducer({ isAuthenticated: true }, act("LoadUserFail", "nope"));
    expect(s).toMatchObject({ isAuthenticated: false, loading: false, error: "nope" });
  });
  it("clearErrors clears the error", () => expect(userReducer({ error: "x" }, act("clearErrors")).error).toBeNull());
  it("ignores unknown actions", () => {
    const before = { isAuthenticated: true, user: { name: "A" } };
    expect(userReducer(before, act("SomethingElse"))).toBe(before);
  });
});

describe("seller reducer", () => {
  it("LoadSellerSuccess marks seller", () => {
    const s = sellerReducer(undefined, act("LoadSellerSuccess", { name: "Shop" }));
    expect(s).toMatchObject({ isSeller: true, isLoading: false, seller: { name: "Shop" } });
  });
  it("LoadSellerFail clears seller", () => expect(sellerReducer(undefined, act("LoadSellerFail", "e")).isSeller).toBe(false));
});

describe("product / event / order reducers", () => {
  it("getAllProductsSuccess stores products", () => {
    const s = productReducer(undefined, act("getAllProductsSuccess", [{ _id: "1" }]));
    expect(s.allProducts).toHaveLength(1);
    expect(s.isLoading).toBe(false);
  });
  it("getAllProductsRequest clears a previous fetch error", () => {
    const failed = productReducer(undefined, act("getAllProductsFailed", "Network Error"));
    const retry = productReducer(failed, act("getAllProductsRequest"));
    expect(retry).toMatchObject({ isLoading: true, error: null });
  });
  it("getAllEventsSuccess stores events", () => expect(eventReducer(undefined, act("getAlleventsSuccess", [{ _id: "e" }])).allEvents).toHaveLength(1));
  it("getAllOrdersUserSuccess stores orders", () => expect(orderReducer(undefined, act("getAllOrdersUserSuccess", [{ _id: "o" }])).orders).toHaveLength(1));
});

describe("cart reducer (localStorage backed)", () => {
  beforeEach(() => localStorage.clear());
  it("adds an item and merges duplicates, then removes it", async () => {
    const { cartReducer } = await import("./reducers/cart");
    let s = cartReducer({ cart: [] }, act("addToCart", { _id: "p1", qty: 1 }));
    expect(s.cart).toHaveLength(1);
    s = cartReducer(s, act("addToCart", { _id: "p1", qty: 3 }));
    expect(s.cart).toHaveLength(1);
    expect(s.cart[0].qty).toBe(3);
    s = cartReducer(s, act("removeFromCart", "p1"));
    expect(s.cart).toHaveLength(0);
  });
});
