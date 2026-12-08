import React from "react";
import { createRoot } from "react-dom/client";
import { Provider } from "react-redux";
import axios from "axios";
import App from "./App";
import Store from "./redux/store";
import "./App.css";

// send the httpOnly auth cookies with every API call
axios.defaults.withCredentials = true;

createRoot(document.getElementById("root")).render(
  <Provider store={Store}>
    <App />
  </Provider>
);
