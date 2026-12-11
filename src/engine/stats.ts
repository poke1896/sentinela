/**
 * Running mean / variance in O(1) memory (Welford's online algorithm).
 * Numerically stable: no sum-of-squares that overflows or loses precision.
 */
export class RunningStats {
  count = 0
  mean = 0
  private m2 = 0
  max = 0

  push(x: number): void {
    this.count += 1
    const delta = x - this.mean
    this.mean += delta / this.count
    this.m2 += delta * (x - this.mean)
    if (x > this.max) this.max = x
  }

  get variance(): number {
    return this.count > 1 ? this.m2 / (this.count - 1) : 0
  }

  get stddev(): number {
    return Math.sqrt(this.variance)
  }

  /** Standard score of x against the history; 0 when there is not enough spread to judge. */
  zScore(x: number): number {
    const sd = this.stddev
    return sd > 0 ? (x - this.mean) / sd : 0
  }
}
