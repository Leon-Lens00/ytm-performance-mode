import { DEFAULT_SETTINGS, type Settings } from "./domain/settings";

export const STORAGE_KEYS = {
  settings: "ytmPerformanceSettings",
  metrics: "ytmPerformanceMetrics",
  resetEpoch: "ytmPerformanceResetEpoch",
} as const;

export interface RuntimeMetrics {
  mode: Settings["mode"];
  route: string;
  updatedAt: number;
  frameCount: number;
  frameP50: number;
  frameP95: number;
  frameMax: number;
  refreshInterval: number;
  slowFrameRatio: number;
  longTaskCount: number;
  longTaskP95: number;
  longTaskMax: number;
  longAnimationFrameCount: number;
  longAnimationFrameP95: number;
  layoutShift: number;
  rowsOptimized: number;
  observerCallbackP95: number;
  observerCallbackMax: number;
  deniedPlayerWrites: number;
  audioFirstDiagnostic: string;
}

export function emptyMetrics(mode: Settings["mode"] = DEFAULT_SETTINGS.mode): RuntimeMetrics {
  return {
    mode,
    route: "other",
    updatedAt: Date.now(),
    frameCount: 0,
    frameP50: 0,
    frameP95: 0,
    frameMax: 0,
    refreshInterval: 0,
    slowFrameRatio: 0,
    longTaskCount: 0,
    longTaskP95: 0,
    longTaskMax: 0,
    longAnimationFrameCount: 0,
    longAnimationFrameP95: 0,
    layoutShift: 0,
    rowsOptimized: 0,
    observerCallbackP95: 0,
    observerCallbackMax: 0,
    deniedPlayerWrites: 0,
    audioFirstDiagnostic: "disabled-or-waiting",
  };
}
