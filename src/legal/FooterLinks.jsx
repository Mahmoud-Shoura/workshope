// روابط الصفحات القانونية. variant="inline" مناسب لجوه الشاشات (دخول/دفع)، والافتراضي للفوتر.
import React from "react";
import { LEGAL_LINKS, legalHref } from "./legalContent.js";
import "./legal.css";

export default function FooterLinks({ variant = "footer" }) {
  return (
    <nav className={`legal-links legal-links-${variant}`} aria-label="الصفحات القانونية">
      {LEGAL_LINKS.map((l) => (
        <a key={l.slug} href={legalHref(l.slug)}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
