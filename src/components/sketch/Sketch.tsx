"use client";
import { useId, useMemo, type ElementType, type ReactNode } from "react";
import { sketchPaths, type SketchShape } from "./rough";
import { useSize } from "./useSize";
import { Paths } from "./Paths";

type SketchProps = {
  children?: ReactNode;
  /** Fixed seed key; defaults to a stable per-element id. */
  seed?: string;
  shape?: SketchShape;
  fill?: string;
  fillStyle?: "solid" | "hachure" | "cross-hatch" | "zigzag" | "dots";
  stroke?: string;
  strokeWidth?: number;
  roughness?: number;
  hachureGap?: number;
  className?: string;
  as?: ElementType;
} & Record<string, unknown>;

/** Draws a hand-drawn Rough.js outline behind its children, sized to fit. */
export function Sketch({
  children,
  seed,
  shape = "rect",
  fill,
  fillStyle = "solid",
  stroke,
  strokeWidth,
  roughness,
  hachureGap,
  className = "",
  as: Tag = "div",
  ...rest
}: SketchProps) {
  const id = useId();
  const [ref, size] = useSize<HTMLElement>();
  const paths = useMemo(
    () =>
      size
        ? sketchPaths(shape, size.w, size.h, seed ?? id, {
            fill,
            fillStyle,
            ...(stroke && { stroke }),
            ...(strokeWidth && { strokeWidth }),
            ...(roughness !== undefined && { roughness }),
            ...(hachureGap && { hachureGap }),
            fillWeight: 1.2,
          })
        : [],
    [size, shape, seed, id, fill, fillStyle, stroke, strokeWidth, roughness, hachureGap],
  );

  return (
    <Tag
      ref={ref}
      className={`sketch isolate ${/\b(sticky|fixed|absolute)\b/.test(className) ? "" : "relative"} ${className}`}
      data-drawn={paths.length ? "" : undefined}
      {...rest}
    >
      {size && (
        <svg
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 overflow-visible"
          width={size.w}
          height={size.h}
        >
          <Paths paths={paths} />
        </svg>
      )}
      {children}
    </Tag>
  );
}
