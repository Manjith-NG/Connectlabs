import { copyFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";

// Render's preferred SPA fallback is the rewrite in render.yaml. These static
// entrypoints also make every known client route refreshable when an existing
// Dashboard-managed service has not imported that Blueprint configuration.
const routes = [
  "experience",
  "kiosk",
  "publishing",
  "editor",
  "admin",
  "overview",
  "analytics",
  "client-access",
  "user-management",
  "sections",
  "buildings",
  "floors",
  "scans",
  "spaces",
  "companies",
  "settings",
  "master-data",
  "auth/recovery",
];

const output = resolve("dist");
const entrypoint = resolve(output, "index.html");

await Promise.all(
  routes.map(async (route) => {
    const directory = resolve(output, route);
    await mkdir(directory, { recursive: true });
    await copyFile(entrypoint, resolve(directory, "index.html"));
  }),
);

// Render serves a custom 404 document when no rewrite matches. Loading the SPA
// there preserves the requested URL so BrowserRouter can resolve it safely.
await copyFile(entrypoint, resolve(output, "404.html"));
