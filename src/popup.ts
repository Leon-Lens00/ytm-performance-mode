import { normalizeSettings, type PerformanceMode, type Settings } from "./domain/settings";
import { emptyMetrics, STORAGE_KEYS, type RuntimeMetrics } from "./storage";

const modeInputs = [...document.querySelectorAll<HTMLInputElement>("input[name='mode']")];
const audioFirstInput = document.querySelector<HTMLInputElement>("#audio-first");
const thresholdInput = document.querySelector<HTMLInputElement>("#row-threshold");
const resetButton = document.querySelector<HTMLButtonElement>("#reset-metrics");
const statusElement = document.querySelector<HTMLElement>("#status");

function formatMs(value: number): string {
  return `${value.toFixed(value >= 10 ? 1 : 2)} ms`;
}

function setText(id: string, value: string): void {
  const element = document.querySelector<HTMLElement>(`#${id}`);
  if (element) element.textContent = value;
}

function renderMetrics(metrics: RuntimeMetrics): void {
  setText("frame-gaps", `${formatMs(metrics.frameP95)} / ${formatMs(metrics.frameMax)}`);
  setText("slow-ratio", `${(metrics.slowFrameRatio * 100).toFixed(1)}%`);
  setText("refresh", formatMs(metrics.refreshInterval));
  setText("long-work", `${metrics.longTaskCount} / ${formatMs(metrics.longTaskMax)}`);
  setText(
    "loaf",
    `${metrics.longAnimationFrameCount} / ${formatMs(metrics.longAnimationFrameP95)}`,
  );
  setText("layout-shift", metrics.layoutShift.toFixed(4));
  setText("rows", String(metrics.rowsOptimized));
  setText(
    "observer",
    `${formatMs(metrics.observerCallbackP95)} / ${formatMs(metrics.observerCallbackMax)}`,
  );
  setText("denied", String(metrics.deniedPlayerWrites));
  setText("audio-diagnostic", metrics.audioFirstDiagnostic);
  setText("sample-count", `${metrics.frameCount} frames · ${metrics.route}`);
  if (statusElement) {
    statusElement.textContent = metrics.updatedAt
      ? `Actualizado ${new Date(metrics.updatedAt).toLocaleTimeString()}`
      : "Esperando una pestaña visible de YouTube Music";
  }
}

function renderSettings(settings: Settings): void {
  for (const input of modeInputs) input.checked = input.value === settings.mode;
  if (audioFirstInput) audioFirstInput.checked = settings.audioFirst;
  if (thresholdInput) thresholdInput.value = String(settings.rowThreshold);
}

async function readSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.settings);
  return normalizeSettings(stored[STORAGE_KEYS.settings]);
}

async function saveSettings(partial: Partial<Settings>): Promise<void> {
  const current = await readSettings();
  const next = normalizeSettings({ ...current, ...partial });
  await chrome.storage.local.set({ [STORAGE_KEYS.settings]: next });
  renderSettings(next);
}

for (const input of modeInputs) {
  input.addEventListener("change", () => {
    if (input.checked) void saveSettings({ mode: input.value as PerformanceMode });
  });
}

audioFirstInput?.addEventListener("change", () => {
  void saveSettings({ audioFirst: audioFirstInput.checked });
});

thresholdInput?.addEventListener("change", () => {
  void saveSettings({ rowThreshold: thresholdInput.valueAsNumber });
});

resetButton?.addEventListener("click", async () => {
  await chrome.storage.local.set({
    [STORAGE_KEYS.metrics]: emptyMetrics(),
    [STORAGE_KEYS.resetEpoch]: Date.now(),
  });
  renderMetrics(emptyMetrics());
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== "local") return;
  const metrics = changes[STORAGE_KEYS.metrics]?.newValue as RuntimeMetrics | undefined;
  if (metrics) renderMetrics(metrics);
  const nextSettings = changes[STORAGE_KEYS.settings]?.newValue;
  if (nextSettings) renderSettings(normalizeSettings(nextSettings));
});

async function startPopup(): Promise<void> {
  const stored = await chrome.storage.local.get([STORAGE_KEYS.settings, STORAGE_KEYS.metrics]);
  renderSettings(normalizeSettings(stored[STORAGE_KEYS.settings]));
  renderMetrics((stored[STORAGE_KEYS.metrics] as RuntimeMetrics | undefined) ?? emptyMetrics());
}

void startPopup();
