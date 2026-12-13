export const DAY_NAMES = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/**
 * Convert a Date to local YYYY-MM-DD string.
 */
export function toISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Today's date as YYYY-MM-DD in local time.
 */
export function todayISO(): string {
  return toISODate(new Date());
}

/**
 * Parse a YYYY-MM-DD string into a Date at local midnight.
 */
export function parseISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  // Month is 0-indexed in JS Date
  return new Date(y, (m || 1) - 1, d || 1);
}

/**
 * Add n days to a YYYY-MM-DD string and return the result as YYYY-MM-DD.
 */
export function addDays(iso: string, n: number): string {
  const date = parseISODate(iso);
  date.setDate(date.getDate() + n);
  return toISODate(date);
}

/**
 * Compute b minus a in whole days, DST-safe using Date.UTC.
 */
export function daysBetween(a: string, b: string): number {
  const da = parseISODate(a);
  const db = parseISODate(b);
  // Normalize to UTC midnight
  const utcA = Date.UTC(da.getFullYear(), da.getMonth(), da.getDate());
  const utcB = Date.UTC(db.getFullYear(), db.getMonth(), db.getDate());
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((utcB - utcA) / msPerDay);
}

/**
 * Return the Monday of the ISO week for a YYYY-MM-DD string.
 */
export function mondayOf(iso: string): string {
  const d = parseISODate(iso);
  // JS weekday: 0=Sun, 1=Mon... so Mon=1
  const day = d.getDay();
  const diff = (day === 0 ? -6 : 1) - day; // adjust when day is Sun to previous Mon
  d.setDate(d.getDate() + diff);
  return toISODate(d);
}

/**
 * Return day index where 0=Mon, 6=Sun for a YYYY-MM-DD string.
 */
export function dayIndexMon0(iso: string): number {
  const d = parseISODate(iso);
  const day = d.getDay(); // 0=Sun, 1=Mon...
  return (day + 6) % 7; // shift so Mon=0
}

/**
 * Return an array of 7 YYYY-MM-DD strings starting from the Monday.
 */
export function weekDates(mondayIso: string): string[] {
  const dates: string[] = [];
  for (let i = 0; i < 7; i++) {
    dates.push(addDays(mondayIso, i));
  }
  return dates;
}

/**
 * Calculate age in years from a YYYY-MM-DD DOB to the given date.
 */
export function ageFromDob(dob: string, onIso: string): number {
  const dobDate = parseISODate(dob);
  const onDate = parseISODate(onIso);

  let age = onDate.getFullYear() - dobDate.getFullYear();
  const mDiff = onDate.getMonth() - dobDate.getMonth();
  if (mDiff < 0 || (mDiff === 0 && onDate.getDate() < dobDate.getDate())) {
    age -= 1;
  }
  return age;
}

/**
 * Format a YYYY-MM-DD string as "Mon 3 Feb".
 */
export function formatShort(iso: string): string {
  const d = parseISODate(iso);
  const dayName = DAY_NAMES[(d.getDay() + 6) % 7];
  // Month names short
  const monthNames = [
    'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
  ];
  const monthName = monthNames[d.getMonth()];
  return `${dayName} ${d.getDate()} ${monthName}`;
}
