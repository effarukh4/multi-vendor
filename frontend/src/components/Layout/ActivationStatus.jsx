import React, { useEffect, useRef, useState } from "react";
import axios from "axios";
import { useDispatch } from "react-redux";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AiOutlineCheckCircle, AiOutlineCloseCircle } from "react-icons/ai";
import { server } from "../../server";
import Loader from "./Loader";

/**
 * Confirms an e-mailed registration link, signs the person in (the API sets the session cookie),
 * refreshes the app state and sends them on their way.
 */
const ActivationStatus = ({ endpoint, loadAction, redirectTo, noun, retryLink }) => {
  const { activation_token } = useParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [status, setStatus] = useState("loading"); // loading | success | error
  const sent = useRef(false); // the token is single-use: never send it twice

  useEffect(() => {
    if (!activation_token || sent.current) return;
    sent.current = true;
    axios
      .post(`${server}/${endpoint}/activation`, { activation_token })
      .then(() => {
        dispatch(loadAction());
        setStatus("success");
        setTimeout(() => navigate(redirectTo, { replace: true }), 2500);
      })
      .catch(() => setStatus("error"));
  }, [activation_token]);

  if (status === "loading") return <Loader />;

  const ok = status === "success";
  return (
    <div className="min-h-screen bg-gray-50 flex items-center justify-center px-4">
      <div className="bg-white shadow rounded-lg p-8 max-w-md w-full text-center" role="status">
        {ok ? (
          <AiOutlineCheckCircle size={56} className="mx-auto text-green-600" />
        ) : (
          <AiOutlineCloseCircle size={56} className="mx-auto text-red-500" />
        )}
        <h1 className="mt-4 text-[22px] font-[600] text-gray-900">
          {ok ? `Your ${noun} is ready!` : "This link is invalid or has expired"}
        </h1>
        <p className="mt-2 text-gray-600">
          {ok ? "You are signed in. Taking you there now…" : "Activation links work once and expire after 15 minutes."}
        </p>
        <Link
          to={ok ? redirectTo : retryLink}
          className="mt-6 inline-block px-6 py-3 rounded bg-black text-white"
        >
          {ok ? "Continue" : "Register again"}
        </Link>
      </div>
    </div>
  );
};

export default ActivationStatus;
