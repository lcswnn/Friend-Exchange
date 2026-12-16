"use client";
import Link from "next/link";
import { useState } from "react";
import { HoverHighlight } from "@/components/sketch/HoverHighlight";
import { Logo } from "@/components/sketch/Logo";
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
      className="sticky top-0 z-40 overflow-x-clip bg-paper"
    >
      <nav className="flex items-center gap-3 px-4 py-3 sm:gap-6 sm:px-6 lg:gap-10" aria-label="Main">
        <Link href="/" className="shrink-0 text-3xl leading-none lg:text-4xl">
          <Logo />
        </Link>
        <ul className="hidden items-center gap-3 md:flex lg:gap-6">
          {tabs.map((t) => (
            <li key={t.href}>
              <a href={t.href} className="group relative isolate inline-block rounded px-3 py-1 text-xl lg:text-2xl">
                <HoverHighlight seed={`nav-hover-${t.href}`} />
                {t.label}
              </a>
            </li>
          ))}
        </ul>
        <div className="ml-auto flex items-center gap-3 sm:gap-6 lg:gap-8">
          <Link href="/login" className="group relative isolate hidden rounded px-3 py-1 text-xl sm:inline-block lg:text-2xl">
            <HoverHighlight seed="nav-hover-login" />
            Log in
          </Link>
          <SketchButton href="/signup" size="fit" seed="nav-signup" className="text-xl leading-tight lg:text-2xl lg:leading-tight">
            Sign up
          </SketchButton>
          <button
            type="button"
            className="group md:hidden"
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? "Close menu" : "Open menu"}
            onClick={() => setOpen((o) => !o)}
          >
            <Sketch as="span" seed="nav-menu" className="block px-2.5 py-0.5 text-2xl">
              <HoverHighlight seed="nav-hover-menu" />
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
