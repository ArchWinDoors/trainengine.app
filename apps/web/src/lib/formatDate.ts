const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;
const WEEKDAYS_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
const WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function parseDateParts(input: string | Date | null | undefined): { year: number; month: number; day: number; dow: number } | null {
  if (!input) return null;
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) return null;
    return {
      year: input.getFullYear(),
      month: input.getMonth(),
      day: input.getDate(),
      dow: input.getDay(),
    };
  }
  const str = String(input).trim();
  // Pure ISO date (YYYY-MM-DD) or midnight UTC date string — parse as calendar date with zero timezone drift
  const dateOnly = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:$|T00:00:00(?:\.000)?Z$)/);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]) - 1;
    const day = Number(dateOnly[3]);
    const dt = new Date(year, month, day);
    if (Number.isNaN(dt.getTime())) return null;
    return { year, month, day, dow: dt.getDay() };
  }
  const dt = new Date(str);
  if (Number.isNaN(dt.getTime())) return null;
  return {
    year: dt.getFullYear(),
    month: dt.getMonth(),
    day: dt.getDate(),
    dow: dt.getDay(),
  };
}

/**
 * Unified full date format: "26 Dec 2026"
 */
export function formatDate(input: string | Date | null | undefined): string {
  const p = parseDateParts(input);
  if (!p) return "";
  return `${p.day} ${MONTHS_SHORT[p.month]} ${p.year}`;
}

/**
 * Unified compact short date format: "26-Dec"
 */
export function formatShortDate(input: string | Date | null | undefined): string {
  const p = parseDateParts(input);
  if (!p) return "";
  return `${p.day}-${MONTHS_SHORT[p.month]}`;
}

/**
 * Weekday + short date for headers: "Sat, 26-Dec" or "Saturday, 26 Dec 2026"
 */
export function formatWeekdayDate(input: string | Date | null | undefined, style: "long" | "short" = "long"): string {
  const p = parseDateParts(input);
  if (!p) return "";
  if (style === "short") {
    return `${WEEKDAYS_SHORT[p.dow]}, ${p.day}-${MONTHS_SHORT[p.month]}`;
  }
  return `${WEEKDAYS_LONG[p.dow]}, ${p.day} ${MONTHS_SHORT[p.month]} ${p.year}`;
}
