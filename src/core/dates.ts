// src/core/dates.ts
const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january','february','march','april','may','june','july','august','september','october','november','december'];

export function resolveDate(raw: string | null, anchorDate: string | null): string | null {
  if (!raw) return null;
  const anchor = anchorDate ? new Date(anchorDate + 'T00:00:00') : new Date();
  const trimmed = raw.trim().toLowerCase();

  // ISO date passthrough
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // "March 20" or "March 20th"
  const monthDayMatch = trimmed.match(/^(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})(st|nd|rd|th)?$/);
  if (monthDayMatch) {
    const month = MONTHS.indexOf(monthDayMatch[1]);
    const day = parseInt(monthDayMatch[2]);
    const d = new Date(anchor.getFullYear(), month, day);
    return formatDate(d);
  }

  // "tomorrow"
  if (trimmed === 'tomorrow') {
    const d = new Date(anchor);
    d.setDate(d.getDate() + 1);
    return formatDate(d);
  }

  // "end of week"
  if (trimmed === 'end of week') {
    return formatDate(getNextDayOfWeek(anchor, 5)); // Friday
  }

  // "next week"
  if (trimmed === 'next week') {
    return formatDate(getNextDayOfWeek(anchor, 1, true)); // Next Monday
  }

  // "by Friday" / "before Friday"
  const dayMatch = trimmed.match(/^(?:by|before)\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)$/);
  if (dayMatch) {
    const targetDay = DAYS.indexOf(dayMatch[1]);
    return formatDate(getNextDayOfWeek(anchor, targetDay));
  }

  return null;
}

function getNextDayOfWeek(from: Date, dayIndex: number, forceNext = false): Date {
  const d = new Date(from);
  const currentDay = d.getDay();
  let diff = dayIndex - currentDay;
  if (diff <= 0 || forceNext) diff += 7;
  d.setDate(d.getDate() + diff);
  return d;
}

function formatDate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
