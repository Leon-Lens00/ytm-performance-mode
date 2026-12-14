import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const root = resolve(import.meta.dirname, "..");

describe("MV3 safety invariants", () => {
  it("declares only storage and the exact YouTube Music top-frame match", () => {
    const manifest = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8")) as Record<
      string,
      unknown
    >;
    const scripts = manifest.content_scripts as Array<Record<string, unknown>>;

    expect(manifest.manifest_version).toBe(3);
    expect(manifest.permissions).toEqual(["storage"]);
    expect(manifest).not.toHaveProperty("host_permissions");
    expect(manifest).not.toHaveProperty("background");
    expect(manifest).not.toHaveProperty("web_accessible_resources");
    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.matches).toEqual(["https://music.youtube.com/*"]);
    expect(scripts[0]?.all_frames).toBe(false);
    expect(scripts[0]?.world).toBe("ISOLATED");
  });

  it("contains no invasive page monkeypatch or network interception hooks", () => {
    const source = readFileSync(resolve(root, "src/content.ts"), "utf8");
    for (const forbidden of [
      "history.pushState",
      "history.replaceState",
      "document.createElement",
      "XMLHttpRequest",
      "window.fetch",
      ".prototype.",
      "chrome.scripting",
      "declarativeNetRequest",
    ]) {
      expect(source).not.toContain(forbidden);
    }
    expect(source).toContain('document.addEventListener("visibilitychange"');
  });

  it("scopes every optimized CSS rule below project-owned classes", () => {
    const css = readFileSync(resolve(root, "src/optimized.css"), "utf8");
    const selectors = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split("}")
      .map((rule) => rule.split("{")[0]?.trim() ?? "")
      .filter((selector) => Boolean(selector) && !selector.startsWith("@"));
    expect(selectors.length).toBeGreaterThan(0);
    expect(selectors.every((selector) => selector.includes("ytm-pm-"))).toBe(true);
  });
});
