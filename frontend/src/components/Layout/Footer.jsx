import React from "react";
import { Link } from "react-router-dom";
import { AiFillFacebook, AiFillInstagram, AiFillYoutube, AiOutlineTwitter } from "react-icons/ai";
import Logo from "./Logo";
import { brand } from "../../brand";

const columns = [
  { title: "Shop", links: [["All products", "/products"], ["Best selling", "/best-selling"], ["Events & offers", "/events"]] },
  { title: "Sell", links: [["Open your store", "/shop-create"], ["Seller login", "/shop-login"]] },
  { title: "Support", links: [["FAQ", "/faq"], ["My orders", "/profile"], ["Messages", "/inbox"]] },
];

const Footer = () => (
  <footer className="bg-[#0f0b2e] text-white">
    <div className="w-11/12 mx-auto py-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <Logo light />
        <p className="mt-4 max-w-[280px] text-sm text-white/70">{brand.tagline}</p>
        <div className="mt-5 flex gap-4 text-white/80">
          <AiFillFacebook size={25} aria-label="Facebook" />
          <AiOutlineTwitter size={25} aria-label="Twitter" />
          <AiFillInstagram size={25} aria-label="Instagram" />
          <AiFillYoutube size={25} aria-label="YouTube" />
        </div>
      </div>
      {columns.map((c) => (
        <nav key={c.title} aria-label={c.title}>
          <h4 className="mb-3 font-[600]">{c.title}</h4>
          <ul className="space-y-2">
            {c.links.map(([label, to]) => (
              <li key={to}>
                <Link to={to} className="text-sm text-white/70 hover:text-white transition">{label}</Link>
              </li>
            ))}
          </ul>
        </nav>
      ))}
    </div>
    <div className="border-t border-white/10">
      <div className="w-11/12 mx-auto py-5 flex flex-col sm:flex-row gap-2 justify-between text-sm text-white/60">
        <span>© {new Date().getFullYear()} {brand.name}. All rights reserved.</span>
        <span>Secure payments by Stripe and PayPal</span>
      </div>
    </div>
  </footer>
);

export default Footer;
