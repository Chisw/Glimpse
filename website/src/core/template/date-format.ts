export const dateFormats = [
  "YYYY-MM-DD",
  "YYYY/MM/DD",
  "YYYY-MM-DD HH:mm",
  "YYYY-MM-DD HH:mm:ss",
  "HH:mm",
  "HH:mm:ss",
] as const;
export type DateFormat = (typeof dateFormats)[number];
export type DateDisplay = {
  format: DateFormat;
  timeZone?: string;
  input: "iso" | "seconds" | "milliseconds";
};
export function validTimeZone(value: string) {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value || undefined });
    return true;
  } catch {
    return false;
  }
}
export function formatDateValue(value: unknown, display: DateDisplay): string {
  if (value === null || value === undefined || value === "") return "—";
  let date: Date;
  if (display.input === "iso") {
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}(?:T.*(?:Z|[+-]\d{2}:?\d{2}))?$/.test(value)
    )
      return "无效日期";
    const calendar = /^(\d{4})-(\d{2})-(\d{2})/.exec(value)!;
    const [year, month, day] = calendar.slice(1).map(Number);
    const check = new Date(0);
    check.setUTCFullYear(year, month - 1, day);
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    )
      return "无效日期";
    date = new Date(value);
  } else {
    const numeric =
      typeof value === "number"
        ? value
        : typeof value === "string" && value.trim() !== ""
          ? Number(value)
          : NaN;
    date = new Date(numeric * (display.input === "seconds" ? 1000 : 1));
  }
  if (!Number.isFinite(date.getTime()) || !validTimeZone(display.timeZone ?? "")) return "无效日期";
  const parts = new Intl.DateTimeFormat("en-GB-u-nu-latn", {
    timeZone: display.timeZone || undefined,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const tokens: Record<string, Intl.DateTimeFormatPartTypes> = {
    YYYY: "year",
    MM: "month",
    DD: "day",
    HH: "hour",
    mm: "minute",
    ss: "second",
  };
  return display.format.replace(
    /YYYY|MM|DD|HH|mm|ss/g,
    (token) => parts.find((part) => part.type === tokens[token])?.value ?? "",
  );
}
