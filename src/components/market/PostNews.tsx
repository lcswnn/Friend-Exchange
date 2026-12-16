"use client";
import { useId, useState, useTransition } from "react";
import { postNews } from "@/app/(market)/actions";
import { ActionButton } from "@/components/sketch/SketchButton";
import { Sketch } from "@/components/sketch/Sketch";
import { SketchField } from "@/components/sketch/SketchField";
import { NEWS_MAX } from "@/lib/news-rules";
import { theme } from "@/lib/theme";
import { useMarket } from "./MarketProvider";

/** Pick someone, say what happened, and the news desk turns it into a headline. Starts on whoever you were just looking at. */
export function PostNews() {
  const { exchange, me, viewing } = useMarket();
  const people = exchange.members.filter((s) => s.listed && !s.blocksMe && !s.frozen);
  const [person, setPerson] = useState(viewing.id);
  const [body, setBody] = useState("");
  const [result, setResult] = useState<{ error?: string; notice?: string }>({});
  const [pending, start] = useTransition();
  const id = useId();
  if (people.length === 0) return null;
  const about = people.find((s) => s.id === person) ?? people[0];

  function submit(event: React.FormEvent) {
    event.preventDefault();
    start(async () => {
      const done = await postNews({ exchange: exchange.id, person: about.id, body });
      setResult({ error: done.error ?? done.fields?.body, notice: done.notice });
      if (done.notice) setBody("");
    });
  }

  return (
    <Sketch as="section" seed="post-news" fill={theme.paper} aria-label="Post news" className="mb-6 p-4 sm:p-5">
      <form onSubmit={submit} noValidate>
        <div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-2xl">
          <label htmlFor={id}>Got news about</label>
          <Sketch as="span" seed="news-about" fill="#FFFFFF" className="inline-flex max-w-full items-center rounded-md outline-offset-2 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-ink">
            <select
              id={id}
              value={about.id}
              onChange={(e) => {
                setPerson(e.target.value);
                setResult({});
              }}
              className="min-w-0 cursor-pointer appearance-none truncate bg-transparent py-2 pr-10 pl-4 text-xl outline-none"
            >
              {people.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.id === me ? "yourself" : s.name}
                </option>
              ))}
            </select>
            <span aria-hidden className="pointer-events-none absolute right-4 text-sm">
              ▼
            </span>
          </Sketch>
          <span aria-hidden>?</span>
        </div>
        <SketchField
          label="What happened?"
          name="news"
          autoComplete="off"
          maxLength={NEWS_MAX}
          placeholder={about.id === me ? "I finally ran that half marathon" : "Finally ran that half marathon"}
          value={body}
          onChange={(e) => {
            setBody(e.target.value);
            setResult({});
          }}
          error={result.error}
          hint={result.notice ?? "Good news only counts in full once friends confirm it. Make something up and your own price drops."}
        />
        <ActionButton type="submit" seed="news-go" disabled={pending || !body.trim()} className="mt-2">
          {pending ? "Writing the headline…" : "Post news"}
        </ActionButton>
      </form>
    </Sketch>
  );
}
