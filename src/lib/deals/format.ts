export function formatDealAsk(amount: string, currency: string): string {
  const numeric = Number(amount);
  const code = currency.trim().toUpperCase();
  if (!Number.isFinite(numeric)) {
    return `${code} ${amount}`;
  }
  const hasFraction = Math.abs(numeric - Math.trunc(numeric)) > 0.0001;
  const formatted = new Intl.NumberFormat("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: hasFraction ? 2 : 0,
  }).format(numeric);
  return `${code} ${formatted}`;
}

export function formatDealDate(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  }
}
