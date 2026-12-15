"use client";

import { type InputHTMLAttributes, useEffect, useRef, useState } from "react";

import { EyeIcon, EyeOffIcon } from "@/components/icons";

type PasswordInputProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

/**
 * A password field with a show / hide button (owner, 15 Dec 2026). Pass the
 * input's usual props; leave room on the right of `className` (`pr-12`) for
 * the button.
 *
 * The icon shows the field's state, as in the owner's design: an eye struck
 * through while the password is hidden, an open eye while it is on show. The
 * button's name stays "Show password" and `aria-pressed` says whether it is.
 *
 * The password is hidden again when the form is sent, so a password manager
 * still sees a password field when it offers to save it, and the password is
 * not left on screen while the next page loads.
 */
export default function PasswordInput(props: PasswordInputProps) {
  const [shown, setShown] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const form = inputRef.current?.form;
    if (!form) return;
    const hide = () => setShown(false);
    form.addEventListener("submit", hide);
    return () => form.removeEventListener("submit", hide);
  }, []);

  return (
    <div className="relative">
      <input ref={inputRef} {...props} type={shown ? "text" : "password"} />
      <button
        type="button"
        onClick={() => setShown((value) => !value)}
        aria-label="Show password"
        aria-pressed={shown}
        aria-controls={props.id}
        title={shown ? "Hide password" : "Show password"}
        className="absolute inset-y-0 right-1.5 my-auto flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-slate-500 transition-colors hover:bg-slate-200/70 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-emerald-500 dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-white"
      >
        {shown ? <EyeIcon className="h-[18px] w-[18px]" /> : <EyeOffIcon className="h-[18px] w-[18px]" />}
      </button>
    </div>
  );
}
