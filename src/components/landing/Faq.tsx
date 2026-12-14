import { Sketch } from "@/components/sketch/Sketch";
import { faqs } from "@/lib/mock";
import { theme } from "@/lib/theme";
import { SectionTitle } from "./SectionTitle";

export function Faq() {
  return (
    <section id="faq" className="mx-auto max-w-3xl px-4 py-20 sm:px-6">
      <SectionTitle kicker="Good questions" title="FAQ" seed="title-faq" />
      <ul className="flex flex-col gap-4">
        {faqs.map((f, i) => (
          <Sketch as="li" key={f.q} seed={`faq-${i}`} fill={theme.paper}>
            <details className="group px-5 py-3">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-2xl">
                {f.q}
                <span className="font-mono text-xl transition-transform group-open:rotate-45" aria-hidden>
                  +
                </span>
              </summary>
              <p className="mt-2 pb-1 text-lg leading-snug">{f.a}</p>
            </details>
          </Sketch>
        ))}
      </ul>
    </section>
  );
}
