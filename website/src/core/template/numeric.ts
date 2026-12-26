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
