import React from "react";
import ActivationStatus from "../components/Layout/ActivationStatus";
import { loadUser } from "../redux/actions/user";

const ActivationPage = () => (
  <ActivationStatus endpoint="user" loadAction={loadUser} redirectTo="/" noun="account" retryLink="/sign-up" />
);

export default ActivationPage;
