"use client";
import Link from "next/link";
import { useState } from "react";
import { Sketch } from "@/components/sketch/Sketch";
import { SketchButton } from "@/components/sketch/SketchButton";

const tabs = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#the-math", label: "The math" },
  { href: "#faq", label: "FAQ" },
];

export function Navbar() {
  const [open, setOpen] = useState(false);
  return (
    <Sketch
      as="header"
      shape="bottom"
      seed="nav-edge"
      strokeWidth={1.8}
      className="sticky top-0 z-40 bg-paper"
    >
      <nav className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6" aria-label="Main">
        <Link href="/" className="shrink-0 text-2xl leading-none sm:text-3xl">
          Friend <span className="text-green-ink">Exchange</span>
        </Link>
        <ul className="hidden items-center gap-1 md:flex">
          {tabs.map((t) => (
            <li key={t.href}>
              <a href={t.href} className="rounded px-3 py-1 text-xl underline-offset-4 hover:underline">
                {t.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-2 sm:gap-4">
          <Link href="/login" className="hidden text-xl underline-offset-4 hover:underline sm:inline">
            Log in
          </Link>
          <SketchButton href="/signup" seed="nav-signup">
            Sign up
          </SketchButton>
          <button
            type="button"
            className="md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <Sketch as="span" seed="nav-menu" className="block px-2.5 py-0.5 text-2xl">
              {open ? "×" : "☰"}
            </Sketch>
          </button>
        </div>
      </nav>
      {open && (
        <div id="mobile-menu" className="px-4 pb-4 md:hidden">
          <Sketch seed="nav-menu-panel" fill="#FBF6EA" className="p-3">
            <ul className="flex flex-col">
              {[...tabs, { href: "/login", label: "Log in" }].map((t) => (
                <li key={t.href}>
                  <a href={t.href} onClick={() => setOpen(false)} className="block px-2 py-2 text-2xl">
                    {t.label}
                  </a>
                </li>
              ))}
            </ul>
          </Sketch>
        </div>
      )}
    </Sketch>
  );
}
