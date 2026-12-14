export type RouteKind = "likes" | "playlist" | "other";

export interface RouteClassification {
  kind: RouteKind;
  eligible: boolean;
  listId: string | null;
}

export interface RouteEvent {
  url: string;
  reason: "initial" | "navigation-api" | "yt-navigate-start" | "yt-navigate-finish" | "popstate";
}

export interface RouteState {
  url: string;
  generation: number;
  route: RouteClassification;
  reason: RouteEvent["reason"];
}

export function classifyRoute(rawUrl: string): RouteClassification {
  try {
    const url = new URL(rawUrl);
    if (url.origin !== "https://music.youtube.com") {
      return { kind: "other", eligible: false, listId: null };
    }

    const listId = url.searchParams.get("list");
    if (url.pathname !== "/playlist" || !listId) {
      return { kind: "other", eligible: false, listId };
    }

    if (listId === "LM") {
      return { kind: "likes", eligible: true, listId };
    }

    return { kind: "playlist", eligible: true, listId };
  } catch {
    return { kind: "other", eligible: false, listId: null };
  }
}

export function reduceRouteState(previous: RouteState | undefined, event: RouteEvent): RouteState {
  if (previous?.url === event.url) {
    return previous;
  }

  return {
    url: event.url,
    generation: (previous?.generation ?? 0) + 1,
    route: classifyRoute(event.url),
    reason: event.reason,
  };
}
