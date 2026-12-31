// Pacific-time helpers for the public page window.
//
// District staff enter the opening and closing times as California wall-clock
// time. The time zone is fixed, so the server and the browser render the same
// text and a `datetime-local` value means the same instant for everyone.

const PACIFIC_TIME_ZONE = 'America/Los_Angeles';
const INPUT_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/;

const partsFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: PACIFIC_TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

const displayFormat = new Intl.DateTimeFormat('en-US', {
  timeZone: PACIFIC_TIME_ZONE,
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  timeZoneName: 'short',
});

interface WallClock {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

function pacificWallClock(instant: Date): WallClock {
  const parts = partsFormat.formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value ?? 0);
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour'),
    minute: read('minute'),
  };
}

function asUtcMillis(clock: WallClock): number {
  return Date.UTC(clock.year, clock.month - 1, clock.day, clock.hour, clock.minute);
}

function pad(value: number, length = 2): string {
  return String(value).padStart(length, '0');
}

/** ISO timestamp to a `datetime-local` value in Pacific time. Empty string when unset or invalid. */
export function isoToPacificInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return '';
  const clock = pacificWallClock(instant);
  return `${pad(clock.year, 4)}-${pad(clock.month)}-${pad(clock.day)}T${pad(clock.hour)}:${pad(clock.minute)}`;
}

/**
 * A `datetime-local` value read as Pacific time, to an ISO timestamp.
 * Returns null for an empty or malformed value. A wall-clock time skipped by
 * the spring daylight-saving change resolves to the hour after it.
 */
export function pacificInputToIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = INPUT_PATTERN.exec(value);
  if (!match) return null;

  const wanted: WallClock = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
    hour: Number(match[4]),
    minute: Number(match[5]),
  };
  const wantedMillis = asUtcMillis(wanted);
  if (Number.isNaN(wantedMillis)) return null;

  // Two passes settle the offset on either side of a daylight-saving change.
  let guess = wantedMillis;
  for (let pass = 0; pass < 2; pass += 1) {
    const offset = asUtcMillis(pacificWallClock(new Date(guess))) - guess;
    guess = wantedMillis - offset;
  }
  return new Date(guess).toISOString();
}

/** "January 15, 2027 at 5:00 PM PST". Null when unset or invalid. */
export function formatPacificDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return null;
  return displayFormat.format(instant);
}
