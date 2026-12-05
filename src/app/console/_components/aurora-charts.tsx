"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { ringDash, scalePoints, smoothPath } from "@/lib/chart-math";
import { summarise, type HealthItem } from "@/lib/health-strip";

import { AlertIcon, CircleCheckIcon } from "./console-icons";
import { cx } from "./ui";

/*
  Aurora Glass charts (design 2026-12-04): hand-drawn SVG, no chart library.
  Geometry comes from src/lib/chart-math.ts (tested). Every chart carries a
  text summary for screen readers, and the draw/grow animations come from
  aurora.css, so "reduce motion" stops them.
*/

const GRADS = {
  aurora: ["#16c7b4", "#4f8bff", "#8a5cff"],
  rose: ["#8a5cff", "#ff5f8f", "#ff9f6b"],
} as const;

/** A unique, url()-safe id for SVG gradients. */
function useSvgId(prefix: string) {
  return `${prefix}${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
}

// ---------------------------------------------------------------- gauge

export function Gauge({
  value,
  label,
  caption,
  tone = "aurora",
  size = 164,
  display,
}: {
  value: number | null;
  label: string;
  caption?: string;
  tone?: keyof typeof GRADS;
  size?: number;
  /** Shown in the middle instead of `value%`. */
  display?: string;
}) {
  const id = useSvgId("g");
  // Radius 62 with a 9-unit stroke in a 150 box: the ring sits 8 units in from
  // the edge (room for its glow) and leaves a 115-unit hole for the reading.
  const r = 62;
  const { circumference, offset } = ringDash(value ?? 0, r);
  const [c1, c2, c3] = GRADS[tone];
  const centre = value === null ? "—" : (display ?? `${Math.round(value)}%`);
  // The reading must sit well inside the hole: shorter readings may be larger.
  const readingPx = Math.round(size * (centre.length <= 3 ? 0.15 : centre.length <= 4 ? 0.138 : 0.118));
  return (
    <figure className="relative m-0 grid place-items-center" style={{ width: size, height: size }} aria-label={`${label}: ${value === null ? "no data" : centre}${caption ? `, ${caption}` : ""}`}>
      <svg viewBox="0 0 150 150" width={size} height={size} aria-hidden className="absolute inset-0">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={c1} />
            <stop offset=".55" stopColor={c2} />
            <stop offset="1" stopColor={c3} />
          </linearGradient>
          <filter id={`${id}b`}>
            <feGaussianBlur stdDeviation="3.2" />
          </filter>
        </defs>
        <circle cx="75" cy="75" r={r} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="9" strokeDasharray={value === null ? "4 7" : undefined} />
        {value !== null ? (
          <>
            <circle cx="75" cy="75" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="9" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 75 75)" filter={`url(#${id}b)`} opacity=".5" className="aurora-draw" style={{ ["--aurora-len" as string]: circumference }} />
            <circle cx="75" cy="75" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="9" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} transform="rotate(-90 75 75)" className="aurora-draw" style={{ ["--aurora-len" as string]: circumference }} />
          </>
        ) : null}
      </svg>
      <figcaption className="relative grid place-items-center text-center">
        <span className="font-display font-normal leading-none tracking-[-0.02em] text-[var(--ink)] tabular-nums" style={{ fontSize: readingPx }}>
          {centre}
        </span>
        <span className="mt-1.5 max-w-[92px] text-[10.5px] leading-tight text-[var(--ink-subtle)]">{label}</span>
      </figcaption>
    </figure>
  );
}

// ---------------------------------------------------------------- sparkline

export function Sparkline({ values, tone = "aurora", className }: { values: number[]; tone?: keyof typeof GRADS; className?: string }) {
  const id = useSvgId("s");
  if (values.length < 2) return null;
  const d = smoothPath(scalePoints(values, 96, 36, 3));
  const [c1, , c3] = GRADS[tone];
  return (
    <svg viewBox="0 0 96 36" preserveAspectRatio="none" className={cx("h-9 w-24", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="1">
          <stop offset="0" stopColor={c1} />
          <stop offset="1" stopColor={c3} />
        </linearGradient>
      </defs>
      <path d={d} fill="none" stroke={`url(#${id})`} strokeWidth="2.2" strokeLinecap="round" vectorEffect="non-scaling-stroke" strokeDasharray="1200" className="aurora-draw" style={{ ["--aurora-len" as string]: 1200 }} />
    </svg>
  );
}

// ---------------------------------------------------------------- area chart

export function AreaChart({
  current,
  previous,
  labels,
  valueLabel,
  title,
  height = 220,
}: {
  current: number[];
  previous?: number[];
  labels: string[];
  valueLabel: (n: number) => string;
  title: string;
  height?: number;
}) {
  const id = useSvgId("a");
  const [hover, setHover] = useState<number | null>(null);
  const W = 640;
  const H = height;
  if (current.length < 2) return null;
  // One scale for both series, so "previous" is comparable.
  const all = previous ? [...current, ...previous] : current;
  const max = Math.max(...all, 1);
  const min = Math.min(...all, 0);
  const scaled = (vals: number[]) => scalePoints([...vals, max, min], W, H, 18).slice(0, vals.length).map(([, y], i) => [18 + (i * (W - 36)) / (vals.length - 1), y] as [number, number]);
  const pts = scaled(current);
  const prevPts = previous && previous.length === current.length ? scaled(previous) : null;
  const d = smoothPath(pts);
  const fill = `${d} L${pts[pts.length - 1][0]},${H} L${pts[0][0]},${H} Z`;
  const last = current.length - 1;
  const total = current.reduce((a, b) => a + b, 0);
  const prevTotal = previous?.reduce((a, b) => a + b, 0);
  const at = hover ?? last;
  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="block w-full"
        style={{ height: H }}
        role="img"
        aria-label={`${title}: ${valueLabel(total)} in total${prevTotal !== undefined ? `, against ${valueLabel(prevTotal)} the period before` : ""}. Latest: ${valueLabel(current[last])} on ${labels[last]}.`}
        onMouseMove={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const x = ((e.clientX - rect.left) / rect.width) * W;
          setHover(Math.max(0, Math.min(last, Math.round(((x - 18) / (W - 36)) * last))));
        }}
        onMouseLeave={() => setHover(null)}
      >
        <defs>
          <linearGradient id={`${id}s`} x1="0" x2="1">
            <stop offset="0" stopColor="#16c7b4" />
            <stop offset=".5" stopColor="#6f7bff" />
            <stop offset="1" stopColor="#ff5f8f" />
          </linearGradient>
          <linearGradient id={`${id}f`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#6f7bff" stopOpacity=".34" />
            <stop offset="1" stopColor="#6f7bff" stopOpacity="0" />
          </linearGradient>
          <filter id={`${id}g`}>
            <feGaussianBlur stdDeviation="5" />
          </filter>
        </defs>
        {[1, 2, 3, 4].map((i) => (
          <line key={i} x1="0" x2={W} y1={(H / 5) * i} y2={(H / 5) * i} stroke="rgba(255,255,255,.05)" vectorEffect="non-scaling-stroke" />
        ))}
        {prevPts ? <path d={smoothPath(prevPts)} fill="none" stroke="rgba(255,255,255,.2)" strokeWidth="1.6" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" /> : null}
        <path d={fill} fill={`url(#${id}f)`} className="aurora-fade" />
        <path d={d} fill="none" stroke={`url(#${id}s)`} strokeWidth="7" opacity=".4" filter={`url(#${id}g)`} />
        <path d={d} fill="none" stroke={`url(#${id}s)`} strokeWidth="3" strokeLinecap="round" vectorEffect="non-scaling-stroke" strokeDasharray="2400" className="aurora-draw" style={{ ["--aurora-len" as string]: 2400 }} />
        <line x1={pts[at][0]} x2={pts[at][0]} y1="0" y2={H} stroke="rgba(255,255,255,.2)" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* The point marker and tooltip are HTML, so they do not stretch with the chart. */}
      <span
        className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_6px_rgba(255,255,255,0.15)]"
        style={{ left: `${(pts[at][0] / W) * 100}%`, top: pts[at][1] }}
        aria-hidden
      />
      <div
        className="pointer-events-none absolute -translate-x-1/2 rounded-xl border border-white/15 bg-[#0a0d1c]/90 px-3 py-2 text-xs shadow-lg backdrop-blur"
        style={{ left: `clamp(70px, ${(pts[at][0] / W) * 100}%, calc(100% - 70px))`, top: Math.max(4, pts[at][1] - 60) }}
        aria-hidden
      >
        <span className="font-display block text-[13px] text-[var(--ink)] tabular-nums">{valueLabel(current[at])}</span>
        <span className="text-[var(--ink-subtle)]">{labels[at]}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- bar chart

export function BarChart({ values, labels, title, valueLabel }: { values: number[]; labels: string[]; title: string; valueLabel: (n: number) => string }) {
  const id = useSvgId("b");
  const W = 300;
  const H = 170;
  const n = values.length;
  if (!n) return null;
  const bw = Math.min(16, (W / n) * 0.55);
  const gap = (W - n * bw) / (n + 1);
  const max = Math.max(...values, 1);
  const total = values.reduce((a, b) => a + b, 0);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="block h-[170px] w-full" role="img" aria-label={`${title}: ${valueLabel(total)} over ${n} days, most on one day ${valueLabel(Math.max(...values))}.`}>
      <defs>
        <linearGradient id={id} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#4f8bff" />
          <stop offset="1" stopColor="#16c7b4" />
        </linearGradient>
      </defs>
      {values.map((v, i) => {
        const x = gap + i * (bw + gap);
        const full = H - 34;
        const h = (v / max) * full;
        const isLast = i === n - 1;
        return (
          <g key={i}>
            <rect x={x} y={H - 20 - full} width={bw} height={full} rx={bw / 2} fill="rgba(255,255,255,.04)" />
            {v > 0 ? <rect x={x} y={H - 20 - h} width={bw} height={h} rx={bw / 2} fill={`url(#${id})`} opacity={isLast ? 1 : 0.6} className="aurora-grow" style={{ animationDelay: `${i * 50}ms` }} /> : null}
            <text x={x + bw / 2} y={H - 5} textAnchor="middle" fontSize="10" fill="rgba(255,255,255,.45)">
              {labels[i]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------------------------------------------------------------- health strip

const STATE_WORD: Record<string, string> = { error: "Problem", warning: "Attention", unknown: "Unknown" };

export function HealthStrip({ items }: { items: HealthItem[] }) {
  const { state, problems } = summarise(items);
  if (state === "ok") {
    return (
      <div className="glass glass-stroke aurora-in flex items-center gap-3 px-4 py-3">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-[rgba(69,227,167,0.14)] text-[var(--aurora-good)]">
          <CircleCheckIcon className="h-4 w-4" />
        </span>
        <p className="text-sm">
          <span className="font-semibold text-[var(--ink)]">All systems normal</span>
          <span className="text-[var(--ink-subtle)]"> · {items.map((i) => i.label).join(" · ")}</span>
        </p>
      </div>
    );
  }
  return (
    <div className="glass glass-stroke aurora-in flex flex-wrap items-center gap-3 px-4 py-3" role="status">
      <span
        className={cx(
          "grid h-8 w-8 place-items-center rounded-xl",
          state === "error" ? "bg-[rgba(255,122,138,0.14)] text-[var(--aurora-bad)]" : "bg-[rgba(255,196,107,0.14)] text-[var(--aurora-warn)]",
        )}
      >
        <AlertIcon className="h-4 w-4" />
      </span>
      <p className="text-sm font-semibold text-[var(--ink)]">
        {problems.length === 1 ? "1 thing needs you" : `${problems.length} things need you`}
      </p>
      <div className="flex flex-wrap gap-2 sm:ml-auto">
        {problems.map((p) => {
          const chip = (
            <>
              <span className={cx("font-semibold", p.state === "error" ? "text-[var(--aurora-bad)]" : p.state === "warning" ? "text-[var(--aurora-warn)]" : "text-[var(--ink-muted)]")}>
                {STATE_WORD[p.state]}:
              </span>{" "}
              {p.label} — {p.detail}
            </>
          );
          const cls = "rounded-full border border-white/12 bg-white/[0.04] px-3 py-1 text-xs text-[var(--ink-muted)]";
          return p.href ? (
            <Link key={p.id} href={p.href} className={cx(cls, "hover:border-white/30 hover:text-[var(--ink)]")}>
              {chip}
            </Link>
          ) : (
            <span key={p.id} className={cls}>
              {chip}
            </span>
          );
        })}
      </div>
    </div>
  );
}
