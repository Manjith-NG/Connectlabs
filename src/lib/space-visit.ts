import { languages } from "../i18n";
import { visitorClient } from "./client";

export type SpaceVisitEvent = "inspection" | "arrival";

const SESSION_KEY = "connectlabs-space-analytics-session";
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const recordedVisits = new Set<string>();
let sessionId: string | undefined;
let countryRequest: Promise<string | null> | undefined;

async function approximateCountry() {
  // The site already has a Cloudflare edge. Read only its ISO country field.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1500);
  try {
    const response = await fetch("/cdn-cgi/trace", {
      cache: "no-store",
      credentials: "omit",
      signal: controller.signal,
    });
    if (
      !response.ok ||
      !response.headers.get("content-type")?.startsWith("text/plain")
    )
      return null;
    const country = (await response.text()).match(/^loc=([A-Z]{2})\r?$/m)?.[1];
    return country && country !== "XX" ? country : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function analyticsSession() {
  if (sessionId) return sessionId;

  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    if (stored && UUID.test(stored)) return (sessionId = stored);
  } catch {
    // Restricted storage can still use a session for the current page.
  }

  sessionId = crypto.randomUUID();
  try {
    sessionStorage.setItem(SESSION_KEY, sessionId);
  } catch {
    // Keep the generated session in memory.
  }
  return sessionId;
}

export async function recordSpaceVisit(
  spaceId: string,
  event: SpaceVisitEvent,
  language: string | undefined,
) {
  if (
    !UUID.test(spaceId) ||
    navigator.doNotTrack === "1" ||
    ("globalPrivacyControl" in navigator &&
      navigator.globalPrivacyControl === true)
  )
    return;

  const visit = `${spaceId}:${event}`;
  if (recordedVisits.has(visit)) return;
  recordedVisits.add(visit);

  try {
    const country = await (countryRequest ??= approximateCountry());
    const client = visitorClient();
    const args = {
      p_space_id: spaceId,
      p_session_id: analyticsSession(),
      p_event: event,
      p_country: country,
    };
    const isInspection = event === "inspection";
    let { error } = await client.rpc(
      "spatial_record_space_visit",
      isInspection
        ? {
            ...args,
            p_language:
              languages.find(({ code }) => code === language)?.code ?? null,
          }
        : args,
    );
    // During rollout, the older RPC can still count the inspection.
    if (isInspection && error?.code === "PGRST202")
      ({ error } = await client.rpc("spatial_record_space_visit", args));
    if (error) recordedVisits.delete(visit);
  } catch {
    // Analytics must never interrupt exploration. A later action can retry.
    recordedVisits.delete(visit);
  }
}
