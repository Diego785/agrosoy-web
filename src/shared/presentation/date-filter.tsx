"use client";

import { useRef, useState } from "react";
import { DateInput } from "./date-input";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * A date filter inside a `LiveFilterForm`: typed as dd/mm/aaaa (D31), sent as "2026-11-01". While a
 * date is half typed the form keeps sending the last whole one, and clearing the field clears the
 * filter. Give it `key={defaultValue}` so a change of URL from elsewhere starts it again.
 */
export function DateFilter({
  name,
  label,
  defaultValue,
}: {
  name: string;
  label: string;
  defaultValue: string;
}) {
  const hidden = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState(defaultValue);
  const [sent, setSent] = useState(defaultValue);
  const id = `filter-${name}`;

  return (
    <div className="w-40">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <DateInput
        id={id}
        value={value}
        onChange={(next) => {
          setValue(next);
          const whole = ISO_DATE.test(next) ? next : next.trim() === "" ? "" : null;
          if (whole === null) return;
          setSent(whole);
          // A date chosen in the calendar is applied within this same event, before React renders.
          if (hidden.current) hidden.current.value = whole;
        }}
      />
      {/* Controlled: with `defaultValue`, each render put the first date back before a typed one
          was applied, so typing a date never filtered. */}
      <input ref={hidden} type="hidden" name={name} value={sent} />
    </div>
  );
}
