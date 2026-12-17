"use client";

import React, { useRef } from "react";
import { useTheme, type Theme } from "@/components/theme-provider";

export interface ThemeToggleProps {
  className?: string;
}

export function SunIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2" />
      <path d="M12 20v2" />
      <path d="m4.93 4.93 1.41 1.41" />
      <path d="m17.66 17.66 1.41 1.41" />
      <path d="M2 12h2" />
      <path d="M20 12h2" />
      <path d="m6.34 17.66-1.41 1.41" />
      <path d="m19.07 4.93-1.41 1.41" />
    </svg>
  );
}

export function MoonIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
    </svg>
  );
}

function MonitorIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <rect x="2" y="3" width="20" height="14" rx="2" />
      <path d="M8 21h8" />
      <path d="M12 17v4" />
    </svg>
  );
}

const OPTIONS: { value: Theme; label: string; Icon: typeof SunIcon }[] = [
  { value: "light", label: "Light", Icon: SunIcon },
  { value: "dark", label: "Dark", Icon: MoonIcon },
  // "system" in storage; "Auto" on screen. It follows the device's light/dark
  // setting and changes with it (theme-provider listens to the media query).
  { value: "system", label: "Auto", Icon: MonitorIcon },
];

/**
 * Light · Dark · Auto, as a three-way segmented control (owner chose draft B,
 * 2026-12-17; drafts in Dynasty_Estates_V2.0/design-drafts/theme-switch-drafts.html).
 *
 * It replaces a two-state skeuomorphic slider that could only flip between
 * light and dark, so the provider's "system" option — follow the device — was
 * unreachable from the UI. Auto is now also the default for new visitors.
 *
 * A radiogroup with a roving tabindex: Tab lands on the selected option and
 * the arrow keys move and select, which is the standard pattern for a set of
 * mutually exclusive choices.
 */
export default function ThemeToggle({ className = "" }: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const selectedIndex = Math.max(
    0,
    OPTIONS.findIndex((o) => o.value === theme),
  );

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const step =
      e.key === "ArrowRight" || e.key === "ArrowDown"
        ? 1
        : e.key === "ArrowLeft" || e.key === "ArrowUp"
          ? -1
          : 0;
    let next = -1;
    if (step) next = (selectedIndex + step + OPTIONS.length) % OPTIONS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = OPTIONS.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setTheme(OPTIONS[next].value);
    buttonsRef.current[next]?.focus();
  }

  return (
    <div
      role="radiogroup"
      aria-label="Appearance"
      onKeyDown={handleKeyDown}
      className={`relative grid grid-cols-3 rounded-xl border border-slate-200/80 bg-slate-100 p-[3px] dark:border-white/10 dark:bg-[#040e10] ${className}`}
    >
      {/* The sliding highlight behind the selected option. One element that
          moves, rather than three that fade, so the change reads as a single
          motion. Width is a third of the inner box (the 3px padding each side). */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-[3px] left-[3px] w-[calc((100%-6px)/3)] rounded-[9px] bg-white shadow-[0_1px_2px_rgb(15_23_42/0.16),0_2px_6px_rgb(15_23_42/0.08)] transition-transform duration-[var(--motion-slow)] ease-[var(--ease-out)] motion-reduce:transition-none dark:bg-white/12 dark:shadow-[0_1px_2px_rgb(0_0_0/0.5)]"
        style={{ transform: `translateX(${selectedIndex * 100}%)` }}
      />
      {OPTIONS.map(({ value, label, Icon }, i) => {
        const selected = i === selectedIndex;
        return (
          <button
            key={value}
            ref={(el) => {
              buttonsRef.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => setTheme(value)}
            title={value === "system" ? "Follow this device's light or dark setting" : undefined}
            suppressHydrationWarning
            className={`relative z-10 inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-[9px] px-2 text-xs font-semibold outline-none transition-colors duration-[var(--motion-base)] focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
              selected
                ? "text-slate-900 dark:text-white"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
            }`}
          >
            <Icon className={`h-4 w-4 shrink-0 ${selected ? "text-[var(--brand)]" : ""}`} />
            {label}
          </button>
        );
      })}
    </div>
  );
}
