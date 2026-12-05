const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, minimumFractionDigits: 1 });
const compact = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

export function formatPercent(value: number): string {
  return `${percent.format(value)}%`;
}

export function formatPercentTick(value: number): string {
  return `${compact.format(value)}%`;
}

const byteUnits = ["B", "kB", "MB", "GB", "TB"] as const;

export function formatBytes(value: number): string {
  let unit = 0;
  while (Math.abs(value) >= 1000 && unit < byteUnits.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${compact.format(value)} ${byteUnits[unit]}`;
}

export const timeFormat = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "medium" });

const hourMinute = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });
const monthDay = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });

export function formatTimeTick(date: Date, spanSeconds: number): string {
  return spanSeconds > 2 * 24 * 3600 ? monthDay.format(date) : hourMinute.format(date);
}

const bitUnits = ["b/s", "kb/s", "Mb/s", "Gb/s", "Tb/s"] as const;

export function formatBitRate(value: number): string {
  let unit = 0;
  while (Math.abs(value) >= 1000 && unit < bitUnits.length - 1) {
    value /= 1000;
    unit++;
  }
  return `${compact.format(value)} ${bitUnits[unit]}`;
}

const wholePercent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 0 });

export function formatRatio(value: number): string {
  return wholePercent.format(value);
}

const precise = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });

export function formatGiB(value: number): string {
  return `${(Math.abs(value) < 10 ? precise : compact).format(value)} GiB`;
}

export function formatDuration(seconds: number): string {
  const days = Math.floor(seconds / 86_400);
  const hours = Math.floor((seconds % 86_400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) {
    return `${days}d ${hours}h`;
  }
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}
