export interface RunMetrics {
  slowFrameRatio: number;
  observerP95: number;
  layoutShift: number;
}

export interface RunBudgets {
  maxSlowFrameRatio: number;
  maxObserverP95: number;
  maxLayoutShiftRegression: number;
}

export interface RunComparison {
  passed: boolean;
  slowFrameImprovement: number;
  failures: string[];
}

export function compareRuns(
  control: RunMetrics,
  optimized: RunMetrics,
  budgets: RunBudgets,
): RunComparison {
  const failures: string[] = [];
  if (optimized.slowFrameRatio > budgets.maxSlowFrameRatio) failures.push("slow-frame-ratio");
  if (optimized.observerP95 > budgets.maxObserverP95) failures.push("observer-p95");
  if (optimized.layoutShift - control.layoutShift > budgets.maxLayoutShiftRegression) {
    failures.push("layout-shift-regression");
  }

  return {
    passed: failures.length === 0,
    slowFrameImprovement:
      control.slowFrameRatio === 0
        ? 0
        : (control.slowFrameRatio - optimized.slowFrameRatio) / control.slowFrameRatio,
    failures,
  };
}
