/**
 * Local-time date utilities.
 * Never call `new Date('YYYY-MM-DD')` directly because JS parses ISO dates as UTC midnight,
 * causing off-by-one day shifts in western timezones.
 */

export function getLocalDateISO(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateISO(dateISO: string): Date {
  const [y, m, d] = dateISO.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0, 0);
}

export function getDaysAgoISO(daysAgo: number, now: Date = new Date()): string {
  const copy = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo, 12, 0, 0, 0);
  return getLocalDateISO(copy);
}

export function getTimeOfDayGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

export function getStartOfCurrentWeek(now: Date = new Date()): Date {
  // Week starts Monday
  const day = now.getDay(); // 0 = Sun, 1 = Mon ...
  const diffToMonday = day === 0 ? 6 : day - 1;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - diffToMonday, 0, 0, 0, 0);
}

export function isInCurrentWeek(dateISO: string, now: Date = new Date()): boolean {
  const target = parseLocalDateISO(dateISO);
  const start = getStartOfCurrentWeek(now);
  const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 7, 0, 0, 0, 0);
  return target >= start && target < end;
}

export function formatRelativeDay(dateISO: string, now: Date = new Date()): string {
  const todayISO = getLocalDateISO(now);
  if (dateISO === todayISO) return 'Today';

  const yesterdayISO = getDaysAgoISO(1, now);
  if (dateISO === yesterdayISO) return 'Yesterday';

  const parsed = parseLocalDateISO(dateISO);
  const diffDays = Math.round(
    (parseLocalDateISO(todayISO).getTime() - parsed.getTime()) / (1000 * 60 * 60 * 24),
  );

  if (diffDays > 0 && diffDays < 7) {
    return parsed.toLocaleDateString('en-US', { weekday: 'short' });
  }
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function formatDurationCompact(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatVolume(volumeLb: number): string {
  if (volumeLb <= 0) return 'Bodyweight';
  return `${Math.round(volumeLb).toLocaleString('en-US')} lb`;
}
