// Three-letter month names used everywhere, because Intl writes September as "Sept".
export const shortMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Formats with an en-GB short-month format, keeping its month to three letters. */
export function formatShortMonth(format: Intl.DateTimeFormat, date: Date): string {
  return format.formatToParts(date).map(({ type, value }) => type === 'month' ? value.slice(0, 3) : value).join('');
}
