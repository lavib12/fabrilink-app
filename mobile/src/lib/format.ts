import i18n from "@/i18n";

const locale = () => (i18n.language === "bn" ? "bn-BD" : "en-BD");

export const toNumber = (v: string | number | null | undefined): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};

export function formatBDT(value: string | number | null | undefined, fractionDigits = 0): string {
  const n = toNumber(value);
  try {
    return new Intl.NumberFormat(locale(), {
      style: "currency",
      currency: "BDT",
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits,
    }).format(n);
  } catch {
    // Some Hermes builds ship without full Intl data.
    return `৳${n.toFixed(fractionDigits)}`;
  }
}

export function formatNumber(value: string | number, maxFractionDigits = 2): string {
  const n = toNumber(value);
  try {
    return new Intl.NumberFormat(locale(), { maximumFractionDigits: maxFractionDigits }).format(n);
  } catch {
    return String(Math.round(n * 100) / 100);
  }
}

export const formatYards = (value: string | number) => `${formatNumber(value, 2)} yd`;

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale(), {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Asia/Dhaka",
    }).format(d);
  } catch {
    return d.toLocaleString();
  }
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat(locale(), { dateStyle: "medium", timeZone: "Asia/Dhaka" }).format(d);
  } catch {
    return d.toDateString();
  }
}

/** "SOLD_OUT" -> "Sold out" */
export const humanize = (code: string) =>
  code
    .toLowerCase()
    .split("_")
    .join(" ")
    .replace(/^\w/, (c) => c.toUpperCase());
