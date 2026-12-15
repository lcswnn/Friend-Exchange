"use client";
import { useState } from "react";
import { SketchField } from "@/components/sketch/SketchField";

/** One box for the emailed 6-digit code. A single input keeps pasting and phone autofill working. */
export function CodeField({ error }: { error?: string }) {
  const [code, setCode] = useState("");
  return (
    <SketchField
      label="6-digit code"
      name="code"
      mono
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      value={code}
      onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
      error={error}
      className="text-center text-3xl tracking-[0.3em]"
    />
  );
}
