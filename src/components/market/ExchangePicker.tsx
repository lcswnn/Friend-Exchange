"use client";
import { Sketch } from "@/components/sketch/Sketch";
import { useMarket } from "./MarketProvider";

/** Switches which exchange the page shows. Just the name when there's only one. */
export function ExchangePicker() {
  const { exchanges, exchange, openExchange } = useMarket();
  if (exchanges.length === 1) return <p className="min-w-0 truncate text-xl">{exchange.name}</p>;
  return (
    <Sketch
      as="label"
      seed="exchange-picker"
      className="inline-flex max-w-full items-center rounded-md outline-offset-2 has-[select:focus-visible]:outline-2 has-[select:focus-visible]:outline-ink"
    >
      <span className="sr-only">Exchange</span>
      <select
        value={exchange.id}
        onChange={(e) => openExchange(e.target.value)}
        className="min-w-0 cursor-pointer appearance-none truncate bg-transparent py-2 pr-10 pl-4 text-xl outline-none"
      >
        {exchanges.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name}
          </option>
        ))}
      </select>
      <span aria-hidden className="pointer-events-none absolute right-4 text-sm">
        ▼
      </span>
    </Sketch>
  );
}
