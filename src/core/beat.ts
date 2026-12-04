/** Exact rational beats. JSON stores a canonical integer or numerator/denominator. */
export type Beat = string;
function gcd(a: bigint, b: bigint): bigint {
  a = a < 0n ? -a : a;
  while (b) [a, b] = [b, a % b];
  return a || 1n;
}
function parts(s: Beat): [bigint, bigint] {
  if (s.includes('/')) {
    const [a, b] = s.split('/');
    return [BigInt(a), BigInt(b)];
  }
  return [BigInt(s), 1n];
}
export function fraction(n: bigint, d = 1n): Beat {
  if (!d) throw new Error('Invalid beat');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const g = gcd(n, d);
  n /= g;
  d /= g;
  return d === 1n ? String(n) : `${n}/${d}`;
}
export function beat(value: string | number): Beat {
  const s = String(value).trim();
  if (s.length > 128) throw new Error('Invalid beat');
  if (/^-?\d+\/\d+$/.test(s)) {
    const [n, d] = parts(s);
    return fraction(n, d);
  }
  const m = s.match(/^([+-]?)(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/);
  if (!m || !(m[2] || m[3]) || !Number.isFinite(Number(s))) throw new Error('Invalid beat');
  const exponent = Number(m[4] || 0) - (m[3]?.length || 0);
  if (Math.abs(exponent) > 100) throw new Error('Invalid beat');
  let n = BigInt((m[2] || '0') + (m[3] || '')) * (m[1] === '-' ? -1n : 1n);
  return exponent >= 0
    ? fraction(n * 10n ** BigInt(exponent))
    : fraction(n, 10n ** BigInt(-exponent));
}
export function add(a: Beat, b: Beat): Beat {
  const [n, d] = parts(a),
    [m, e] = parts(b);
  return fraction(n * e + m * d, d * e);
}
export function sub(a: Beat, b: Beat): Beat {
  const [n, d] = parts(a),
    [m, e] = parts(b);
  return fraction(n * e - m * d, d * e);
}
export function compare(a: Beat, b: Beat): number {
  const [n, d] = parts(a),
    [m, e] = parts(b);
  const v = n * e - m * d;
  return v < 0n ? -1 : v > 0n ? 1 : 0;
}
export function numeric(a: Beat): number {
  const [n, d] = parts(a);
  return Number(n) / Number(d);
}
export function snap(n: number, division: number): Beat {
  return fraction(BigInt(Math.round(n * division)), BigInt(division));
}
/** Keep the editing grid fine while limiting visible subdivisions to eight. */
export function visibleDivision(division: number): number {
  return [8, 6, 4, 3, 2, 1].find((d) => division % d === 0)!;
}
/** Display the fractional part of a beat without reducing the grid denominator. */
export function gridFraction(at: Beat, division: number): string {
  const [n, d] = parts(at),
    grid = BigInt(division),
    denominator = (d * grid) / gcd(d, grid);
  return `${(((n % d) + d) % d) * (denominator / d)}/${denominator}`;
}
/** Snap either the grabbed note's destination or just the movement increment. */
export function dragDelta(anchor: Beat, offset: number, division: number, autoSnap: boolean): Beat {
  return autoSnap ? sub(snap(numeric(anchor) + offset, division), anchor) : snap(offset, division);
}
/** Game text uses decimals; preserve terminating fractions, approximate others to 15 places. */
export function decimal(a: Beat): string {
  let [n, d] = parts(a);
  const sign = n < 0n ? '-' : '';
  if (n < 0n) n = -n;
  let remaining = d;
  while (remaining % 2n === 0n) remaining /= 2n;
  while (remaining % 5n === 0n) remaining /= 5n;
  const limit = remaining === 1n ? 100 : 15;
  let out = String(n / d),
    r = n % d;
  if (r) {
    out += '.';
    for (let i = 0; i < limit && r; i++) {
      r *= 10n;
      out += String(r / d);
      r %= d;
    }
  }
  return sign + out;
}
