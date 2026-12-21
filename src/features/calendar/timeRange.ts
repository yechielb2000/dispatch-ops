const minutesAfterMidnight = (time: string) => {
  const match = /^(?:([01]\d|2[0-3])):([0-5]\d)$/.exec(time);
  if (!match) throw new Error('יש להזין שעות תקינות');
  return Number(match[1]) * 60 + Number(match[2]);
};

export const durationBetweenTimes = (startTime: string, endTime: string) => {
  const start = minutesAfterMidnight(startTime);
  const end = minutesAfterMidnight(endTime);
  return (end - start + 1440) % 1440 || 1440;
};
