export interface FrameSample {
  delta: number;
  visible: boolean;
}

export interface DistributionSummary {
  count: number;
  p50: number;
  p95: number;
  max: number;
}

export interface FrameSummary extends DistributionSummary {
  refreshInterval: number;
  slowCount: number;
  slowRatio: number;
}

export interface LongWorkSummary extends DistributionSummary {
  total: number;
}

function percentile(sorted: readonly number[], percentileValue: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.max(0, Math.ceil(percentileValue * sorted.length) - 1);
  return sorted[Math.min(index, sorted.length - 1)] ?? 0;
}

function summarize(values: readonly number[]): DistributionSummary {
  const sorted = values
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((left, right) => left - right);
  return {
    count: sorted.length,
    p50: percentile(sorted, 0.5),
    p95: percentile(sorted, 0.95),
    max: sorted.at(-1) ?? 0,
  };
}

export function summarizeFrames(samples: readonly FrameSample[]): FrameSummary {
  const visible = samples
    .filter((sample) => sample.visible && Number.isFinite(sample.delta) && sample.delta > 0)
    .map((sample) => sample.delta);
  const distribution = summarize(visible);
  const refreshInterval = distribution.p50;
  const slowCount = visible.filter((delta) => delta > refreshInterval * 1.5).length;

  return {
    ...distribution,
    refreshInterval,
    slowCount,
    slowRatio: visible.length === 0 ? 0 : slowCount / visible.length,
  };
}

export function summarizeLongWork(durations: readonly number[]): LongWorkSummary {
  const long = durations.filter((duration) => Number.isFinite(duration) && duration >= 50);
  return {
    ...summarize(long),
    total: long.reduce((sum, duration) => sum + duration, 0),
  };
}

export function summarizeDurations(durations: readonly number[]): DistributionSummary {
  return summarize(durations);
}
