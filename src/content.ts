import {
  audioFirstInitialState,
  isProtected,
  normalizeSettings,
  planContainment,
  reduceAudioFirst,
  reduceMutations,
  reduceRouteState,
  summarizeDurations,
  summarizeFrames,
  summarizeLongWork,
  type AudioFirstState,
  type FrameSample,
  type RouteEvent,
  type RouteState,
  type Settings,
} from "./domain/index";
import { emptyMetrics, STORAGE_KEYS, type RuntimeMetrics } from "./storage";

const LIST_SELECTOR = "ytmusic-playlist-shelf-renderer > #contents";
const ROW_TAG = "ytmusic-responsive-list-item-renderer";
const OWN_LIST_CLASS = "ytm-pm-list";
const OWN_ROW_CLASS = "ytm-pm-row";
const OWN_EFFECTS_CLASS = "ytm-pm-effects";
const OWN_SIZE_PROPERTY = "--ytm-pm-intrinsic-size";
const FALLBACK_ROW_HEIGHT = 56;
const DISCOVERY_TIMEOUT_MS = 10_000;
const AUDIO_CONFIRM_TIMEOUT_MS = 5_000;
const SAMPLE_LIMIT = 900;

let settings: Settings = normalizeSettings(undefined);
let routeState: RouteState | undefined;
let discoveryObserver: MutationObserver | null = null;
let listObserver: MutationObserver | null = null;
let discoveryTimer = 0;
let readFrame = 0;
let writeFrame = 0;
let routeRoot: Element | null = null;
let modifiedRoot: HTMLElement | null = null;
const modifiedRows = new Set<HTMLElement>();
const rowIds = new WeakMap<Element, string>();
let nextRowId = 1;
let rowsOptimized = 0;
let deniedPlayerWrites = 0;

const frameSamples: FrameSample[] = [];
const longTaskDurations: number[] = [];
const longAnimationFrameDurations: number[] = [];
const callbackDurations: number[] = [];
let cumulativeLayoutShift = 0;
let lastFrameTime: number | null = null;
let previousFrameVisible = false;
let audioState: AudioFirstState = audioFirstInitialState;
let audioTimer = 0;

function capPush<T>(target: T[], value: T): void {
  target.push(value);
  if (target.length > SAMPLE_LIMIT) target.splice(0, target.length - SAMPLE_LIMIT);
}

function visible(): boolean {
  return document.visibilityState === "visible";
}

function recordCallback(start: number): void {
  if (visible()) capPush(callbackDurations, performance.now() - start);
}

function frameLoop(timestamp: number): void {
  const nowVisible = visible();
  if (lastFrameTime !== null && nowVisible && previousFrameVisible) {
    capPush(frameSamples, { delta: timestamp - lastFrameTime, visible: true });
  }
  lastFrameTime = timestamp;
  previousFrameVisible = nowVisible;
  requestAnimationFrame(frameLoop);
}

function observePerformanceEntry(type: string, consume: (entry: PerformanceEntry) => void): void {
  if (!PerformanceObserver.supportedEntryTypes?.includes(type)) return;
  try {
    const observer = new PerformanceObserver((list) => {
      const start = performance.now();
      if (visible()) {
        for (const entry of list.getEntries()) consume(entry);
      }
      recordCallback(start);
    });
    observer.observe({ type, buffered: true });
  } catch {
    // Unsupported observer options must never affect playback or navigation.
  }
}

function startTelemetry(): void {
  document.addEventListener("visibilitychange", () => {
    lastFrameTime = null;
    previousFrameVisible = false;
  });
  requestAnimationFrame(frameLoop);
  observePerformanceEntry("longtask", (entry) => capPush(longTaskDurations, entry.duration));
  observePerformanceEntry("long-animation-frame", (entry) =>
    capPush(longAnimationFrameDurations, entry.duration),
  );
  observePerformanceEntry("layout-shift", (entry) => {
    const shift = entry as PerformanceEntry & { value?: number; hadRecentInput?: boolean };
    if (!shift.hadRecentInput && typeof shift.value === "number") cumulativeLayoutShift += shift.value;
  });
}

function currentMetrics(): RuntimeMetrics {
  const frames = summarizeFrames(frameSamples);
  const longTasks = summarizeLongWork(longTaskDurations);
  const longAnimationFrames = summarizeLongWork(longAnimationFrameDurations);
  const callbacks = summarizeDurations(callbackDurations);
  return {
    ...emptyMetrics(settings.mode),
    mode: settings.mode,
    route: routeState?.route.kind ?? "other",
    updatedAt: Date.now(),
    frameCount: frames.count,
    frameP50: frames.p50,
    frameP95: frames.p95,
    frameMax: frames.max,
    refreshInterval: frames.refreshInterval,
    slowFrameRatio: frames.slowRatio,
    longTaskCount: longTasks.count,
    longTaskP95: longTasks.p95,
    longTaskMax: longTasks.max,
    longAnimationFrameCount: longAnimationFrames.count,
    longAnimationFrameP95: longAnimationFrames.p95,
    layoutShift: cumulativeLayoutShift,
    rowsOptimized,
    observerCallbackP95: callbacks.p95,
    observerCallbackMax: callbacks.max,
    deniedPlayerWrites,
    audioFirstDiagnostic: audioState.diagnostic,
  };
}

function resetTelemetry(): void {
  frameSamples.length = 0;
  longTaskDurations.length = 0;
  longAnimationFrameDurations.length = 0;
  callbackDurations.length = 0;
  cumulativeLayoutShift = 0;
  deniedPlayerWrites = 0;
  lastFrameTime = null;
  previousFrameVisible = false;
}

function rowId(row: Element): string {
  const existing = rowIds.get(row);
  if (existing) return existing;
  const created = `row-${nextRowId++}`;
  rowIds.set(row, created);
  return created;
}

function hasInteractiveState(row: HTMLElement): boolean {
  try {
    if (
      row.matches(":focus, :focus-within, :active, [aria-selected='true'], [selected], [active]") ||
      row.matches("[draggable='true'], [dragging]") ||
      row.querySelector(
        "[role='menu'], ytmusic-menu-popup-renderer, tp-yt-iron-dropdown[opened], [aria-expanded='true'], [dragging]",
      )
    ) {
      return true;
    }

    const style = getComputedStyle(row);
    if (style.position === "sticky" || style.position === "fixed") return true;
    if (
      (style.overflowY === "auto" || style.overflowY === "scroll") &&
      row.scrollHeight > row.clientHeight
    ) {
      return true;
    }

    return row.getAnimations({ subtree: true }).some(
      (animation) => animation.playState === "running" || animation.pending,
    );
  } catch {
    return true;
  }
}

function safeRemoveRowClass(row: HTMLElement): void {
  if (isProtected(row)) {
    deniedPlayerWrites += 1;
    return;
  }
  row.classList.remove(OWN_ROW_CLASS);
  modifiedRows.delete(row);
}

function cleanupExact(): void {
  cancelAnimationFrame(readFrame);
  cancelAnimationFrame(writeFrame);
  readFrame = 0;
  writeFrame = 0;

  for (const row of [...modifiedRows]) safeRemoveRowClass(row);
  if (modifiedRoot) {
    if (isProtected(modifiedRoot)) {
      deniedPlayerWrites += 1;
    } else {
      modifiedRoot.classList.remove(OWN_LIST_CLASS, OWN_EFFECTS_CLASS);
      modifiedRoot.style.removeProperty(OWN_SIZE_PROPERTY);
      modifiedRoot = null;
    }
  }
  rowsOptimized = modifiedRows.size;
}

function stopRouteObservers(): void {
  discoveryObserver?.disconnect();
  listObserver?.disconnect();
  discoveryObserver = null;
  listObserver = null;
  clearTimeout(discoveryTimer);
  discoveryTimer = 0;
  routeRoot = null;
}

function applyPlan(
  generation: number,
  root: HTMLElement,
  rowsById: Map<string, HTMLElement>,
  plan: ReturnType<typeof planContainment>,
): void {
  if (generation !== routeState?.generation || settings.mode !== "optimized" || !root.isConnected) {
    return;
  }
  if (isProtected(root)) {
    deniedPlayerWrites += 1;
    return;
  }

  if (!plan.enabled) {
    cleanupExact();
    return;
  }

  root.classList.add(OWN_LIST_CLASS, OWN_EFFECTS_CLASS);
  root.style.setProperty(OWN_SIZE_PROPERTY, `${plan.intrinsicBlockSize}px`);
  modifiedRoot = root;

  const desired = new Set(
    plan.rowIds
      .map((id) => rowsById.get(id))
      .filter((row): row is HTMLElement => Boolean(row)),
  );
  for (const row of [...modifiedRows]) {
    if (!desired.has(row)) safeRemoveRowClass(row);
  }
  for (const row of desired) {
    if (isProtected(row)) {
      deniedPlayerWrites += 1;
      continue;
    }
    row.classList.add(OWN_ROW_CLASS);
    modifiedRows.add(row);
  }
  rowsOptimized = modifiedRows.size;
}

function scheduleListPass(generation: number): void {
  if (readFrame || generation !== routeState?.generation) return;
  readFrame = requestAnimationFrame(() => {
    readFrame = 0;
    const start = performance.now();
    const root = routeRoot;
    if (!root?.isConnected) {
      recordCallback(start);
      startDiscovery(generation);
      return;
    }

    const directRows = [...root.children].filter(
      (child): child is HTMLElement => child.localName === ROW_TAG,
    );
    const rowsById = new Map<string, HTMLElement>();
    const candidates = directRows.map((row) => {
      const id = rowId(row);
      rowsById.set(id, row);
      const protectedRow = isProtected(row);
      return {
        id,
        height: row.getBoundingClientRect().height,
        protected: protectedRow,
        interactive: protectedRow || hasInteractiveState(row),
      };
    });
    const plan = planContainment(candidates, settings.rowThreshold, FALLBACK_ROW_HEIGHT);
    recordCallback(start);

    if (settings.mode === "telemetry-only") return;
    writeFrame = requestAnimationFrame(() => {
      writeFrame = 0;
      const writeStart = performance.now();
      applyPlan(generation, root as HTMLElement, rowsById, plan);
      recordCallback(writeStart);
    });
  });
}

function attachListObserver(root: Element, generation: number): void {
  routeRoot = root;
  listObserver?.disconnect();
  listObserver = new MutationObserver((records) => {
    const start = performance.now();
    const summaries = records.map((record) => ({
      addedRowIds: [...record.addedNodes]
        .filter((node): node is Element => node instanceof Element && node.localName === ROW_TAG)
        .map(rowId),
      rootRemoved: !root.isConnected,
    }));
    const reduced = reduceMutations(summaries);
    recordCallback(start);
    if (reduced.rediscover) startDiscovery(generation);
    else if (reduced.rowIds.length > 0 || records.length > 0) scheduleListPass(generation);
  });
  listObserver.observe(root, { childList: true, subtree: false });
  scheduleListPass(generation);
}

function startDiscovery(generation: number): void {
  stopRouteObservers();
  if (
    generation !== routeState?.generation ||
    !routeState.route.eligible ||
    settings.mode === "control"
  ) {
    return;
  }

  const discover = (): boolean => {
    if (generation !== routeState?.generation) return true;
    const root = document.querySelector(LIST_SELECTOR);
    if (!root) return false;
    discoveryObserver?.disconnect();
    discoveryObserver = null;
    clearTimeout(discoveryTimer);
    attachListObserver(root, generation);
    return true;
  };

  if (discover()) return;
  discoveryObserver = new MutationObserver(() => {
    const start = performance.now();
    discover();
    recordCallback(start);
  });
  discoveryObserver.observe(document.documentElement, { childList: true, subtree: true });
  discoveryTimer = window.setTimeout(() => {
    discoveryObserver?.disconnect();
    discoveryObserver = null;
  }, DISCOVERY_TIMEOUT_MS);
}

function handleRoute(event: RouteEvent): void {
  const next = reduceRouteState(routeState, event);
  if (next === routeState) return;
  routeState = next;
  stopRouteObservers();
  cleanupExact();
  if (next.route.eligible && settings.mode !== "control") startDiscovery(next.generation);
  evaluateTrack();
}

function routeSignal(reason: RouteEvent["reason"]): void {
  queueMicrotask(() => handleRoute({ url: location.href, reason }));
}

function setupRouteSignals(): void {
  document.addEventListener("yt-navigate-start", () => routeSignal("yt-navigate-start"));
  document.addEventListener("yt-navigate-finish", () => routeSignal("yt-navigate-finish"));
  window.addEventListener("popstate", () => routeSignal("popstate"));

  const informativeNavigation = (
    window as Window & { navigation?: EventTarget }
  ).navigation;
  informativeNavigation?.addEventListener("navigate", () => routeSignal("navigation-api"));
}

function trackToken(): string | null {
  const bar = document.querySelector("ytmusic-player-bar");
  if (!bar) return null;
  const title = bar.querySelector(".title")?.textContent?.trim() ?? "";
  const href = bar.querySelector<HTMLAnchorElement>(".title a[href]")?.href ?? "";
  const byline = bar.querySelector(".byline")?.textContent?.trim() ?? "";
  const token = `${href}|${title}|${byline}`;
  return token.replaceAll("|", "").trim() ? token : null;
}

interface AudioChoice {
  element: HTMLElement;
  selected: boolean;
}

function findAudioChoice(): AudioChoice | null {
  const toggle = document.querySelector("ytmusic-av-toggle");
  if (!toggle || isProtected(toggle)) {
    if (toggle) deniedPlayerWrites += 1;
    return null;
  }

  const choices = toggle.querySelectorAll<HTMLElement>(
    "button, [role='tab'], tp-yt-paper-tab",
  );
  for (const choice of choices) {
    const label = `${choice.getAttribute("aria-label") ?? ""} ${choice.textContent ?? ""}`.trim();
    if (!/(^|\s)(song|audio|canci[oó]n|m[uú]sica)(\s|$)/i.test(label)) continue;
    return {
      element: choice,
      selected:
        choice.getAttribute("aria-selected") === "true" ||
        choice.getAttribute("aria-pressed") === "true" ||
        choice.hasAttribute("selected"),
    };
  }
  return null;
}

function evaluateTrack(): void {
  const token = trackToken();
  if (!token) return;
  audioState = reduceAudioFirst(audioState, { type: "track", token }).state;
  if (!settings.audioFirst || settings.mode !== "optimized" || audioState.attempted) return;

  const choice = findAudioChoice();
  if (!choice) {
    audioState = reduceAudioFirst(audioState, {
      type: "unavailable",
      diagnostic: "audio-toggle-unavailable-or-protected",
    }).state;
    return;
  }
  if (choice.selected) {
    audioState = {
      ...audioState,
      attempted: true,
      status: "confirmed",
      diagnostic: "already-audio-first",
    };
    return;
  }
  if (isProtected(choice.element)) {
    deniedPlayerWrites += 1;
    audioState = reduceAudioFirst(audioState, {
      type: "unavailable",
      diagnostic: "audio-choice-protected",
    }).state;
    return;
  }

  const transition = reduceAudioFirst(audioState, { type: "request" });
  audioState = transition.state;
  if (!transition.effects.includes("apply-audio-first")) return;
  choice.element.click();
  clearTimeout(audioTimer);
  audioTimer = window.setTimeout(() => {
    audioState = reduceAudioFirst(audioState, { type: "timeout" }).state;
  }, AUDIO_CONFIRM_TIMEOUT_MS);
}

function setupAudioSignals(): void {
  for (const eventName of [
    "yt-player-updated",
    "ytmusic-playback-data-updated",
    "ytmusic-player-bar-title-changed",
  ]) {
    document.addEventListener(eventName, evaluateTrack);
  }
  document.addEventListener(
    "playing",
    () => {
      if (audioState.status !== "requested") return;
      clearTimeout(audioTimer);
      audioState = reduceAudioFirst(audioState, { type: "playing" }).state;
    },
    true,
  );
}

async function loadSettings(): Promise<void> {
  const stored = await chrome.storage.local.get(STORAGE_KEYS.settings);
  settings = normalizeSettings(stored[STORAGE_KEYS.settings]);
}

function setupStorageChanges(): void {
  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== "local") return;
    const settingsChange = changes[STORAGE_KEYS.settings];
    if (settingsChange) {
      settings = normalizeSettings(settingsChange.newValue);
      stopRouteObservers();
      cleanupExact();
      if (routeState?.route.eligible && settings.mode !== "control") {
        startDiscovery(routeState.generation);
      }
      evaluateTrack();
    }
    if (changes[STORAGE_KEYS.resetEpoch]) resetTelemetry();
  });
}

async function start(): Promise<void> {
  await loadSettings();
  startTelemetry();
  setupRouteSignals();
  setupAudioSignals();
  setupStorageChanges();
  handleRoute({ url: location.href, reason: "initial" });
  window.setInterval(() => {
    void chrome.storage.local.set({ [STORAGE_KEYS.metrics]: currentMetrics() });
  }, 3_000);
}

void start();
