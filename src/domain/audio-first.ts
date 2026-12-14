export type AudioFirstStatus = "idle" | "requested" | "confirmed" | "failed";

export interface AudioFirstState {
  trackToken: string | null;
  attempted: boolean;
  status: AudioFirstStatus;
  diagnostic: string;
}

export const audioFirstInitialState: AudioFirstState = {
  trackToken: null,
  attempted: false,
  status: "idle",
  diagnostic: "disabled-or-waiting",
};

export type AudioFirstEvent =
  | { type: "track"; token: string }
  | { type: "request" }
  | { type: "playing" }
  | { type: "timeout" }
  | { type: "unavailable"; diagnostic: string };

export interface AudioFirstTransition {
  state: AudioFirstState;
  effects: Array<"apply-audio-first">;
}

export function reduceAudioFirst(
  state: AudioFirstState,
  event: AudioFirstEvent,
): AudioFirstTransition {
  if (event.type === "track") {
    if (event.token === state.trackToken) return { state, effects: [] };
    return {
      state: {
        trackToken: event.token,
        attempted: false,
        status: "idle",
        diagnostic: "track-detected",
      },
      effects: [],
    };
  }

  if (event.type === "request") {
    if (!state.trackToken || state.attempted) return { state, effects: [] };
    return {
      state: { ...state, attempted: true, status: "requested", diagnostic: "awaiting-playing" },
      effects: ["apply-audio-first"],
    };
  }

  if (event.type === "playing" && state.status === "requested") {
    return {
      state: { ...state, status: "confirmed", diagnostic: "playing-confirmed" },
      effects: [],
    };
  }

  if (event.type === "timeout" && state.status === "requested") {
    return {
      state: { ...state, status: "failed", diagnostic: "no-playing-signal" },
      effects: [],
    };
  }

  if (event.type === "unavailable" && !state.attempted) {
    return {
      state: { ...state, attempted: true, status: "failed", diagnostic: event.diagnostic },
      effects: [],
    };
  }

  return { state, effects: [] };
}
