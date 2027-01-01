import { Currency } from "@/types/mmf";

export function formatCurrency(amount: number, currency: Currency, compact = false): string {
  const prefix = currency === "HKD" ? "HK$" : "$";
  const sign = amount < 0 ? "-" : "";
  const abs = Math.abs(amount);

  if (compact) {
    if (abs >= 1_000_000_000) {
      return `${sign}${prefix}${(abs / 1_000_000_000).toFixed(2)}B`;
    }
    if (abs >= 1_000_000) {
      return `${sign}${prefix}${(abs / 1_000_000).toFixed(2)}M`;
    }
    if (abs >= 1_000) {
      return `${sign}${prefix}${(abs / 1_000).toFixed(0)}K`;
    }
  }

  return `${sign}${prefix}${abs.toLocaleString("en-US", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })}`;
}

export function formatPct(val: number, decimals = 2): string {
  return `${val.toFixed(decimals)}%`;
}

export function formatDays(val: number, decimals = 1): string {
  return `${val.toFixed(decimals)}d`;
}

export function formatBps(bps: number): string {
  const sign = bps > 0 ? "+" : "";
  return `${sign}${bps.toFixed(2)} bps`;
}
