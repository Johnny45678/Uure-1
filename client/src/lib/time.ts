/**
 * Timezone utility for consistent UK time (BST/GMT) handling
 * Automatically switches between GMT and BST based on official UK rules
 */

const UK_TIMEZONE = 'Europe/London';
const UK_LOCALE = 'en-GB';
const DATE_LOCALE = 'en-CA'; // Gives YYYY-MM-DD format consistently

/**
 * Format a date/time for display in UK timezone
 */
export function formatDateTimeTZ(date: Date | string, options?: Intl.DateTimeFormatOptions): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const defaultOptions: Intl.DateTimeFormatOptions = {
    timeZone: UK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    ...options
  };
  
  return new Intl.DateTimeFormat(UK_LOCALE, defaultOptions).format(d);
}

/**
 * Format time only (HH:MM:SS) in UK timezone
 */
export function formatTimeTZ(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(UK_LOCALE, {
    timeZone: UK_TIMEZONE,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).format(d);
}

/**
 * Get date key (YYYY-MM-DD) in UK timezone for filtering/bucketing
 */
export function dateKeyTZ(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    timeZone: UK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

/**
 * Get hour (0-23) in UK timezone
 */
export function hourInTZ(date: Date | string): number {
  const d = typeof date === 'string' ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat(UK_LOCALE, {
    timeZone: UK_TIMEZONE,
    hour: 'numeric',
    hour12: false
  }).formatToParts(d);
  
  const hourPart = parts.find(part => part.type === 'hour');
  return hourPart ? parseInt(hourPart.value, 10) : 0;
}

/**
 * Get day of week (0-6, Sunday=0) in UK timezone
 */
export function weekdayInTZ(date: Date | string): number {
  const dayName = dayNameInTZ(date);
  const dayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return dayNames.indexOf(dayName);
}

/**
 * Get day name in UK timezone
 */
export function dayNameInTZ(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(UK_LOCALE, {
    timeZone: UK_TIMEZONE,
    weekday: 'long'
  }).format(d);
}

/**
 * Generate array of date keys for the last N days in UK timezone
 * DST-safe by anchoring to UK calendar days rather than fixed 24h intervals
 */
export function getLastNDaysKeysTZ(days: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  let currentDateKey = dateKeyTZ(now);
  
  for (let i = 0; i < days; i++) {
    keys.unshift(currentDateKey);
    
    // Move to previous day by constructing date from key and subtracting 1 day
    if (i < days - 1) {
      const currentDate = new Date(currentDateKey + 'T12:00:00.000Z'); // Use noon to avoid DST issues
      const previousDate = new Date(currentDate.getTime() - 24 * 60 * 60 * 1000);
      currentDateKey = dateKeyTZ(previousDate);
    }
  }
  
  return keys;
}

/**
 * Check if a date matches a given date key in UK timezone
 */
export function matchesDateKeyTZ(date: Date | string, dateKey: string): boolean {
  return dateKeyTZ(date) === dateKey;
}

/**
 * Get date-hour key (YYYY-MM-DD HH) in UK timezone for hour-based bucketing
 */
export function dateHourKeyTZ(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  return new Intl.DateTimeFormat(DATE_LOCALE, {
    timeZone: UK_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    hour12: false
  }).format(d).replace(' ', ' ');
}

/**
 * Get UK week start key (YYYY-MM-DD) for the Monday of the given date
 */
export function ukWeekStartKey(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  
  // Get day of week in UK timezone (0=Sunday, 1=Monday, etc.)
  const ukDay = weekdayInTZ(d);
  
  // Calculate days to subtract to get to Monday (1)
  const daysToMonday = ukDay === 0 ? 6 : ukDay - 1;
  
  // Get Monday's date in UK timezone
  const mondayDate = new Date(d.getTime() - daysToMonday * 24 * 60 * 60 * 1000);
  return dateKeyTZ(mondayDate);
}

/**
 * Generate array of UK hour keys for the last 24 hours
 */
export function getLast24HourKeysTZ(): string[] {
  const keys: string[] = [];
  const now = new Date();
  
  for (let i = 23; i >= 0; i--) {
    const hourDate = new Date(now.getTime() - i * 60 * 60 * 1000);
    keys.push(dateHourKeyTZ(hourDate));
  }
  
  return keys;
}

/**
 * Generate array of UK week start keys for the last N weeks
 */
export function getLastNWeekStartKeysTZ(weeks: number): string[] {
  const keys: string[] = [];
  const now = new Date();
  
  for (let i = weeks - 1; i >= 0; i--) {
    const weekDate = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000);
    keys.push(ukWeekStartKey(weekDate));
  }
  
  return Array.from(new Set(keys)).sort(); // Remove duplicates and sort
}

/**
 * Format date for display with timezone indicator
 */
export function formatDateWithTZ(date: Date | string): string {
  const d = typeof date === 'string' ? new Date(date) : date;
  const formatted = formatDateTimeTZ(d);
  
  // Check if we're in BST or GMT
  const formatter = new Intl.DateTimeFormat(UK_LOCALE, {
    timeZone: UK_TIMEZONE,
    timeZoneName: 'short'
  });
  
  const parts = formatter.formatToParts(d);
  const tzName = parts.find(part => part.type === 'timeZoneName')?.value || 'GMT';
  
  return `${formatted} ${tzName}`;
}