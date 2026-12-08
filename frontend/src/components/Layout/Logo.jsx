import React from "react";
import { brand } from "../../brand";

// Inline SVG mark + wordmark: no external image to break.
const Logo = ({ light = false, className = "" }) => (
  <span className={`inline-flex items-center gap-2 select-none ${className}`} aria-label={brand.name}>
    <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true">
      <rect width="34" height="34" rx="9" fill="#3321c8" />
      <path d="M9 12h16l-1.6 10.2a2 2 0 0 1-2 1.8H12.6a2 2 0 0 1-2-1.8L9 12Z" fill="#fff" />
      <path d="M13 12v-1.5a4 4 0 0 1 8 0V12" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" />
    </svg>
    <span className={`text-[22px] font-[700] tracking-tight font-Poppins ${light ? "text-white" : "text-[#1b1464]"}`}>
      {brand.name}
    </span>
  </span>
);

export default Logo;
