/** UTC midnight of a YYYY-MM-DD date, in Unix seconds. */
const unix = (day: string) => Math.floor(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1, +day.slice(8, 10)) / 1000);

/**
 * Yahoo Finance's price-history page for one symbol, opened on the same date range the app used, so users can
 * check the figures themselves (the app's prices are Yahoo's dividend- and split-adjusted closes, i.e. "Adj Close").
 */
export function yahooHistoryUrl(ticker: string, firstDay: string, lastDay: string): string {
  return `https://finance.yahoo.com/quote/${encodeURIComponent(ticker)}/history/?period1=${unix(firstDay)}&period2=${unix(lastDay) + 86400}`;
}
