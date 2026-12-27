import type { Length } from "./model";

export function round2(value: number): number {
  const rounded = (Math.sign(value) * Math.round((Math.abs(value) + Number.EPSILON) * 100)) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}
export function roundedLength(value: Length): Length {
  if (typeof value === "number") return round2(value);
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)$/.exec(value);
  return match ? (`${round2(Number(match[1]))}${match[2]}` as Length) : value;
}

// Use the same rounding direction for positive and negative settings.
export function roundInteger(value: number): number {
  return Math.sign(value) * Math.round(Math.abs(value)) || 0;
}

export function integerLength(value: Length): Length {
  if (typeof value === "number") return roundInteger(value);
  const match = /^(-?(?:\d+(?:\.\d+)?|\.\d+))(px|%)$/.exec(value);
  return match ? (`${roundInteger(Number(match[1]))}${match[2]}` as Length) : value;
}
