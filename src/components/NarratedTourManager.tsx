import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  GripVertical,
  MapPin,
  Pencil,
  Play,
  Plus,
  Save,
  Trash2,
} from "lucide-react";
import {
  DRAFT_TOUR_STOPS,
  QUICK_TOUR_IDS,
  buildDraftNarratedTour,
  orderedDraftTourStops,
  isCanonicalDraftItinerary,
} from "../lib/draft-tour-content";
import {
  readGuidedTourDraft,
  writeGuidedTourDraft,
  exportGuidedTourDraft,
  parseGuidedTourDraftExport,
  type GuidedTourDraft,
  type DraftStopEdit,
  type DraftCustomStop,
} from "../lib/guided-tour-draft";
import { TOUR_LANGUAGES, type TourLanguage } from "../lib/narrated-tour";
import { roomViewpoint } from "../lib/room-navigation";
import {
  cameraPlan,
  TOUR_CAMERA_PRESETS,
  type TourCameraPreset,
} from "../lib/guided-tour-camera-preset";
import type { Data } from "../lib/data";
import type { Row } from "../lib/types";
import { Modal } from "./Dialog";
import { TourVoiceSettings } from "./TourVoiceSettings";
import {
  synthesizePreviewSpeech,
  usePreviewSpeechAvailability,
} from "../lib/preview-tour-speech";
import "./NarratedTourManager.css";

const languageLabels: Record<TourLanguage, string> = {
  "en-US": "English",
  "es-US": "Español",
  "fr-FR": "Français",
  ar: "العربية",
  "zh-CN": "中文",
  "ja-JP": "日本語",
  "pt-BR": "Português",
};
const editorTabs = [
  "Overview",
  "Viewpoints",
  "Camera",
  "Narration",
  "Review",
] as const;
type EditorTab = (typeof editorTabs)[number];
type StopFilter =
  | "All Stops"
  | "Ready"
  | "Pending Location"
  | "Missing Audio"
  | "Review Required";
const stopFilters: StopFilter[] = [
  "All Stops",
  "Ready",
  "Pending Location",
  "Missing Audio",
  "Review Required",
];
const safeThumbnail = (value: string | undefined) =>
  value &&
  value.length < 70_000 &&
  /^data:image\/(?:png|jpeg|webp);base64,/i.test(value)
    ? value
    : undefined;

export function NarratedTourManager({
  data,
  scan,
  userId,
  onClose,
  onPreview,
  onPreviewStop,
  onCapture,
}: {
  data: Data;
  scan: Row;
  userId: string;
  onClose: () => void;
  onPreview: () => void;
  onPreviewStop: (stopId: string) => void;
  onCapture: (
    stopId: string,
    title: string,
    floorId: string,
    target?: "opposite",
  ) => void;
}) {
  const [draft, setDraft] = useState<GuidedTourDraft>(() =>
    readGuidedTourDraft(userId, String(scan.id), String(scan.model_id)),
  );
  const [selectedId, setSelectedId] = useState(DRAFT_TOUR_STOPS[0].id);
  const [language, setLanguage] = useState<TourLanguage>("en-US");
  const [floorId, setFloorId] = useState("");
  const [showCapture, setShowCapture] = useState(false);
  const [pendingDeleteId, setPendingDeleteId] = useState("");
  const [dirty, setDirty] = useState(false);
  const [showPublishInfo, setShowPublishInfo] = useState(false);
  const [activeTab, setActiveTab] = useState<EditorTab>("Overview");
  const [stopFilter, setStopFilter] = useState<StopFilter>("All Stops");
  const [storyboardHidden, setStoryboardHidden] = useState(false);
  const [editorHidden, setEditorHidden] = useState(false);
  const [storyboardWidth, setStoryboardWidth] = useState(330);
  const [editorWidth, setEditorWidth] = useState(400);
  const importFile = useRef<HTMLInputElement>(null);
  const localSpeechAvailable = usePreviewSpeechAvailability();
  const [audioPreparation, setAudioPreparation] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const audioPreparationRequest = useRef<AbortController | null>(null);
  useEffect(
    () => () => {
      audioPreparationRequest.current?.abort();
    },
    [],
  );
  const [message, setMessage] = useState("");
  const orderedStops = orderedDraftTourStops(draft);
  const canonical = isCanonicalDraftItinerary(draft);
  const order = orderedStops.map((stop) => stop.id);
  const activeId = order.includes(selectedId) ? selectedId : order[0] || "";
  const selected = orderedStops.find((stop) => stop.id === activeId);
  const edit = draft.stops[activeId] || {};
  const rooms = useMemo(
    () =>
      data.spaces.filter(
        (room) =>
          room.building_id === scan.building_id &&
          room.public_published === true &&
          data.floors.some(
            (floor) =>
              floor.id === room.floor_id && floor.public_published === true,
          ) &&
          data.scan_floors.some(
            (link) =>
              link.scan_id === scan.id && link.floor_id === room.floor_id,
          ) &&
          !room.archived_at &&
          roomViewpoint(data, scan, String(room.id)),
      ),
    [data, scan],
  );
  const floors = data.floors.filter(
    (floor) =>
      floor.building_id === scan.building_id &&
      floor.public_published === true &&
      data.scan_floors.some(
        (link) => link.scan_id === scan.id && link.floor_id === floor.id,
      ),
  );
  const selectedRoom = rooms.find((room) => room.id === edit.roomId);
  const selectedView =
    selectedRoom && roomViewpoint(data, scan, selectedRoom.id);
  const locationMapped = Boolean(edit.viewpoint || selectedRoom);
  const fullPreview = buildDraftNarratedTour(data, scan, "complete", draft);
  const mappedCount = fullPreview.tour.stops.filter(
    (stop) => stop.locationStatus === "verified",
  ).length;
  const selectedPreview = fullPreview.tour.stops.find(
    (stop) => stop.id === `draft:${activeId}`,
  );
  const selectedCameraPlan = cameraPlan(
    edit.camera,
    Boolean(selectedPreview?.oppositeViewpoint),
  );
  const requiresPointB =
    (edit.camera?.preset || selectedCameraPlan.preset) ===
    "two-point-cinematic";
  const playableCount = fullPreview.tour.stops.length;
  const readyAudioCount = orderedStops.filter((stop) =>
    TOUR_LANGUAGES.every((code) =>
      Boolean(draft.stops[stop.id]?.audio?.[code]?.approved),
    ),
  ).length;
  const translationCount = orderedStops.filter((stop) =>
    TOUR_LANGUAGES.every((code) =>
      Boolean(
        (draft.stops[stop.id]?.scripts?.[code] ?? stop.scripts[code])?.trim(),
      ),
    ),
  ).length;

  async function prepareNarration() {
    if (dirty || audioPreparation || !localSpeechAvailable) return;
    const items = fullPreview.tour.stops.flatMap((stop) =>
      TOUR_LANGUAGES.flatMap((language) =>
        (["female", "male"] as const).map((profile) => ({
          text: stop.tracks[language]?.narration || "",
          language,
          profile,
        })),
      ).filter((item) => item.text.trim()),
    );
    const request = new AbortController();
    audioPreparationRequest.current = request;
    setAudioPreparation({ done: 0, total: items.length });
    try {
      for (const [index, item] of items.entries()) {
        await synthesizePreviewSpeech(
          item.text,
          item.language,
          item.profile,
          request.signal,
        );
        if (request.signal.aborted) return;
        setAudioPreparation({ done: index + 1, total: items.length });
      }
      setMessage(
        `Narration prepared and cached for all seven languages (${items.length} tracks).`,
      );
    } catch (error) {
      if (!request.signal.aborted)
        setMessage(
          error instanceof Error
            ? error.message
            : "Narration preparation failed. Cached tracks are kept; retry to continue.",
        );
    } finally {
      if (audioPreparationRequest.current === request) {
        audioPreparationRequest.current = null;
        setAudioPreparation(null);
      }
    }
  }
  async function prepareSelectedNarration() {
    if (!selected || audioPreparation || !localSpeechAvailable) return;
    const script = (
      edit.scripts?.[language] ?? selected.scripts[language]
    )?.trim();
    if (!script) {
      setMessage(
        "Add narration in this language before preparing draft audio.",
      );
      return;
    }
    const request = new AbortController();
    audioPreparationRequest.current = request;
    setAudioPreparation({ done: 0, total: 2 });
    try {
      for (const [index, profile] of (["female", "male"] as const).entries()) {
        await synthesizePreviewSpeech(
          script,
          language,
          profile,
          request.signal,
        );
        if (request.signal.aborted) return;
        setAudioPreparation({ done: index + 1, total: 2 });
      }
      setMessage(
        "Female and male draft audio prepared for this stop and language. Existing cached audio was reused.",
      );
    } catch (error) {
      if (!request.signal.aborted)
        setMessage(
          error instanceof Error
            ? error.message
            : "Draft audio could not be prepared.",
        );
    } finally {
      if (audioPreparationRequest.current === request) {
        audioPreparationRequest.current = null;
        setAudioPreparation(null);
      }
    }
  }

  function stage(next: GuidedTourDraft) {
    setDraft(next);
    setDirty(true);
    setMessage("Unsaved changes. Select Save changes to keep them.");
  }
  function persist(
    next: GuidedTourDraft,
    confirmation = "Draft saved in this admin browser. It is not published.",
  ) {
    try {
      setDraft(
        writeGuidedTourDraft(
          userId,
          String(scan.id),
          String(scan.model_id),
          next,
        ),
      );
      setDirty(false);
      setMessage(confirmation);
    } catch {
      setMessage("Local draft could not be saved. Check browser storage.");
    }
  }
  function close() {
    if (dirty && !window.confirm("Discard unsaved guided tour changes?"))
      return;
    onClose();
  }
  function downloadDraft() {
    const payload = exportGuidedTourDraft(
      userId,
      String(scan.id),
      String(scan.model_id),
    );
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(payload, null, 2)], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = `connectlabs-guided-tour-${String(scan.id)}-${Date.now()}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage("A copy of the saved draft was exported from this device.");
  }
  async function importDraft(file: File) {
    try {
      if (file.size > 5_000_000)
        throw new Error("The draft file is too large to store on this device.");
      const next = parseGuidedTourDraftExport(
        await file.text(),
        String(scan.id),
        String(scan.model_id),
      );
      if (
        !window.confirm(
          dirty
            ? "Import this tour draft and discard unsaved changes? The current saved draft will be downloaded as a backup first."
            : "Import this tour draft? The current saved draft will be downloaded as a backup first.",
        )
      )
        return;
      downloadDraft();
      persist(
        next,
        "Imported draft saved on this device. It is not published.",
      );
      setSelectedId(DRAFT_TOUR_STOPS[0].id);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Could not import the draft.",
      );
    } finally {
      if (importFile.current) importFile.current.value = "";
    }
  }
  function updateStop(patch: Partial<DraftStopEdit>) {
    stage({
      ...draft,
      stops: { ...draft.stops, [activeId]: { ...edit, ...patch } },
    });
  }
  function beginCapture(target?: "opposite") {
    if (!selected) return;
    const resolvedFloor = String(
      selectedRoom?.floor_id || edit.viewpoint?.floorId || floorId || "",
    );
    if (!resolvedFloor) {
      setActiveTab("Viewpoints");
      setMessage("Choose a published floor before capturing this viewpoint.");
      return;
    }
    if (dirty) {
      setMessage("Save changes before capturing a viewpoint.");
      return;
    }
    onCapture(
      activeId,
      edit.titles?.["en-US"] || selected.title,
      resolvedFloor,
      target,
    );
  }
  function updateText(
    field: "scripts" | "titles" | "descriptions" | "audioDescriptions",
    value: string,
  ) {
    updateStop(
      field === "scripts"
        ? {
            scripts: { ...edit.scripts, [language]: value },
            audio: { ...edit.audio, [language]: undefined },
            cameraCueReviewRequired: true,
          }
        : { [field]: { ...edit[field], [language]: value } },
    );
  }
  function move(id: string, step: number) {
    const index = order.indexOf(id);
    const target = index + step;
    if (target < 0 || target >= order.length) return;
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    stage({ ...draft, order: next });
  }
  function createStop() {
    const id = `custom:${crypto.randomUUID()}`;
    const stop: DraftCustomStop = {
      id,
      title: "New stop",
      scripts: Object.fromEntries(
        TOUR_LANGUAGES.map((code) => [code, ""]),
      ) as DraftCustomStop["scripts"],
    };
    stage({
      ...draft,
      order: [...order, id],
      customStops: { ...draft.customStops, [id]: stop },
    });
    setSelectedId(id);
    setLanguage("en-US");
    setFloorId("");
    setShowCapture(false);
    setPendingDeleteId("");
  }
  function deleteStop() {
    if (!selected) return;
    const nextOrder = order.filter((id) => id !== activeId);
    const nextStops = { ...draft.stops };
    const nextCustomStops = { ...draft.customStops };
    delete nextStops[activeId];
    delete nextCustomStops[activeId];
    persist(
      {
        ...draft,
        order: nextOrder,
        stops: nextStops,
        customStops: nextCustomStops,
        deletedStopIds: selected.id.startsWith("custom:")
          ? draft.deletedStopIds
          : [...new Set([...(draft.deletedStopIds ?? []), activeId])],
      },
      "Stop deleted from this browser draft. It is not published.",
    );
    setSelectedId(
      nextOrder[Math.min(order.indexOf(activeId), nextOrder.length - 1)] || "",
    );
    setPendingDeleteId("");
    setFloorId("");
    setShowCapture(false);
  }
  return (
    <Modal
      title="Guided Tours"
      drawer
      interactive
      className="narrated-tour-manager"
      onClose={close}
    >
      <div className="narrated-manager-content">
        <div className="narrated-manager-toolbar">
          <div className="narrated-manager-draft">
            <strong>Draft tour</strong>
            <span>{orderedStops.length} stops</span>
            <span>{mappedCount} locations reviewed</span>
            <span>{readyAudioCount} audio ready</span>
            <span>{translationCount} multilingual scripts</span>
          </div>
          <label className="narrated-manager-itinerary">
            Tour itinerary
            <select
              value={canonical ? "connect-labs-16" : "custom"}
              onChange={(event) => {
                stage({
                  ...draft,
                  itinerary: event.target.value as GuidedTourDraft["itinerary"],
                });
                setPendingDeleteId("");
              }}
            >
              <option value="connect-labs-16">
                Connect Labs · required 16-stop sequence
              </option>
              <option value="custom">
                Custom itinerary · create, delete and reorder
              </option>
            </select>
          </label>
          {canonical && (
            <p className="muted">
              This itinerary keeps all 16 stops in the requested order. Existing
              custom ordering and deleted stops are retained under Custom
              itinerary. Locations stay pending until their panorama and camera
              direction are checked.
            </p>
          )}
          <div className="narrated-manager-actions">
            <button
              type="button"
              className="button primary"
              disabled={!dirty}
              onClick={() => persist(draft)}
            >
              <Save size={16} /> Save changes <small>on this device</small>
            </button>
            <button
              type="button"
              className="button secondary"
              disabled={dirty}
              title={dirty ? "Save changes before exporting." : undefined}
              onClick={downloadDraft}
            >
              Export draft
            </button>
            <button
              type="button"
              className="button secondary"
              onClick={() => importFile.current?.click()}
            >
              Import draft
            </button>
            <input
              ref={importFile}
              className="narrated-manager-file-input"
              type="file"
              accept="application/json,.json"
              aria-label="Import guided tour draft file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importDraft(file);
              }}
            />
            <button
              type="button"
              className="button secondary"
              disabled={
                dirty ||
                !playableCount ||
                Boolean(audioPreparation)
              }
              title={
                dirty ? "Save changes before opening the preview." : undefined
              }
              onClick={onPreview}
            >
              <Play size={16} /> Preview full tour ({playableCount})
            </button>
            {localSpeechAvailable && (
              <button
                type="button"
                className="button secondary"
                disabled={dirty || !playableCount || Boolean(audioPreparation)}
                onClick={() => void prepareNarration()}
              >
                Prepare narration · 7 languages
              </button>
            )}
            <button
              type="button"
              className="button secondary"
              disabled
              title="Publishing requires approved audio, translations, viewpoints, and the database migration."
            >
              Publish
            </button>
            <button
              type="button"
              className="text-button"
              aria-expanded={showPublishInfo}
              onClick={() => setShowPublishInfo((value) => !value)}
            >
              Why is Publish unavailable?
            </button>
          </div>
          {audioPreparation && (
            <div className="narrated-manager-preparation" role="status">
              <span>
                Preparing narration {audioPreparation.done}/
                {audioPreparation.total}. Existing audio is reused.
              </span>
              <progress
                aria-label="Narration preparation"
                value={audioPreparation.done}
                max={audioPreparation.total}
              />
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  audioPreparationRequest.current?.abort();
                  setMessage(
                    "Preparation cancelled. Completed audio remains cached.",
                  );
                }}
              >
                Cancel preparation
              </button>
            </div>
          )}
          {showPublishInfo && (
            <section
              className="narrated-manager-publish-info"
              aria-label="Publishing requirements"
            >
              <h3>Publishing readiness</h3>
              <p>
                {mappedCount} of {orderedStops.length} locations reviewed.{" "}
                {readyAudioCount} of {orderedStops.length} stops have approved
                audio metadata. {translationCount} of {orderedStops.length}{" "}
                stops have scripts in all seven languages; these drafts still
                need client approval.
              </p>
              {fullPreview.tour.stops
                .filter((stop) => stop.locationStatus !== "verified")
                .map((stop) => (
                  <button
                    type="button"
                    className="narrated-manager-readiness-link"
                    key={stop.id}
                    onClick={() => {
                      setSelectedId(stop.id.replace(/^draft:/, ""));
                      setActiveTab("Viewpoints");
                      setEditorHidden(false);
                    }}
                  >
                    {stop.tracks["en-US"]?.title || stop.id}: review the
                    viewpoint
                  </button>
                ))}
              <ul>
                <li>
                  Client approval of scripts, translations, narration audio, and
                  captions.
                </li>
                <li>Review of every stop location and camera view.</li>
                <li>
                  Approved production database migration and a secure publish
                  and public-read workflow.
                </li>
              </ul>
              <p>
                The current browser draft is available for local preview only.
                It does not appear in the public experience.
              </p>
            </section>
          )}
          {fullPreview.missing.length > 0 && (
            <details className="narrated-manager-preview-missing">
              <summary>
                {fullPreview.missing.length} stops have content or location
                pending
              </summary>
              <ul>
                {fullPreview.missing.map((title, index) => (
                  <li key={`${title}:${index}`}>{title}</li>
                ))}
              </ul>
            </details>
          )}
          <p className="muted">
            Select Save changes to store edits in this browser while the
            proposed database migration awaits approval. Publishing is
            unavailable until all assets and locations are reviewed.
          </p>
        </div>
        <div
          className="narrated-manager-grid"
          style={
            {
              "--studio-left": storyboardHidden
                ? "0px"
                : `${storyboardWidth}px`,
              "--studio-right": editorHidden ? "0px" : `${editorWidth}px`,
            } as CSSProperties
          }
        >
          <div className="narrated-manager-list-pane" hidden={storyboardHidden}>
            <div className="narrated-manager-list-head">
              <h3>Tour stops</h3>
              <label className="narrated-manager-width-control">
                Width
                <input
                  type="range"
                  min={260}
                  max={480}
                  step={10}
                  aria-label="Storyboard width"
                  value={storyboardWidth}
                  onChange={(event) =>
                    setStoryboardWidth(Number(event.target.value))
                  }
                />
              </label>
              <button
                type="button"
                className="text-button"
                onClick={() => setStoryboardHidden(true)}
              >
                Hide
              </button>
              {!canonical && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={createStop}
                >
                  <Plus size={16} /> Create stop
                </button>
              )}
            </div>
            <div
              className="narrated-manager-filters"
              role="group"
              aria-label="Filter tour stops"
            >
              {stopFilters.map((filter) => (
                <button
                  type="button"
                  key={filter}
                  aria-pressed={stopFilter === filter}
                  onClick={() => setStopFilter(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>
            <div
              className="narrated-manager-stops"
              role="list"
              aria-label="Tour stops"
            >
              {orderedStops.map((stop, index) => {
                const id = stop.id;
                const override = draft.stops[id];
                const title = override?.titles?.["en-US"] || stop.title;
                const ready =
                  fullPreview.tour.stops.find(
                    (item) => item.id === `draft:${id}`,
                  )?.locationStatus === "verified";
                const previewStop = fullPreview.tour.stops.find(
                  (item) => item.id === `draft:${id}`,
                );
                const captured = Boolean(override?.viewpoint);
                const audioReady = TOUR_LANGUAGES.every((code) =>
                  Boolean(override?.audio?.[code]?.approved),
                );
                const reviewRequired = ready && !audioReady;
                if (
                  (stopFilter === "Ready" && !(ready && audioReady)) ||
                  (stopFilter === "Pending Location" && ready) ||
                  (stopFilter === "Missing Audio" && audioReady) ||
                  (stopFilter === "Review Required" && !reviewRequired)
                )
                  return null;
                return (
                  <div
                    role="listitem"
                    key={id}
                    className={activeId === id ? "selected" : ""}
                    draggable={!canonical}
                    onDragStart={(event) =>
                      event.dataTransfer.setData("text/plain", id)
                    }
                    onDragOver={(event) => {
                      if (!canonical) event.preventDefault();
                    }}
                    onDrop={(event) => {
                      if (canonical) return;
                      event.preventDefault();
                      const source = event.dataTransfer.getData("text/plain");
                      const from = order.indexOf(source);
                      const to = order.indexOf(id);
                      if (from < 0 || to < 0 || from === to) return;
                      const next = [...order];
                      next.splice(from, 1);
                      next.splice(to, 0, source);
                      stage({ ...draft, order: next });
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedId(id);
                        setFloorId("");
                        setShowCapture(false);
                        setPendingDeleteId("");
                      }}
                      aria-current={activeId === id ? "step" : undefined}
                    >
                      <span
                        className="narrated-manager-thumb"
                        aria-hidden="true"
                      >
                        {safeThumbnail(
                          override?.viewpoint?.thumbnailDataUrl,
                        ) ? (
                          <img
                            src={safeThumbnail(
                              override?.viewpoint?.thumbnailDataUrl,
                            )}
                            alt=""
                          />
                        ) : (
                          <MapPin size={19} strokeWidth={1.5} />
                        )}
                      </span>
                      <span className="narrated-manager-stop-copy">
                        <strong>
                          {index + 1}. {title}
                        </strong>
                        <small className={ready ? "is-ready" : "is-pending"}>
                          {ready
                            ? "Location reviewed"
                            : captured
                              ? "Review captured view"
                              : "Location Pending"}
                        </small>
                        <small className="narrated-manager-stop-meta">
                          {previewStop?.tracks[language]?.durationMs
                            ? `${(previewStop.tracks[language]!.durationMs / 1000).toFixed(1)}s narration`
                            : "Duration pending"}
                          <span aria-hidden="true">·</span>
                          {audioReady ? "Audio ready" : "Audio pending"}
                        </small>
                      </span>
                    </button>
                    <button
                      type="button"
                      className="narrated-manager-edit-button"
                      aria-label={`Edit ${title}`}
                      title={`Edit ${title}`}
                      onClick={() => {
                        setSelectedId(id);
                        setFloorId("");
                        setShowCapture(false);
                        setPendingDeleteId("");
                      }}
                    >
                      <Pencil size={14} />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      className="narrated-manager-edit-button"
                      aria-label={`Preview ${title}`}
                      disabled={dirty}
                      onClick={() => onPreviewStop(id)}
                    >
                      <Play size={14} />
                      <span>Preview</span>
                    </button>
                    {!canonical && (
                      <span
                        className="narrated-manager-drag-handle"
                        title="Drag to reorder"
                        aria-hidden="true"
                      >
                        <GripVertical size={15} />
                      </span>
                    )}
                    {!canonical && (
                      <button
                        type="button"
                        aria-label={`Move ${title} up`}
                        disabled={index === 0}
                        onClick={() => move(id, -1)}
                      >
                        <ArrowUp size={16} />
                      </button>
                    )}
                    {!canonical && (
                      <button
                        type="button"
                        aria-label={`Move ${title} down`}
                        disabled={index === order.length - 1}
                        onClick={() => move(id, 1)}
                      >
                        <ArrowDown size={16} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          <div
            className="narrated-manager-preview-surface"
            aria-label="Existing Matterport preview"
          >
            <div className="narrated-manager-capture-toolbar">
              {storyboardHidden && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setStoryboardHidden(false)}
                >
                  Show stops
                </button>
              )}
              <span>Editing the current Matterport view</span>
              <button
                type="button"
                className="button secondary"
                onClick={() => beginCapture()}
              >
                <MapPin size={15} /> Capture Point A
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={!locationMapped}
                onClick={() => beginCapture("opposite")}
              >
                <MapPin size={15} /> Capture Point B
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={dirty}
                onClick={() => activeId && onPreviewStop(activeId)}
              >
                <Play size={15} /> Preview stop
              </button>
              <button
                type="button"
                className="button secondary"
                disabled={dirty}
                onClick={() => {
                  void document.documentElement
                    .requestFullscreen?.()
                    .catch(() => {
                      // Continue in the normal viewer when fullscreen is unavailable.
                    });
                  if (activeId) onPreviewStop(activeId);
                }}
              >
                Full-screen preview
              </button>
              {editorHidden && (
                <button
                  type="button"
                  className="button secondary"
                  onClick={() => setEditorHidden(false)}
                >
                  Show editor
                </button>
              )}
            </div>
          </div>
          <div
            className="narrated-manager-editor"
            hidden={editorHidden}
            dir={language === "ar" ? "rtl" : undefined}
          >
            {selected ? (
              <>
                <div className="narrated-manager-editor-head">
                  <h3>{edit.titles?.["en-US"] || selected.title}</h3>
                  <label className="narrated-manager-width-control">
                    Width
                    <input
                      type="range"
                      min={320}
                      max={540}
                      step={10}
                      aria-label="Editor width"
                      value={editorWidth}
                      onChange={(event) =>
                        setEditorWidth(Number(event.target.value))
                      }
                    />
                  </label>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setEditorHidden(true)}
                  >
                    Hide
                  </button>
                  {!canonical && (
                    <button
                      type="button"
                      className="button secondary narrated-manager-delete"
                      onClick={() => setPendingDeleteId(activeId)}
                    >
                      <Trash2 size={16} /> Delete stop
                    </button>
                  )}
                </div>
                <div
                  className="narrated-manager-tabs"
                  role="tablist"
                  aria-label="Stop editor"
                >
                  {editorTabs.map((tab) => (
                    <button
                      type="button"
                      key={tab}
                      role="tab"
                      aria-selected={activeTab === tab}
                      onClick={() => setActiveTab(tab)}
                    >
                      {tab}
                    </button>
                  ))}
                </div>
                {pendingDeleteId === activeId && (
                  <div className="narrated-manager-delete-confirm" role="alert">
                    <p>
                      Delete this stop from the local draft? This action saves
                      immediately and cannot be undone here.
                    </p>
                    <div>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={() => setPendingDeleteId("")}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="button secondary"
                        onClick={deleteStop}
                      >
                        Confirm delete
                      </button>
                    </div>
                  </div>
                )}
                <section
                  className="narrated-manager-tab-panel"
                  hidden={activeTab !== "Overview"}
                >
                  <div className="narrated-manager-overview-hero">
                    <span className="narrated-manager-overview-eyebrow">
                      Stop {order.indexOf(activeId) + 1} of{" "}
                      {orderedStops.length}
                    </span>
                    <h4>{edit.titles?.["en-US"] || selected.title}</h4>
                    <p>
                      {edit.descriptions?.["en-US"] ||
                        selected.scripts["en-US"] ||
                        "Add a short description for this stop."}
                    </p>
                  </div>
                  <div className="narrated-manager-overview-checks">
                    <button
                      type="button"
                      onClick={() => setActiveTab("Viewpoints")}
                    >
                      <span>Location</span>
                      <strong>
                        {selectedPreview?.locationStatus === "verified"
                          ? "Reviewed"
                          : "Needs review"}
                      </strong>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Camera")}
                    >
                      <span>Camera</span>
                      <strong>
                        {selectedPreview?.oppositeViewpoint
                          ? "Two-point movement"
                          : "One-point movement"}
                      </strong>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Narration")}
                    >
                      <span>Narration</span>
                      <strong>
                        {selectedPreview?.tracks[language]?.durationMs
                          ? `${(selectedPreview.tracks[language]!.durationMs / 1000).toFixed(1)}s draft`
                          : "Draft · duration pending"}
                      </strong>
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Review")}
                    >
                      <span>Publication</span>
                      <strong>Approval pending</strong>
                    </button>
                  </div>
                  <button
                    type="button"
                    className="button primary narrated-manager-overview-action"
                    onClick={() =>
                      setActiveTab(
                        selectedPreview?.locationStatus === "verified"
                          ? "Camera"
                          : "Viewpoints",
                      )
                    }
                  >
                    {selectedPreview?.locationStatus === "verified"
                      ? "Review camera movement"
                      : "Set this stop’s location"}
                  </button>
                </section>
                <div
                  className="narrated-manager-tab-panel"
                  hidden={activeTab !== "Narration"}
                >
                  <label>
                    Language{" "}
                    <select
                      value={language}
                      onChange={(event) =>
                        setLanguage(event.target.value as TourLanguage)
                      }
                    >
                      {TOUR_LANGUAGES.map((code) => (
                        <option value={code} key={code}>
                          {languageLabels[code]}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Title{" "}
                    <input
                      value={
                        selectedPreview?.tracks[language]?.title ??
                        selected.title
                      }
                      onChange={(event) =>
                        updateText("titles", event.target.value)
                      }
                    />
                  </label>
                  <label>
                    Narration script{" "}
                    <textarea
                      rows={7}
                      value={
                        edit.scripts?.[language] ?? selected.scripts[language]
                      }
                      onChange={(event) =>
                        updateText("scripts", event.target.value)
                      }
                    />
                  </label>
                  <p className="muted">
                    {
                      (
                        (edit.scripts?.[language] ??
                          selected.scripts[language]) ||
                        ""
                      )
                        .trim()
                        .split(/\s+/)
                        .filter(Boolean).length
                    }{" "}
                    words ·{" "}
                    {
                      (
                        (edit.scripts?.[language] ??
                          selected.scripts[language]) ||
                        ""
                      ).length
                    }{" "}
                    characters ·{" "}
                    {selectedPreview?.tracks[language]?.durationMs
                      ? `${(selectedPreview.tracks[language]!.durationMs / 1000).toFixed(1)}s recorded`
                      : "Duration measured during preview"}
                  </p>
                  <p className="muted">
                    Draft content · approval pending. The preview reads this
                    script aloud and shows it as subtitles. No generated
                    translation or recording is approved for publication.
                  </p>
                  <TourVoiceSettings
                    language={language}
                    sampleText={
                      edit.scripts?.[language] ?? selected.scripts[language]
                    }
                    allowSample={!audioPreparation}
                    disabled={Boolean(audioPreparation)}
                  />
                  <button
                    type="button"
                    className="button secondary"
                    disabled={
                      !localSpeechAvailable || Boolean(audioPreparation)
                    }
                    onClick={() => void prepareSelectedNarration()}
                  >
                    Generate draft audio for this language
                  </button>
                  <details className="narrated-manager-language-matrix">
                    <summary>
                      Multilingual readiness · {orderedStops.length} stops × 7
                      languages × 2 voices
                    </summary>
                    <div>
                      <table>
                        <thead>
                          <tr>
                            <th>Stop</th>
                            {TOUR_LANGUAGES.map((code) => (
                              <th key={code}>{languageLabels[code]}</th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {orderedStops.map((stop, index) => (
                            <tr key={stop.id}>
                              <th>
                                {index + 1}.{" "}
                                {draft.stops[stop.id]?.titles?.["en-US"] ||
                                  stop.title}
                              </th>
                              {TOUR_LANGUAGES.map((code) => (
                                <td key={code}>
                                  {(
                                    draft.stops[stop.id]?.scripts?.[code] ??
                                    stop.scripts[code]
                                  )?.trim()
                                    ? "Script draft"
                                    : "Script pending"}
                                  <small>
                                    Male / female audio pending approval
                                  </small>
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </details>
                  {selected.id.startsWith("custom:") &&
                    !(
                      edit.scripts?.["en-US"] || selected.scripts["en-US"]
                    )?.trim() && (
                      <p className="narrated-manager-needed">
                        Add an English narration script before this stop can
                        play.
                      </p>
                    )}
                  {selected.id.startsWith("custom:") &&
                    language !== "en-US" &&
                    !(
                      edit.scripts?.[language] || selected.scripts[language]
                    )?.trim() && (
                      <p className="muted">
                        Content pending. Add a translation for this language;
                        narration will not fall back to English.
                      </p>
                    )}
                  {!canonical && (
                    <label className="narrated-manager-quick">
                      <input
                        type="checkbox"
                        checked={
                          edit.includeInQuick ??
                          QUICK_TOUR_IDS.includes(activeId)
                        }
                        onChange={(event) =>
                          updateStop({ includeInQuick: event.target.checked })
                        }
                      />
                      Include in quick tour
                    </label>
                  )}
                </div>
                <div
                  className="narrated-manager-tab-panel"
                  hidden={activeTab !== "Viewpoints"}
                >
                  <section
                    className="narrated-manager-location"
                    aria-label="Tour location"
                  >
                    <h4>Point A · Primary viewpoint</h4>
                    <div className="narrated-manager-viewpoint-card">
                      {safeThumbnail(edit.viewpoint?.thumbnailDataUrl) ? (
                        <img
                          src={safeThumbnail(edit.viewpoint?.thumbnailDataUrl)}
                          alt="Captured primary Matterport view"
                        />
                      ) : (
                        <span>No viewpoint image available</span>
                      )}
                      <p>
                        {edit.viewpoint?.capturedAt
                          ? `Captured ${new Date(edit.viewpoint.capturedAt).toLocaleDateString()}`
                          : selectedRoom
                            ? `Existing room view · ${String(selectedRoom.name || selectedRoom.office_number)}`
                            : "Capture a view to start"}
                      </p>
                    </div>
                    {edit.viewpoint ? (
                      <>
                        <p className="muted">
                          Point A captured. Confirm that it shows the intended
                          space.
                        </p>
                        <details>
                          <summary>Advanced details</summary>
                          <p className="muted">
                            Sweep {edit.viewpoint.sweepId} · model{" "}
                            {edit.viewpoint.modelId}
                          </p>
                        </details>
                      </>
                    ) : selectedRoom ? (
                      <p className="muted">
                        This stop already uses the{" "}
                        {String(
                          selectedRoom.office_number || selectedRoom.name,
                        )}{" "}
                        room view as a candidate. Confirm that it shows this
                        stop.
                      </p>
                    ) : (
                      <p className="narrated-manager-needed">
                        Location confirmation pending. This stop stays in the
                        sequence without moving the camera to a guessed
                        location.
                      </p>
                    )}
                    <label>
                      Use an existing room view
                      <select
                        value={
                          edit.viewpoint
                            ? ""
                            : edit.roomId || selectedRoom?.id || ""
                        }
                        onChange={(event) => {
                          updateStop({
                            roomId: event.target.value,
                            viewpoint: undefined,
                            locationReviewed: false,
                            oppositeViewpointReviewed: false,
                            camera: {
                              ...edit.camera,
                              rotationX: undefined,
                              rotationY: undefined,
                            },
                          });
                          setShowCapture(false);
                        }}
                      >
                        <option value="">Choose a room</option>
                        {rooms.map((room) => (
                          <option key={room.id} value={room.id}>
                            {String(room.office_number || room.name || room.id)}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="narrated-manager-quick">
                      <input
                        type="checkbox"
                        disabled={!locationMapped}
                        checked={edit.locationReviewed === true}
                        onChange={(event) =>
                          updateStop({
                            locationReviewed: event.target.checked,
                          })
                        }
                      />
                      I checked that this panorama and camera direction show
                      this tour stop
                    </label>
                    <label>
                      Placement evidence or video timestamp (optional)
                      <textarea
                        rows={2}
                        value={edit.locationReviewNote ?? ""}
                        placeholder="Describe the visible subject or source reference."
                        onChange={(event) =>
                          updateStop({ locationReviewNote: event.target.value })
                        }
                      />
                    </label>
                    {edit.locationReviewed &&
                      selectedPreview?.locationStatus !== "verified" && (
                        <p className="narrated-manager-needed">
                          This saved view is invalid for the active scan or
                          floor. Choose or capture a new view.
                        </p>
                      )}
                    {locationMapped && !showCapture && (
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => setShowCapture(true)}
                      >
                        Capture a different view
                      </button>
                    )}
                    {(!locationMapped || showCapture) && (
                      <div className="narrated-manager-capture">
                        <p className="muted">
                          For a location without a suitable saved room view,
                          choose its floor and capture the current Matterport
                          scene.
                        </p>
                        <label>
                          Floor for a new viewpoint
                          <select
                            value={floorId}
                            onChange={(event) => setFloorId(event.target.value)}
                          >
                            <option value="">Choose floor</option>
                            {floors.map((floor) => (
                              <option key={floor.id} value={floor.id}>
                                {String(floor.name || floor.id)}
                              </option>
                            ))}
                          </select>
                        </label>
                        <button
                          type="button"
                          className="button secondary"
                          disabled={!floorId || dirty}
                          title={
                            dirty
                              ? "Save changes before capturing a viewpoint."
                              : undefined
                          }
                          onClick={() =>
                            onCapture(
                              activeId,
                              edit.titles?.["en-US"] || selected.title,
                              floorId,
                            )
                          }
                        >
                          <MapPin size={16} /> Capture current Matterport view
                        </button>
                      </div>
                    )}
                    {locationMapped && (
                      <div className="narrated-manager-capture">
                        <h4>Point B · Opposite-side viewpoint</h4>
                        <div className="narrated-manager-viewpoint-card">
                          {safeThumbnail(
                            edit.oppositeViewpoint?.thumbnailDataUrl,
                          ) ? (
                            <img
                              src={safeThumbnail(
                                edit.oppositeViewpoint?.thumbnailDataUrl,
                              )}
                              alt="Captured opposite-side Matterport view"
                            />
                          ) : (
                            <span>No viewpoint image available</span>
                          )}
                          <p>
                            {edit.oppositeViewpoint?.capturedAt
                              ? `Captured ${new Date(edit.oppositeViewpoint.capturedAt).toLocaleDateString()}`
                              : "Capture a second view to reveal more of this space"}
                          </p>
                        </div>
                        <p className="muted">
                          Capture a different sweep on the same floor, on the
                          other side of this space. The tour uses two 110° views
                          only after you review this second point.
                        </p>
                        {edit.oppositeViewpoint ? (
                          <>
                            <p className="muted">
                              Point B captured ·{" "}
                              {selectedPreview?.oppositeViewpoint
                                ? "Ready for two-point preview"
                                : "Review needed"}
                            </p>
                            <details>
                              <summary>Advanced details</summary>
                              <p className="muted">
                                Sweep {edit.oppositeViewpoint.sweepId} · model{" "}
                                {edit.oppositeViewpoint.modelId}
                              </p>
                            </details>
                          </>
                        ) : (
                          <p className="narrated-manager-needed">
                            Second scan point needed. The existing one-point
                            tour remains available until this is reviewed.
                          </p>
                        )}
                        <button
                          type="button"
                          className="button secondary"
                          disabled={
                            dirty ||
                            !String(
                              selectedRoom?.floor_id || edit.viewpoint?.floorId,
                            )
                          }
                          title={
                            dirty
                              ? "Save changes before capturing a viewpoint."
                              : undefined
                          }
                          onClick={() =>
                            onCapture(
                              activeId,
                              edit.titles?.["en-US"] || selected.title,
                              String(
                                selectedRoom?.floor_id ||
                                  edit.viewpoint?.floorId,
                              ),
                              "opposite",
                            )
                          }
                        >
                          <MapPin size={16} /> Capture opposite-side view
                        </button>
                        {edit.oppositeViewpoint && (
                          <label className="narrated-manager-quick">
                            <input
                              type="checkbox"
                              checked={edit.oppositeViewpointReviewed === true}
                              onChange={(event) =>
                                updateStop({
                                  oppositeViewpointReviewed:
                                    event.target.checked,
                                })
                              }
                            />
                            I checked that this second sweep is on the other
                            side of the same space
                          </label>
                        )}
                      </div>
                    )}
                  </section>
                </div>
                <div
                  className="narrated-manager-tab-panel"
                  hidden={activeTab !== "Camera"}
                >
                  <label>
                    Camera movement preset
                    <select
                      value={edit.camera?.preset || selectedCameraPlan.preset}
                      onChange={(event) =>
                        updateStop({
                          camera: {
                            ...edit.camera,
                            preset: event.target.value as TourCameraPreset,
                          },
                        })
                      }
                    >
                      {TOUR_CAMERA_PRESETS.map((preset) => (
                        <option key={preset} value={preset}>
                          {preset
                            .split("-")
                            .map(
                              (word) => word[0].toUpperCase() + word.slice(1),
                            )
                            .join(" ")}
                        </option>
                      ))}
                    </select>
                  </label>
                  {edit.camera?.preset === "two-point-cinematic" &&
                    !selectedPreview?.oppositeViewpoint && (
                      <p className="narrated-manager-needed">
                        Review Point B to enable this preset. The preview uses a
                        single-point reveal until then.
                      </p>
                    )}
                  <div className="narrated-manager-camera-fields">
                    <label>
                      Point A rotation (degrees)
                      <input
                        type="number"
                        min={0}
                        max={
                          selectedCameraPlan.preset === "full-space-overview"
                            ? 360
                            : 180
                        }
                        value={
                          edit.camera?.pointADegrees ??
                          selectedCameraPlan.pointADegrees
                        }
                        onChange={(event) =>
                          updateStop({
                            camera: {
                              ...edit.camera,
                              pointADegrees: Number(event.target.value),
                            },
                          })
                        }
                      />
                    </label>
                    {selectedCameraPlan.preset === "two-point-cinematic" && (
                      <label>
                        Point B rotation (degrees)
                        <input
                          type="number"
                          min={0}
                          max={180}
                          value={
                            edit.camera?.pointBDegrees ??
                            selectedCameraPlan.pointBDegrees
                          }
                          onChange={(event) =>
                            updateStop({
                              camera: {
                                ...edit.camera,
                                pointBDegrees: Number(event.target.value),
                              },
                            })
                          }
                        />
                      </label>
                    )}
                    <label>
                      Rotation direction
                      <select
                        value={
                          edit.camera?.direction ?? selectedCameraPlan.direction
                        }
                        onChange={(event) =>
                          updateStop({
                            camera: {
                              ...edit.camera,
                              direction:
                                Number(event.target.value) === -1 ? -1 : 1,
                            },
                          })
                        }
                      >
                        <option value={1}>Turn right</option>
                        <option value={-1}>Turn left</option>
                      </select>
                    </label>
                    <label>
                      Rotation duration (seconds; 0 follows narration)
                      <input
                        type="number"
                        min={0}
                        max={120}
                        step={0.5}
                        value={(edit.camera?.rotationDurationMs ?? 0) / 1000}
                        onChange={(event) =>
                          updateStop({
                            camera: {
                              ...edit.camera,
                              rotationDurationMs: Math.max(
                                0,
                                Math.min(
                                  120_000,
                                  Number(event.target.value) * 1000,
                                ),
                              ),
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Final view hold (seconds)
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.5}
                        value={(edit.camera?.finalHoldMs ?? 0) / 1000}
                        onChange={(event) =>
                          updateStop({
                            camera: {
                              ...edit.camera,
                              finalHoldMs: Math.max(
                                0,
                                Math.min(
                                  10_000,
                                  Number(event.target.value) * 1000,
                                ),
                              ),
                            },
                          })
                        }
                      />
                    </label>
                  </div>
                  <section
                    className="narrated-manager-timeline"
                    aria-label="Camera and narration timeline"
                  >
                    <h4>Stop timeline</h4>
                    <div className="narrated-manager-timeline-tracks">
                      <div className="narrated-manager-timeline-track">
                        <strong>Camera</strong>
                        <div
                          className="narrated-manager-timeline-bars"
                          aria-label="Camera sequence"
                        >
                          <span>Arrival</span>
                          {selectedCameraPlan.preset !== "static-focus" &&
                            selectedCameraPlan.preset !== "reduced-motion" && (
                              <span>Point A</span>
                            )}
                          {selectedCameraPlan.preset ===
                            "two-point-cinematic" && (
                            <>
                              <span>Travel</span>
                              <span>Point B</span>
                            </>
                          )}
                          <span>Hold</span>
                        </div>
                      </div>
                      <div className="narrated-manager-timeline-track">
                        <strong>Voice</strong>
                        <div className="narrated-manager-timeline-bars narrated-manager-timeline-voice">
                          <span>
                            {selectedPreview?.tracks[language]?.durationMs
                              ? `${(selectedPreview.tracks[language]!.durationMs / 1000).toFixed(1)}s measured`
                              : "Duration measured at playback"}
                          </span>
                        </div>
                      </div>
                      <div className="narrated-manager-timeline-track">
                        <strong>Subtitles</strong>
                        <div className="narrated-manager-timeline-bars narrated-manager-timeline-subtitles">
                          <span>Follow narration</span>
                        </div>
                      </div>
                      <div className="narrated-manager-timeline-track">
                        <strong>Events</strong>
                        <div className="narrated-manager-timeline-bars narrated-manager-timeline-events">
                          <span>Arrive</span>
                          <span>Narrate</span>
                          <span>Next stop after both finish</span>
                        </div>
                      </div>
                    </div>
                    <ol>
                      <li>
                        Arrive at Point A ·{" "}
                        {(
                          (edit.camera?.transitionDurationMs ?? 2200) / 1000
                        ).toFixed(1)}
                        s
                      </li>
                      {selectedCameraPlan.preset === "two-point-cinematic" && (
                        <li>
                          Frame the first view · gentle zoom where supported
                        </li>
                      )}
                      {!(
                        [
                          "static-focus",
                          "storytelling-focus",
                          "reduced-motion",
                        ] as string[]
                      ).includes(selectedCameraPlan.preset) && (
                        <li>
                          Point A rotation · {selectedCameraPlan.pointADegrees}°
                        </li>
                      )}
                      {selectedCameraPlan.preset === "two-point-cinematic" && (
                        <>
                          <li>Travel to Point B · 1.8s target</li>
                          <li>
                            Point B rotation ·{" "}
                            {selectedCameraPlan.pointBDegrees}°
                          </li>
                        </>
                      )}
                      <li>
                        Final hold ·{" "}
                        {(selectedCameraPlan.finalHoldMs / 1000).toFixed(1)}s
                      </li>
                    </ol>
                    <p>
                      Voice:{" "}
                      {selectedPreview?.tracks[language]?.durationMs
                        ? `${(selectedPreview.tracks[language]!.durationMs / 1000).toFixed(1)}s recorded`
                        : "duration measured during preview"}
                      . Subtitles follow the narration script. Rotation timing
                      follows narration unless you set a duration.
                    </p>
                  </section>
                  <label className="narrated-manager-quick">
                    <input
                      type="checkbox"
                      checked={!edit.cameraCueReviewRequired}
                      onChange={(event) =>
                        updateStop({
                          cameraCueReviewRequired: !event.target.checked,
                        })
                      }
                    />
                    I reviewed camera movement against the current narration
                  </label>
                  <details className="narrated-manager-advanced">
                    <summary>Camera framing and movement</summary>
                    <p className="muted">
                      Heading and tilt focus the selected panorama. The
                      narration movement can pan and use a gentle optical zoom
                      in and out. Check the framing again after changing it.
                      Reduced motion skips animated movement.
                    </p>
                    <label>
                      Camera heading (degrees)
                      <input
                        type="number"
                        min={-360}
                        max={360}
                        step={1}
                        disabled={!locationMapped}
                        value={
                          edit.camera?.rotationY ??
                          edit.viewpoint?.rotationY ??
                          (selectedView ? Number(selectedView.rotation_y) : "")
                        }
                        onChange={(event) =>
                          updateStop({
                            locationReviewed: false,
                            camera: {
                              ...edit.camera,
                              rotationY:
                                event.target.value === ""
                                  ? undefined
                                  : Number(event.target.value),
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Camera tilt (degrees)
                      <input
                        type="number"
                        min={-90}
                        max={90}
                        step={1}
                        disabled={!locationMapped}
                        value={
                          edit.camera?.rotationX ??
                          edit.viewpoint?.rotationX ??
                          (selectedView ? Number(selectedView.rotation_x) : "")
                        }
                        onChange={(event) =>
                          updateStop({
                            locationReviewed: false,
                            camera: {
                              ...edit.camera,
                              rotationX:
                                event.target.value === ""
                                  ? undefined
                                  : Number(event.target.value),
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Arrival transition (seconds)
                      <input
                        type="number"
                        min={0.5}
                        max={8}
                        step={0.1}
                        value={
                          (edit.camera?.transitionDurationMs ?? 2200) / 1000
                        }
                        onChange={(event) =>
                          updateStop({
                            camera: {
                              ...edit.camera,
                              transitionDurationMs: Math.max(
                                500,
                                Math.min(
                                  8000,
                                  Number(event.target.value) * 1000,
                                ),
                              ),
                            },
                          })
                        }
                      />
                    </label>
                    <label>
                      Pause before narration (seconds)
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step={0.1}
                        value={(edit.camera?.pauseMs ?? 500) / 1000}
                        onChange={(event) =>
                          updateStop({
                            camera: {
                              ...edit.camera,
                              pauseMs: Math.max(
                                0,
                                Math.min(
                                  10000,
                                  Number(event.target.value) * 1000,
                                ),
                              ),
                            },
                          })
                        }
                      />
                    </label>
                    <label className="narrated-manager-quick">
                      <input
                        type="checkbox"
                        disabled={!locationMapped}
                        checked={Boolean(edit.camera?.cue)}
                        onChange={(event) =>
                          updateStop({
                            locationReviewed: false,
                            camera: {
                              ...edit.camera,
                              cue: event.target.checked
                                ? {
                                    atMs: 0,
                                    segmentIndex: 0,
                                    horizontalDegrees: 15,
                                    verticalDegrees: 0,
                                    speedDegreesPerSecond: 5,
                                  }
                                : undefined,
                            },
                          })
                        }
                      />
                      Camera movement at the start of narration
                    </label>
                    {edit.camera?.cue && (
                      <>
                        <label>
                          Horizontal pan (degrees)
                          <input
                            type="number"
                            min={-45}
                            max={45}
                            step={1}
                            value={edit.camera.cue.horizontalDegrees}
                            onChange={(event) =>
                              updateStop({
                                locationReviewed: false,
                                camera: {
                                  ...edit.camera,
                                  cue: {
                                    ...edit.camera!.cue!,
                                    horizontalDegrees: Math.max(
                                      -45,
                                      Math.min(45, Number(event.target.value)),
                                    ),
                                  },
                                },
                              })
                            }
                          />
                        </label>
                        <label>
                          Vertical pan (degrees)
                          <input
                            type="number"
                            min={-20}
                            max={20}
                            step={1}
                            value={edit.camera.cue.verticalDegrees}
                            onChange={(event) =>
                              updateStop({
                                locationReviewed: false,
                                camera: {
                                  ...edit.camera,
                                  cue: {
                                    ...edit.camera!.cue!,
                                    verticalDegrees: Math.max(
                                      -20,
                                      Math.min(20, Number(event.target.value)),
                                    ),
                                  },
                                },
                              })
                            }
                          />
                        </label>
                        <label>
                          Pan speed (degrees per second)
                          <input
                            type="number"
                            min={1}
                            max={10}
                            step={1}
                            value={edit.camera.cue.speedDegreesPerSecond}
                            onChange={(event) =>
                              updateStop({
                                locationReviewed: false,
                                camera: {
                                  ...edit.camera,
                                  cue: {
                                    ...edit.camera!.cue!,
                                    speedDegreesPerSecond: Math.max(
                                      1,
                                      Math.min(10, Number(event.target.value)),
                                    ),
                                  },
                                },
                              })
                            }
                          />
                        </label>
                        <label className="narrated-manager-quick">
                          <input
                            type="checkbox"
                            checked={Boolean(edit.camera.cue.zoom)}
                            onChange={(event) =>
                              updateStop({
                                locationReviewed: false,
                                camera: {
                                  ...edit.camera,
                                  cue: {
                                    ...edit.camera!.cue!,
                                    zoom: event.target.checked
                                      ? {
                                          level: 1.4,
                                          inMs: 1200,
                                          holdMs: 1500,
                                          outMs: 1200,
                                        }
                                      : undefined,
                                  },
                                },
                              })
                            }
                          />
                          Zoom in on the focus, then return to a wide view
                        </label>
                        {edit.camera.cue.zoom && (
                          <>
                            <label>
                              Zoom level
                              <input
                                type="number"
                                min={1.1}
                                max={1.8}
                                step={0.1}
                                value={edit.camera.cue.zoom.level}
                                onChange={(event) =>
                                  updateStop({
                                    locationReviewed: false,
                                    camera: {
                                      ...edit.camera,
                                      cue: {
                                        ...edit.camera!.cue!,
                                        zoom: {
                                          ...edit.camera!.cue!.zoom!,
                                          level: Math.max(
                                            1.1,
                                            Math.min(
                                              1.8,
                                              Number(event.target.value),
                                            ),
                                          ),
                                        },
                                      },
                                    },
                                  })
                                }
                              />
                            </label>
                            {(
                              [
                                ["Zoom in duration (seconds)", "inMs", 0.4, 5],
                                ["Focus hold (seconds)", "holdMs", 0, 10],
                                [
                                  "Zoom out duration (seconds)",
                                  "outMs",
                                  0.4,
                                  5,
                                ],
                              ] as const
                            ).map(([label, field, min, max]) => (
                              <label key={field}>
                                {label}
                                <input
                                  type="number"
                                  min={min}
                                  max={max}
                                  step={0.1}
                                  value={edit.camera!.cue!.zoom![field] / 1000}
                                  onChange={(event) =>
                                    updateStop({
                                      locationReviewed: false,
                                      camera: {
                                        ...edit.camera,
                                        cue: {
                                          ...edit.camera!.cue!,
                                          zoom: {
                                            ...edit.camera!.cue!.zoom!,
                                            [field]: Math.max(
                                              min * 1000,
                                              Math.min(
                                                max * 1000,
                                                Number(event.target.value) *
                                                  1000,
                                              ),
                                            ),
                                          },
                                        },
                                      },
                                    })
                                  }
                                />
                              </label>
                            ))}
                          </>
                        )}
                      </>
                    )}
                  </details>
                </div>
                <div
                  className="narrated-manager-tab-panel"
                  hidden={activeTab !== "Review"}
                >
                  <section
                    className="narrated-manager-readiness"
                    aria-label="Stop publishing readiness"
                  >
                    <h4>Publishing readiness</h4>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Viewpoints")}
                    >
                      {selectedPreview?.locationStatus === "verified"
                        ? "✓"
                        : "○"}{" "}
                      Primary viewpoint{" "}
                      {selectedPreview?.locationStatus === "verified"
                        ? "reviewed"
                        : "needs review"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Viewpoints")}
                    >
                      {!requiresPointB || selectedPreview?.oppositeViewpoint
                        ? "✓"
                        : "○"}{" "}
                      Secondary viewpoint{" "}
                      {requiresPointB
                        ? selectedPreview?.oppositeViewpoint
                          ? "reviewed"
                          : "needed for this preset"
                        : "not required for this preset"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Camera")}
                    >
                      {edit.cameraCueReviewRequired ? "○" : "✓"} Camera movement{" "}
                      {edit.cameraCueReviewRequired
                        ? "needs review after the script changed"
                        : "ready for preview"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Narration")}
                    >
                      {TOUR_LANGUAGES.every((code) =>
                        Boolean(
                          (
                            edit.scripts?.[code] ?? selected.scripts[code]
                          )?.trim(),
                        ),
                      )
                        ? "✓"
                        : "○"}{" "}
                      Seven language scripts{" "}
                      {TOUR_LANGUAGES.every((code) =>
                        Boolean(
                          (
                            edit.scripts?.[code] ?? selected.scripts[code]
                          )?.trim(),
                        ),
                      )
                        ? "drafted · client review needed"
                        : "incomplete"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab("Narration")}
                    >
                      ○ Approved male and female audio and timed subtitles
                      pending
                    </button>
                    <p>
                      Publishing remains unavailable until an approved server
                      draft, audio, captions, permissions, and transactional
                      publish workflow are in place.
                    </p>
                  </section>
                  <details className="narrated-manager-advanced">
                    <summary>
                      More options: description and accessibility
                    </summary>
                    <p className="muted">
                      These fields are optional while reviewing the
                      browser-voice draft.
                    </p>
                    <label>
                      Short visitor description
                      <textarea
                        rows={3}
                        value={
                          edit.descriptions?.[language] ??
                          edit.scripts?.[language] ??
                          selected.scripts[language]
                        }
                        onChange={(event) =>
                          updateText("descriptions", event.target.value)
                        }
                      />
                    </label>
                    <label>
                      Audio description for accessibility
                      <textarea
                        rows={3}
                        value={edit.audioDescriptions?.[language] ?? ""}
                        onChange={(event) =>
                          updateText("audioDescriptions", event.target.value)
                        }
                      />
                    </label>
                    <p className="muted">
                      An audio description explains the visual scene for
                      visitors who cannot see it. It is separate from the spoken
                      tour script.
                    </p>
                    <p className="muted">
                      {edit.audio?.[language]
                        ? `Draft recorded audio: ${edit.audio[language]?.durationMs} ms · approval pending.`
                        : "Browser voice is used for this preview. Recorded audio upload will be available after the database and approval workflow is ready."}
                    </p>
                  </details>
                </div>
              </>
            ) : (
              <p className="muted">
                Create a stop to start editing this draft tour.
              </p>
            )}
          </div>
        </div>
        {message && <p role="status">{message}</p>}
      </div>
    </Modal>
  );
}
