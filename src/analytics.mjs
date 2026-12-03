const bogotaDateFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Bogota",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function dateInBogota(value) {
  const parts = Object.fromEntries(
    bogotaDateFormatter.formatToParts(new Date(value)).map(({ type, value: part }) => [type, part]),
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftDate(date, days) {
  const shifted = new Date(`${date}T12:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

export function createdAtBounds(from, to) {
  return {
    start: new Date(`${from}T00:00:00-05:00`).toISOString(),
    end: new Date(`${shiftDate(to, 1)}T00:00:00-05:00`).toISOString(),
  };
}

export function dailyCountsForRange(from, to, ideas) {
  const counts = new Map();
  for (const idea of ideas) {
    const day = dateInBogota(idea.created_at);
    counts.set(day, (counts.get(day) ?? 0) + 1);
  }

  const days = [];
  const current = new Date(`${from}T12:00:00Z`);
  const last = new Date(`${to}T12:00:00Z`);
  while (current <= last) {
    const date = current.toISOString().slice(0, 10);
    days.push({ date, count: counts.get(date) ?? 0 });
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return days;
}
