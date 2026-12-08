import React from "react";
import ActivationStatus from "../components/Layout/ActivationStatus";
import { loadSeller } from "../redux/actions/user";

const SellerActivationPage = () => (
  <ActivationStatus endpoint="shop" loadAction={loadSeller} redirectTo="/dashboard" noun="shop" retryLink="/shop-create" />
);

export default SellerActivationPage;
