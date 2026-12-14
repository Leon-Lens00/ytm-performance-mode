import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  audioFirstInitialState,
  classifyRoute,
  compareRuns,
  isProtected,
  medianIntrinsicSize,
  normalizeSettings,
  planContainment,
  reduceAudioFirst,
  reduceMutations,
  reduceRouteState,
  summarizeFrames,
  summarizeLongWork,
} from "../src/domain/index";

describe("classifyRoute", () => {
  it("recognizes Likes only from the exact LM list token", () => {
    expect(classifyRoute("https://music.youtube.com/playlist?list=LM").kind).toBe("likes");
    expect(classifyRoute("https://music.youtube.com/playlist?list=LMA").kind).toBe("playlist");
  });

  it("recognizes playlists and rejects other origins", () => {
    expect(classifyRoute("https://music.youtube.com/playlist?list=PL123").eligible).toBe(true);
    expect(classifyRoute("https://www.youtube.com/playlist?list=LM").eligible).toBe(false);
    expect(classifyRoute("not a url").kind).toBe("other");
  });
});

describe("reduceRouteState", () => {
  it("deduplicates URLs and increments generation only on a route change", () => {
    const first = reduceRouteState(undefined, {
      url: "https://music.youtube.com/playlist?list=LM",
      reason: "initial",
    });
    const duplicate = reduceRouteState(first, {
      url: first.url,
      reason: "yt-navigate-finish",
    });
    const changed = reduceRouteState(duplicate, {
      url: "https://music.youtube.com/playlist?list=PL123",
      reason: "popstate",
    });

    expect(first.generation).toBe(1);
    expect(duplicate).toBe(first);
    expect(changed.generation).toBe(2);
    expect(changed.route.kind).toBe("playlist");
  });
});

describe("isProtected", () => {
  it("protects media/player descendants and their ancestors", () => {
    document.body.innerHTML = `
      <main id="ancestor"><section><ytmusic-player><video></video></ytmusic-player></section></main>
      <div id="movie_player"><span id="descendant"></span></div>
      <div id="safe"></div>
    `;

    expect(isProtected(document.querySelector("video"))).toBe(true);
    expect(isProtected(document.querySelector("#descendant"))).toBe(true);
    expect(isProtected(document.querySelector("#ancestor"))).toBe(true);
    expect(isProtected(document.querySelector("#safe"))).toBe(false);
  });

  it("fails closed for absent or uninspectable targets", () => {
    expect(isProtected(null)).toBe(true);
    expect(isProtected({} as Element)).toBe(true);
  });
});

describe("containment planning", () => {
  it("uses an outlier-resistant median intrinsic size", () => {
    expect(medianIntrinsicSize([55, 56, 57, 400], 56)).toBe(56);
    expect(medianIntrinsicSize([0, Number.NaN, 500], 56)).toBe(56);
    expect(medianIntrinsicSize([55, 56, 57, 58], 56)).toBe(57);
  });

  it("optimizes only safe rows above the configured threshold", () => {
    const plan = planContainment(
      [
        { id: "a", height: 55, protected: false, interactive: false },
        { id: "b", height: 56, protected: true, interactive: false },
        { id: "c", height: 57, protected: false, interactive: true },
        { id: "d", height: 58, protected: false, interactive: false },
      ],
      4,
      56,
    );

    expect(plan.enabled).toBe(true);
    expect(plan.rowIds).toEqual(["a", "d"]);
    expect(plan.intrinsicBlockSize).toBe(57);
    expect(plan.deniedProtected).toBe(1);
    expect(planContainment([], 80, 56).enabled).toBe(false);
  });
});

describe("reduceMutations", () => {
  it("deduplicates rows across mutation records and flags root removal", () => {
    expect(
      reduceMutations([
        { addedRowIds: ["a", "b", "a"], rootRemoved: false },
        { addedRowIds: ["b", "c"], rootRemoved: true },
      ]),
    ).toEqual({ rowIds: ["a", "b", "c"], rediscover: true });
  });
});

describe("frame telemetry", () => {
  it.each([
    [60, 1000 / 60],
    [120, 1000 / 120],
    [144, 1000 / 144],
  ])("calibrates a %i Hz stream by its visible median", (_hz, interval) => {
    const samples = Array.from({ length: 20 }, () => ({ delta: interval, visible: true }));
    samples.push({ delta: interval * 2, visible: true });
    const summary = summarizeFrames(samples);

    expect(summary.refreshInterval).toBeCloseTo(interval, 3);
    expect(summary.slowCount).toBe(1);
    expect(summary.slowRatio).toBeCloseTo(1 / 21, 5);
  });

  it("ignores hidden-document intervals", () => {
    const summary = summarizeFrames([
      { delta: 16, visible: true },
      { delta: 1000, visible: false },
      { delta: 17, visible: true },
    ]);
    expect(summary.count).toBe(2);
    expect(summary.max).toBe(17);
  });
});

describe("long work telemetry", () => {
  it("includes the 50ms boundary and excludes shorter work", () => {
    expect(summarizeLongWork([49.99, 50, 75])).toMatchObject({
      count: 2,
      total: 125,
      max: 75,
    });
  });
});

describe("compareRuns", () => {
  it("checks optimized metrics against absolute and regression budgets", () => {
    const result = compareRuns(
      { slowFrameRatio: 0.2, observerP95: 3, layoutShift: 0.02 },
      { slowFrameRatio: 0.12, observerP95: 2, layoutShift: 0.021 },
      { maxSlowFrameRatio: 0.15, maxObserverP95: 4, maxLayoutShiftRegression: 0.005 },
    );
    expect(result.passed).toBe(true);
    expect(result.slowFrameImprovement).toBeCloseTo(0.4);
  });

  it("fails a layout-shift regression beyond budget", () => {
    expect(
      compareRuns(
        { slowFrameRatio: 0.1, observerP95: 2, layoutShift: 0.01 },
        { slowFrameRatio: 0.1, observerP95: 2, layoutShift: 0.03 },
        { maxSlowFrameRatio: 0.2, maxObserverP95: 4, maxLayoutShiftRegression: 0.005 },
      ).passed,
    ).toBe(false);
  });
});

describe("audio-first state machine", () => {
  it("allows at most one request for each track transition", () => {
    let state = reduceAudioFirst(audioFirstInitialState, { type: "track", token: "one" }).state;
    state = reduceAudioFirst(state, { type: "request" }).state;
    const duplicate = reduceAudioFirst(state, { type: "request" });
    expect(duplicate.effects).toEqual([]);

    const confirmed = reduceAudioFirst(duplicate.state, { type: "playing" });
    expect(confirmed.state.status).toBe("confirmed");

    const next = reduceAudioFirst(confirmed.state, { type: "track", token: "two" });
    expect(next.state.attempted).toBe(false);
    expect(reduceAudioFirst(next.state, { type: "request" }).effects).toEqual(["apply-audio-first"]);
  });

  it("fails safe after timeout and never retries the same track", () => {
    let state = reduceAudioFirst(audioFirstInitialState, { type: "track", token: "one" }).state;
    state = reduceAudioFirst(state, { type: "request" }).state;
    state = reduceAudioFirst(state, { type: "timeout" }).state;
    expect(state.status).toBe("failed");
    expect(reduceAudioFirst(state, { type: "request" }).effects).toEqual([]);
  });
});

describe("popup settings normalization", () => {
  it("accepts known values and clamps the row threshold", () => {
    expect(normalizeSettings({ mode: "optimized", audioFirst: true, rowThreshold: 1 })).toEqual({
      mode: "optimized",
      audioFirst: true,
      rowThreshold: 40,
    });
    expect(normalizeSettings({ mode: "unknown", audioFirst: "yes", rowThreshold: 9999 })).toEqual({
      ...DEFAULT_SETTINGS,
      rowThreshold: 500,
    });
  });
});
