import React from "react";

const Loader = () => (
  <div className="w-full h-screen flex items-center justify-center" role="status" aria-live="polite">
    <div className="h-12 w-12 rounded-full border-4 border-[#3321c8]/20 border-t-[#3321c8] animate-spin" />
    <span className="sr-only">Loading…</span>
  </div>
);

export default Loader;
