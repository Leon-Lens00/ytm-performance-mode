export const PROTECTED_SELECTOR = "audio, video, #movie_player, ytmusic-player";

export function isProtected(target: Element | null | undefined): boolean {
  if (
    !target ||
    typeof target.closest !== "function" ||
    typeof target.querySelector !== "function"
  ) {
    return true;
  }

  try {
    return Boolean(target.closest(PROTECTED_SELECTOR) || target.querySelector(PROTECTED_SELECTOR));
  } catch {
    return true;
  }
}
