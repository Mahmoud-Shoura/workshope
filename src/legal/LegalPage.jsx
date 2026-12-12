// صفحة قانونية واحدة بتفتح من الهاش: #terms / #privacy / #refund
// مفيش اعتماد على راوتر التطبيق، فبتشتغل قبل تسجيل الدخول وجوه الحساب.
import React, { useEffect, useRef, useState } from "react";
import {
  LEGAL_PAGES,
  LEGAL_SLUGS,
  LEGAL_LINKS,
  LEGAL_UPDATED,
  SUPPORT_DISPLAY,
  legalHref,
} from "./legalContent.js";
import "./legal.css";

function slugFromHash() {
  const raw = (window.location.hash || "").replace(/^#\/?/, "").split("?")[0];
  return LEGAL_SLUGS.includes(raw) ? raw : null;
}

export default function LegalPage({ slug: forcedSlug, onClose }) {
  const [slug, setSlug] = useState(forcedSlug || slugFromHash());
  // آخر هاش مش قانوني، عشان زرار الإغلاق يرجّع المستخدم لنفس مكانه
  const lastAppHash = useRef(slugFromHash() ? "" : window.location.hash);
  const sheetRef = useRef(null);

  useEffect(() => {
    if (forcedSlug) {
      setSlug(forcedSlug);
      return undefined;
    }
    const onChange = () => {
      const next = slugFromHash();
      if (next) {
        setSlug(next);
      } else {
        lastAppHash.current = window.location.hash;
        setSlug(null);
      }
    };
    setSlug(slugFromHash());
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, [forcedSlug]);

  // كل صفحة تبدأ من أولها، ومفتاح Esc يقفل
  useEffect(() => {
    if (!slug) return undefined;
    if (sheetRef.current) sheetRef.current.scrollTop = 0;
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  if (!slug || !LEGAL_PAGES[slug]) return null;
  const page = LEGAL_PAGES[slug];

  function close() {
    if (onClose) {
      onClose();
      return;
    }
    const back = lastAppHash.current;
    if (back) {
      window.location.hash = back;
    } else {
      // المستخدم فتح الصفحة على طول: امسح الهاش من غير ما نغيّر صفحة التطبيق
      try {
        window.history.replaceState(null, "", window.location.pathname + window.location.search);
      } catch {
        window.location.hash = "";
      }
      setSlug(null);
    }
  }

  return (
    <div className="legal-overlay" role="dialog" aria-modal="true" aria-label={page.title}>
      <div className="legal-sheet" dir="rtl" ref={sheetRef}>
        <div className="legal-top">
          <button type="button" className="legal-close" onClick={close} aria-label="إغلاق">
            إغلاق ✕
          </button>
          <span className="legal-updated">{LEGAL_UPDATED}</span>
        </div>

        <h1 className="legal-title">{page.title}</h1>
        <p className="legal-intro">{page.intro}</p>

        {page.blocks.map((block, i) => (
          <section key={i} className="legal-block">
            {block.h ? <h2 className="legal-h">{block.h}</h2> : null}
            {block.p ? <p className="legal-p">{block.p}</p> : null}
            {block.ul ? (
              <ul className="legal-ul">
                {block.ul.map((item, j) => (
                  <li key={j}>{item}</li>
                ))}
              </ul>
            ) : null}
          </section>
        ))}

        <div className="legal-footer">
          <span>للتواصل: واتساب {SUPPORT_DISPLAY}</span>
          <nav className="legal-links">
            {LEGAL_LINKS.filter((l) => l.slug !== slug).map((l) => (
              <a key={l.slug} href={legalHref(l.slug)}>
                {l.label}
              </a>
            ))}
          </nav>
        </div>
      </div>
    </div>
  );
}
