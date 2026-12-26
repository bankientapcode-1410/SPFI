/** Ô số để trống là "chưa nhập", không phải 0. */
export const parseNumberInput = (raw: string): number | undefined =>
  raw === '' ? undefined : Number(raw);

export const isIntegerBetween = (value: number | undefined, min: number, max = Infinity): boolean =>
  Number.isInteger(value) && value! >= min && value! <= max;
