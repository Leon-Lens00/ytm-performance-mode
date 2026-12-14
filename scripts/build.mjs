import { build } from "esbuild";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dist = resolve(root, "dist");

await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });

await Promise.all([
  build({
    entryPoints: [resolve(root, "src/content.ts")],
    outfile: resolve(dist, "content.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    minify: true,
    legalComments: "none",
  }),
  build({
    entryPoints: [resolve(root, "src/popup.ts")],
    outfile: resolve(dist, "popup.js"),
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "chrome120",
    minify: true,
    legalComments: "none",
  }),
]);

await Promise.all([
  cp(resolve(root, "popup.html"), resolve(dist, "popup.html")),
  cp(resolve(root, "popup.css"), resolve(dist, "popup.css")),
  cp(resolve(root, "src/optimized.css"), resolve(dist, "optimized.css")),
]);

const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
await writeFile(resolve(dist, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

const contentScript = manifest.content_scripts?.[0];
const forbiddenManifestKeys = [
  "background",
  "host_permissions",
  "optional_host_permissions",
  "web_accessible_resources",
];
if (
  manifest.manifest_version !== 3 ||
  JSON.stringify(manifest.permissions) !== JSON.stringify(["storage"]) ||
  forbiddenManifestKeys.some((key) => key in manifest) ||
  JSON.stringify(contentScript?.matches) !== JSON.stringify(["https://music.youtube.com/*"]) ||
  contentScript?.all_frames !== false ||
  contentScript?.world !== "ISOLATED"
) {
  throw new Error("Refusing to build: manifest safety invariant failed");
}

for (const file of ["content.js", "popup.js", "popup.html", "popup.css", "optimized.css"]) {
  const source = await readFile(resolve(dist, file), "utf8");
  if (/\b(?:src|href)=["']https?:\/\//i.test(source)) {
    throw new Error(`Refusing to build: remote resource found in ${file}`);
  }
}
