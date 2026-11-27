import type { TourCameraCue, TourLanguage } from "./narrated-tour";
import type { TourCameraPlan } from "./guided-tour-camera-preset";

export type CapturedTourViewpoint = {
  buildingId: string;
  scanId: string;
  modelId: string;
  floorId: string;
  sweepId: string;
  rotationX: number;
  rotationY: number;
  positionX: number;
  positionY: number;
  positionZ: number;
  thumbnailDataUrl?: string;
  capturedAt?: string;
};

export type DraftStopEdit = {
  roomId?: string;
  viewpoint?: CapturedTourViewpoint;
  oppositeViewpoint?: CapturedTourViewpoint;
  oppositeViewpointReviewed?: boolean;
  // Room availability and a valid camera pose do not establish that a view
  // depicts this particular tour stop. An editor must check that separately.
  locationReviewed?: boolean;
  locationReviewNote?: string;
  cameraCueReviewRequired?: boolean;
  camera?: {
    rotationX?: number;
    rotationY?: number;
    transitionDurationMs?: number;
    pauseMs?: number;
    cue?: TourCameraCue;
  } & Partial<TourCameraPlan>;
  includeInQuick?: boolean;
  scripts?: Partial<Record<TourLanguage, string>>;
  titles?: Partial<Record<TourLanguage, string>>;
  descriptions?: Partial<Record<TourLanguage, string>>;
  audioDescriptions?: Partial<Record<TourLanguage, string>>;
  audio?: Partial<
    Record<
      TourLanguage,
      { storagePath: string; durationMs: number; approved: boolean }
    >
  >;
};

export type DraftCustomStop = {
  id: string;
  title: string;
  scripts: Record<TourLanguage, string>;
};

export type GuidedTourDraft = {
  itinerary?: "connect-labs-16" | "custom";
  order: string[];
  stops: Record<string, DraftStopEdit>;
  customStops?: Record<string, DraftCustomStop>;
  deletedStopIds?: string[];
  updatedAt: string;
};

const draftKey = (userId: string, scanId: string, modelId: string) =>
  `connectlabs:narrated-tour-draft:${userId}:${scanId}:${modelId}`;
const studioBackupKey = (userId: string, scanId: string, modelId: string) =>
  `${draftKey(userId, scanId, modelId)}:pre-studio-v2-backup`;

export type GuidedTourDraftExport = {
  format: "connectlabs-guided-tour-draft";
  version: 1;
  scanId: string;
  modelId: string;
  exportedAt: string;
  draft: GuidedTourDraft;
};

export function exportGuidedTourDraft(
  userId: string,
  scanId: string,
  modelId: string,
): GuidedTourDraftExport {
  return {
    format: "connectlabs-guided-tour-draft",
    version: 1,
    scanId,
    modelId,
    exportedAt: new Date().toISOString(),
    draft: readGuidedTourDraft(userId, scanId, modelId),
  };
}

export function parseGuidedTourDraftExport(
  text: string,
  scanId: string,
  modelId: string,
): GuidedTourDraft {
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== "object")
    throw new Error("This is not a guided tour draft export.");
  const envelope = value as Partial<GuidedTourDraftExport>;
  if (
    envelope.format !== "connectlabs-guided-tour-draft" ||
    envelope.version !== 1 ||
    envelope.scanId !== scanId ||
    envelope.modelId !== modelId
  )
    throw new Error("This draft belongs to a different tour or scan.");
  const draft = envelope.draft;
  if (
    !draft ||
    !Array.isArray(draft.order) ||
    !draft.order.every((id) => typeof id === "string") ||
    !draft.stops ||
    typeof draft.stops !== "object" ||
    Array.isArray(draft.stops)
  )
    throw new Error("The draft file is incomplete or damaged.");
  return draft;
}

export function readGuidedTourDraft(
  userId: string,
  scanId: string,
  modelId: string,
): GuidedTourDraft {
  try {
    const value = JSON.parse(
      localStorage.getItem(draftKey(userId, scanId, modelId)) || "null",
    );
    if (
      value &&
      Array.isArray(value.order) &&
      value.stops &&
      typeof value.stops === "object"
    )
      return value as GuidedTourDraft;
  } catch {
    /* A damaged local draft falls back to the packaged copy. */
  }
  return { order: [], stops: {}, updatedAt: "" };
}

export function writeGuidedTourDraft(
  userId: string,
  scanId: string,
  modelId: string,
  draft: GuidedTourDraft,
) {
  const next = { ...draft, updatedAt: new Date().toISOString() };
  const key = draftKey(userId, scanId, modelId);
  const existing = localStorage.getItem(key);
  const backupKey = studioBackupKey(userId, scanId, modelId);
  if (existing && !localStorage.getItem(backupKey))
    localStorage.setItem(backupKey, existing);
  localStorage.setItem(key, JSON.stringify(next));
  window.dispatchEvent(
    new CustomEvent("connectlabs:guided-tour-draft-changed", {
      detail: { userId, scanId, modelId },
    }),
  );
  return next;
}
