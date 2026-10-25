/**
 * The nearest-rank percentile: the smallest sample with at least `p` percent of the
 * samples at or below it. No interpolation, so the answer is always a measured sample.
 *
 * @param samples - The measurements, in any order.
 * @param p - The percentile, above 0 and at most 100.
 * @returns The sample at rank `ceil(p / 100 × n)` of the sorted samples.
 * @throws Error when there are no samples.
 * @throws RangeError when `p` is outside (0, 100].
 */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) {
    throw new Error('No samples to take a percentile of.');
  }
  if (!(p > 0 && p <= 100)) {
    throw new RangeError(`Percentile ${p} is outside (0, 100].`);
  }
  const sorted = samples.toSorted((a, b) => a - b);
  const rank = Math.ceil((p / 100) * sorted.length);
  // The checks above keep the rank within 1..n; the fallback only satisfies indexed access.
  return sorted[rank - 1] ?? Number.NaN;
}
