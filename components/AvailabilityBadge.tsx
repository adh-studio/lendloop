import type { Availability } from "@/convex/lib/availability";
import { dateRange, shortDate } from "@/lib/format";
import { Badge } from "./ui";

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  if (availability.state === "on_loan") {
    return availability.overdue ? (
      <Badge tone="red" dot>
        Overdue since {shortDate(availability.until)}
      </Badge>
    ) : (
      <Badge tone="amber" dot>
        On loan until {shortDate(availability.until)}
      </Badge>
    );
  }
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Badge tone="green" dot>
        Available now
      </Badge>
      {availability.nextBooking && (
        <span className="text-xs text-stone-500">
          Booked {dateRange(availability.nextBooking.startDate, availability.nextBooking.endDate)}
        </span>
      )}
    </span>
  );
}
