export interface RowCandidate {
  id: string;
  height: number;
  protected: boolean;
  interactive: boolean;
}

export interface ContainmentPlan {
  enabled: boolean;
  rowIds: string[];
  intrinsicBlockSize: number;
  deniedProtected: number;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle];
  if (upper === undefined) return Number.NaN;
  if (sorted.length % 2 === 1) return upper;
  const lower = sorted[middle - 1];
  return lower === undefined ? upper : (lower + upper) / 2;
}

export function medianIntrinsicSize(heights: readonly number[], fallback: number): number {
  const plausible = heights.filter(
    (height) => Number.isFinite(height) && height >= 24 && height <= 160,
  );
  if (plausible.length === 0) return fallback;

  const center = median(plausible);
  const deviation = median(plausible.map((height) => Math.abs(height - center)));
  const tolerance = Math.max(12, Number.isFinite(deviation) ? deviation * 3 : 12);
  const filtered = plausible.filter((height) => Math.abs(height - center) <= tolerance);
  const result = median(filtered);
  return Number.isFinite(result) ? Math.round(result) : fallback;
}

export function planContainment(
  rows: readonly RowCandidate[],
  threshold: number,
  fallback: number,
): ContainmentPlan {
  const deniedProtected = rows.filter((row) => row.protected).length;
  const safe = rows.filter((row) => !row.protected && !row.interactive);
  const enabled = rows.length >= threshold;

  return {
    enabled,
    rowIds: enabled ? safe.map((row) => row.id) : [],
    intrinsicBlockSize: medianIntrinsicSize(safe.map((row) => row.height), fallback),
    deniedProtected,
  };
}
