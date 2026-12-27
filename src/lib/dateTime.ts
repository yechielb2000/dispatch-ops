const jerusalemDateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Jerusalem',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const numericParts = (date: Date) =>
  Object.fromEntries(
    jerusalemDateTimeFormatter
      .formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, Number(part.value)]),
  );

export const parseJerusalemDateTime = (dateText: string, timeText: string): Date | null => {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateText);
  const timeMatch = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(timeText);
  if (!dateMatch || !timeMatch) return null;

  const [, yearText, monthText, dayText] = dateMatch;
  const [, hourText, minuteText] = timeMatch;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const desiredLocalAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const dateCheck = new Date(desiredLocalAsUtc);
  if (
    dateCheck.getUTCFullYear() !== year ||
    dateCheck.getUTCMonth() !== month - 1 ||
    dateCheck.getUTCDate() !== day
  )
    return null;

  let timestamp = desiredLocalAsUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const parts = numericParts(new Date(timestamp));
    const representedLocalAsUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
    );
    const adjustment = desiredLocalAsUtc - representedLocalAsUtc;
    timestamp += adjustment;
    if (adjustment === 0) return new Date(timestamp);
  }
  return null;
};

export const jerusalemDateTimeFields = (date: Date) => {
  const parts = numericParts(date);
  const pad = (value: number) => String(value).padStart(2, '0');
  return {
    date: `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`,
    time: `${pad(parts.hour)}:${pad(parts.minute)}`,
  };
};
