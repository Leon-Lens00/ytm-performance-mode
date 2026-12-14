export type PerformanceMode = "control" | "telemetry-only" | "optimized";

export interface Settings {
  mode: PerformanceMode;
  audioFirst: boolean;
  rowThreshold: number;
}

export const DEFAULT_SETTINGS: Settings = {
  mode: "control",
  audioFirst: false,
  rowThreshold: 80,
};

const MODES = new Set<PerformanceMode>(["control", "telemetry-only", "optimized"]);

export function normalizeSettings(value: unknown): Settings {
  const candidate = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const rawThreshold = typeof candidate.rowThreshold === "number" ? candidate.rowThreshold : 80;
  return {
    mode:
      typeof candidate.mode === "string" && MODES.has(candidate.mode as PerformanceMode)
        ? (candidate.mode as PerformanceMode)
        : DEFAULT_SETTINGS.mode,
    audioFirst:
      typeof candidate.audioFirst === "boolean" ? candidate.audioFirst : DEFAULT_SETTINGS.audioFirst,
    rowThreshold: Math.round(Math.min(500, Math.max(40, rawThreshold))),
  };
}
