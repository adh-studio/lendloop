"use client";

import { useEffect, useState } from "react";
import { localTodayIso } from "./format";

/** Today's local date, refreshed every minute so the UI rolls over at midnight. */
export function useToday(): string {
  const [today, setToday] = useState(() => localTodayIso());
  useEffect(() => {
    const id = setInterval(() => setToday(localTodayIso()), 60_000);
    return () => clearInterval(id);
  }, []);
  return today;
}
