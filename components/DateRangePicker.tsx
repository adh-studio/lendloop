"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { MAX_LOAN_DAYS, findOverlap, rangesOverlap, validateRequestedRange, type DateRange } from "@/convex/lib/dates";

const DAY_MS = 86_400_000;
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

const monthStart = (iso: string) => `${iso.slice(0, 7)}-01`;

function addMonths(firstOfMonth: string, months: number): string {
  const d = new Date(`${firstOfMonth}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

function longLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

function monthLabel(firstOfMonth: string): string {
  return new Date(`${firstOfMonth}T00:00:00Z`).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/** Days of a month view, Monday first, padded with the neighbouring months. */
function monthGrid(firstOfMonth: string): string[] {
  const weekday = (new Date(`${firstOfMonth}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(firstOfMonth, -weekday);
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/** Same rules as the server, plus the conflicts the calendar can see. */
export function rangeProblem(range: DateRange, today: string, booked: DateRange[], myPending: DateRange[]): string | null {
  const basic = validateRequestedRange(range, today);
  if (basic) return basic;
  if (findOverlap(range, booked)) return "Those dates overlap a booking. Pick days that are not greyed out.";
  if (findOverlap(range, myPending)) return "You already have a pending request for some of these days.";
  return null;
}

export function DateRangePicker({
  today,
  booked,
  myPending,
  value,
  onChange,
}: {
  today: string;
  booked: DateRange[];
  myPending: DateRange[];
  value: DateRange | null;
  onChange: (range: DateRange | null) => void;
}) {
  const [view, setView] = useState(() => monthStart(value?.startDate ?? today));
  const [focused, setFocused] = useState(value?.startDate ?? today);
  const [picking, setPicking] = useState<"start" | "end">("start");
  const [hover, setHover] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);

  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-day="${focused}"]`)?.focus();
  }, [focused, view]);

  const days = monthGrid(view);
  const canGoBack = view > monthStart(today);
  const isBooked = (day: string) => booked.some((r) => rangesOverlap(r, { startDate: day, endDate: day }));
  const isMine = (day: string) => myPending.some((r) => rangesOverlap(r, { startDate: day, endDate: day }));
  const unavailable = (day: string) => day < today || isBooked(day);

  // While choosing the end date, preview the range under the pointer.
  const preview =
    picking === "end" && value && hover && hover >= value.startDate ? { ...value, endDate: hover } : value;

  function choose(day: string) {
    if (unavailable(day)) return;
    if (picking === "start" || !value || day < value.startDate) {
      onChange({ startDate: day, endDate: day });
      setPicking("end");
    } else {
      onChange({ startDate: value.startDate, endDate: day });
      setPicking("start");
    }
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const next = addDays(focused, step);
    if (next < today && step < 0 && focused <= today) return;
    moveFocus.current = true;
    setFocused(next);
    if (monthStart(next) !== view) setView(monthStart(next));
  }

  return (
    <div className="rounded-xl border border-stone-200 p-3">
      <div className="mb-2 flex items-center justify-between">
        <button
          type="button"
          className="icon-btn"
          onClick={() => setView(addMonths(view, -1))}
          disabled={!canGoBack}
          aria-label="Previous month"
        >
          <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
            <path d="M12.5 4.5L7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          </svg>
        </button>
        <p className="text-sm font-semibold" aria-live="polite">
          {monthLabel(view)}
        </p>
        <button type="button" className="icon-btn" onClick={() => setView(addMonths(view, 1))} aria-label="Next month">
          <svg viewBox="0 0 20 20" className="h-4 w-4" aria-hidden="true">
            <path d="M7.5 4.5L13 10l-5.5 5.5" stroke="currentColor" strokeWidth="1.8" fill="none" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      <div className="grid grid-cols-7 text-center text-[11px] font-medium uppercase text-stone-400" aria-hidden="true">
        {WEEKDAYS.map((d) => (
          <span key={d} className="py-1">
            {d}
          </span>
        ))}
      </div>

      <div
        ref={gridRef}
        role="group"
        aria-label={`Choose dates, ${monthLabel(view)}`}
        className="grid grid-cols-7 gap-y-1"
        onKeyDown={onKeyDown}
        onMouseLeave={() => setHover(null)}
      >
        {days.map((day) => {
          const inMonth = day.slice(0, 7) === view.slice(0, 7);
          const past = day < today;
          const booked = isBooked(day);
          const mine = isMine(day);
          const selected = !!preview && day >= preview.startDate && day <= preview.endDate;
          const edge = !!preview && (day === preview.startDate || day === preview.endDate);
          const status = past ? ", in the past" : booked ? ", already booked" : mine ? ", you already requested this day" : "";
          return (
            <button
              key={day}
              type="button"
              data-day={day}
              tabIndex={day === focused ? 0 : -1}
              aria-label={`${longLabel(day)}${status}`}
              aria-pressed={selected}
              aria-disabled={past || booked}
              onClick={() => choose(day)}
              onMouseEnter={() => setHover(day)}
              onFocus={() => setFocused(day)}
              className={[
                "relative mx-auto grid h-8 w-full sm:h-9 place-items-center text-sm transition",
                selected ? "bg-emerald-100" : "",
                edge ? "rounded-lg bg-emerald-700! font-semibold text-white" : selected ? "" : "rounded-lg",
                !inMonth ? "text-stone-300" : "",
                past ? "cursor-not-allowed text-stone-300" : "",
                booked && !past ? "cursor-not-allowed rounded-lg bg-stone-100 text-stone-400 line-through" : "",
                !past && !booked && !edge ? "hover:bg-emerald-50" : "",
                day === today && !edge ? "font-semibold text-emerald-700" : "",
              ].join(" ")}
            >
              {Number(day.slice(8))}
              {mine && !edge && (
                <span className="absolute bottom-1 h-1 w-1 rounded-full bg-amber-500" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone-500">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-emerald-700" aria-hidden="true" /> Selected
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-3 rounded bg-stone-200" aria-hidden="true" /> Booked
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-amber-500" aria-hidden="true" /> Your pending request
        </span>
        <span>Up to {MAX_LOAN_DAYS} days</span>
      </div>
    </div>
  );
}
