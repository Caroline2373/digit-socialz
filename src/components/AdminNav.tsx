"use client";
import { useEffect, useState } from "react";

const LINKS: [string, string][] = [
  ["Overview", "admin-overview"],
  ["Products", "admin-products"],
  ["Stock", "admin-stock"],
  ["Orders", "admin-orders"],
  ["Wallet", "admin-wallet"],
  ["Data & airtime", "admin-vtu"],
  ["Boost", "admin-smm"],
  ["Sellers", "admin-sellers"],
  ["Support", "admin-support"],
  ["Telegram", "admin-telegram"],
  ["Settings", "admin-settings"],
  ["Audit", "admin-security"],
];

/* Sticky, horizontally scrollable admin section nav. The section
   currently on screen is highlighted (scroll-spy) and scrolled
   into view in the pill row, so you always know where you are. */
export default function AdminNav() {
  const [active, setActive] = useState("admin-overview");
  useEffect(() => {
    const onScroll = () => {
      let current = LINKS[0][1];
      const inPageOrder = LINKS.map(([, id]) => document.getElementById(id))
        .filter(Boolean)
        .sort((a, b) => a!.offsetTop - b!.offsetTop);
      for (const el of inPageOrder) {
        if (el!.getBoundingClientRect().top <= 140) current = el!.id;
      }
      if (window.scrollY < 200) current = "admin-overview";
      setActive(current);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  useEffect(() => {
    document
      .querySelector(`.admin-nav a[data-id="${active}"]`)
      ?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  return (
    <nav aria-label="Admin sections" className="admin-nav">
      {LINKS.map(([label, id]) => (
        <a
          key={id}
          href={`#${id}`}
          data-id={id}
          data-active={active === id}
          aria-current={active === id ? "true" : undefined}
          onClick={() => setActive(id)}
        >
          {label}
        </a>
      ))}
    </nav>
  );
}
