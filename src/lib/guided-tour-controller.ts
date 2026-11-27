import {
  hasVerifiedNarratedLocation,
  knownTourDuration,
  type NarratedTour,
  type NarratedTourPhase,
  type NarratedTourSnapshot,
  type NarratedTourStop,
  type TourCameraCue,
  type TourLanguage,
  type TourTrack,
} from "./narrated-tour";

export type NarrationCallbacks = {
  isCurrent: () => boolean;
  onCaption: (caption: string) => void;
  onProgress: (currentMs: number) => void;
  onCue: (cue: TourCameraCue) => Promise<boolean>;
};

// The controller owns one narration driver. A browser voice preview and an
// approved recorded track implement the same contract; neither starts a
// second Matterport viewer or chooses a location on its own.
export type NarrationDriver = {
  prepare: (
    track: TourTrack,
    language: TourLanguage,
    callbacks: NarrationCallbacks,
  ) => Promise<void>;
  play: () => Promise<void>;
  /** Measured for audio files; estimated for device speech. */
  getDurationMs?: () => number | null;
  pause: () => void;
  resume: () => Promise<void>;
  stop: () => void;
  setMuted: (muted: boolean) => void;
  setVolume: (volume: number) => void;
  dispose: () => void;
};

type TourEvent =
  | "guided_tour_started"
  | "guided_tour_language_selected"
  | "guided_tour_stop_arrived"
  | "guided_tour_narration_started"
  | "guided_tour_narration_completed"
  | "guided_tour_stop_completed"
  | "guided_tour_stop_skipped"
  | "guided_tour_paused"
  | "guided_tour_resumed"
  | "guided_tour_completed"
  | "guided_tour_exited"
  | "guided_tour_error";

export function createGuidedTourController({
  tour,
  language,
  narrator,
  navigate,
  cameraCue,
  cameraOrbit,
  onEvent,
}: {
  tour: NarratedTour;
  language: TourLanguage;
  narrator: NarrationDriver;
  navigate: (
    stop: NarratedTourStop,
    isCurrent: () => boolean,
  ) => Promise<boolean>;
  cameraCue: (cue: TourCameraCue, isCurrent: () => boolean) => Promise<boolean>;
  cameraOrbit?: (
    stop: NarratedTourStop,
    durationMs: number,
    getProgress: () => number,
    onProgress: (degrees: number) => void,
    isCurrent: () => boolean,
    cue?: TourCameraCue,
    getNarrationMs?: () => number,
  ) => Promise<boolean>;
  onEvent?: (event: TourEvent, stop?: NarratedTourStop) => void;
}) {
  let generation = 0;
  let playbackRun = 0;
  let arrived = false;
  let prepared = false;
  let voiceDisabled = false;
  let disposed = false;
  let orbitDegrees = 0;
  let voiceCompleted = false;
  let cancelOrbitWait: (() => void) | null = null;
  const listeners = new Set<() => void>();
  let snapshot: NarratedTourSnapshot = {
    phase: "idle",
    index: -1,
    language,
    currentMs: 0,
    durationMs: knownTourDuration(tour, language),
    caption: "",
    error: null,
    muted: false,
    volume: 1,
    captionsVisible: true,
  };
  const publish = (update: Partial<NarratedTourSnapshot>) => {
    snapshot = { ...snapshot, ...update };
    listeners.forEach((listener) => listener());
  };
  const current = () => tour.stops[snapshot.index];
  const isCurrent = (token: number) =>
    !disposed && generation === token && snapshot.phase !== "exited";
  const invalidate = () => {
    generation++;
    playbackRun++;
    cancelOrbitWait?.();
    cancelOrbitWait = null;
    prepared = false;
    narrator.stop();
  };
  const fail = (message: string) => {
    narrator.stop();
    onEvent?.("guided_tour_error", current());
    publish({ phase: "error", error: message, caption: "" });
  };

  async function narrate(token: number, stayPaused = false) {
    const stop = current();
    const track = stop?.tracks[snapshot.language];
    if (!stop || !track || (!track.narration.trim() && !track.storagePath)) {
      narrator.stop();
      publish({
        phase: "content-pending",
        currentMs: 0,
        caption: "",
        error: null,
      });
      return;
    }
    publish({ phase: "loading-audio", currentMs: 0, caption: "", error: null });
    const callbacks: NarrationCallbacks = {
      isCurrent: () => isCurrent(token),
      onCaption: (caption) => {
        if (isCurrent(token)) publish({ caption });
      },
      onProgress: (currentMs) => {
        if (isCurrent(token)) publish({ currentMs });
      },
      onCue: (cue) => cameraCue(cue, () => isCurrent(token)),
    };
    try {
      await narrator.prepare(track, snapshot.language, callbacks);
      if (!isCurrent(token)) return;
      prepared = true;
      if (stayPaused || snapshot.phase === "paused") {
        publish({ phase: "paused" });
        return;
      }
      await playPrepared(token);
    } catch (error) {
      if (isCurrent(token))
        fail(
          error instanceof Error
            ? error.message
            : "Narration could not be loaded.",
        );
    }
  }

  async function playPrepared(token: number, resume = false) {
    const run = ++playbackRun;
    publish({ phase: "awaiting-play", error: null });
    try {
      const done = voiceCompleted
        ? Promise.resolve()
        : resume
          ? narrator.resume()
          : narrator.play();
      // A blocked browser play rejects. The button remains available until
      // the visitor explicitly asks to play the voice again.
      await Promise.resolve();
      if (!isCurrent(token) || run !== playbackRun) return;
      publish({ phase: "narrating", error: null });
      onEvent?.(
        resume ? "guided_tour_resumed" : "guided_tour_narration_started",
        current(),
      );
      const stop = current();
      const orbitDurationMs =
        narrator.getDurationMs?.() ||
        stop?.tracks[snapshot.language]?.durationMs ||
        30_000;
      const orbit =
        cameraOrbit && stop
          ? cameraOrbit(
              stop,
              orbitDurationMs,
              () => orbitDegrees,
              (degrees) => {
                if (isCurrent(token)) orbitDegrees = degrees;
              },
              () =>
                isCurrent(token) &&
                run === playbackRun &&
                snapshot.phase === "narrating",
              stop.tracks[snapshot.language]?.cues[0],
              () => snapshot.currentMs,
            ).catch(() => false)
          : Promise.resolve(true);
      await done;
      if (!isCurrent(token) || run !== playbackRun) return;
      voiceCompleted = true;
      const cancelled = new Promise<boolean>((resolve) => {
        cancelOrbitWait = () => resolve(false);
      });
      const orbitFinished = await Promise.race([orbit, cancelled]);
      cancelOrbitWait = null;
      if (
        !isCurrent(token) ||
        run !== playbackRun ||
        snapshot.phase !== "narrating"
      )
        return;
      if (!orbitFinished) {
        fail("The camera rotation could not finish. Retry this stop.");
        return;
      }
      onEvent?.("guided_tour_narration_completed", current());
      onEvent?.("guided_tour_stop_completed", current());
      if (snapshot.index + 1 < tour.stops.length)
        await move(snapshot.index + 1, "automatic");
      else {
        onEvent?.("guided_tour_completed", current());
        publish({
          phase: "completed",
          caption: "",
          currentMs: trackDuration(),
        });
      }
    } catch (error) {
      if (!isCurrent(token) || run !== playbackRun) return;
      if (error instanceof DOMException && error.name === "NotAllowedError")
        publish({
          phase: "awaiting-play",
          error: "Tap Play Voice to start narration.",
        });
      else
        fail(
          error instanceof Error ? error.message : "Narration playback failed.",
        );
    }
  }
  const trackDuration = () =>
    current()?.tracks[snapshot.language]?.durationMs || 0;

  async function move(index: number, reason: "start" | "manual" | "automatic") {
    const stop = tour.stops[index];
    if (!stop || disposed) return;
    invalidate();
    arrived = false;
    orbitDegrees = 0;
    voiceCompleted = false;
    const token = generation;
    publish({
      phase: "navigating",
      index,
      currentMs: 0,
      caption: "",
      error: null,
    });
    if (reason === "start") onEvent?.("guided_tour_started", stop);
    if (reason === "manual" && snapshot.index >= 0)
      onEvent?.("guided_tour_stop_skipped", stop);
    if (!hasVerifiedNarratedLocation(stop)) {
      publish({ phase: "pending-location" });
      return;
    }
    try {
      const reached = await navigate(stop, () => isCurrent(token));
      if (!isCurrent(token)) return;
      if (!reached) {
        fail("The saved Matterport location could not be reached.");
        return;
      }
      arrived = true;
      onEvent?.("guided_tour_stop_arrived", stop);
      if (voiceDisabled) publish({ phase: "silent", caption: "" });
      else await narrate(token);
    } catch {
      if (isCurrent(token))
        fail("The saved Matterport location could not be reached.");
    }
  }

  function pause() {
    if (!["navigating", "narrating", "loading-audio"].includes(snapshot.phase))
      return;
    playbackRun++;
    cancelOrbitWait?.();
    cancelOrbitWait = null;
    narrator.pause();
    if (snapshot.phase === "navigating" || snapshot.phase === "loading-audio") {
      invalidate();
      if (snapshot.phase === "navigating") arrived = false;
    }
    publish({ phase: "paused" });
    onEvent?.("guided_tour_paused", current());
  }
  async function resume() {
    if (snapshot.phase !== "paused" && snapshot.phase !== "awaiting-play")
      return;
    if (!arrived) {
      await move(snapshot.index, "automatic");
      return;
    }
    if (!prepared) {
      await narrate(generation);
      return;
    }
    await playPrepared(generation, snapshot.phase === "paused");
  }
  async function changeLanguage(next: TourLanguage) {
    if (disposed || snapshot.phase === "exited" || next === snapshot.language)
      return;
    const previousPhase = snapshot.phase;
    invalidate();
    orbitDegrees = 0;
    voiceCompleted = false;
    publish({
      language: next,
      durationMs: knownTourDuration(tour, next),
      caption: "",
      currentMs: 0,
      error: null,
    });
    onEvent?.("guided_tour_language_selected", current());
    if (snapshot.index < 0 || snapshot.phase === "completed") return;
    if (!arrived) await move(snapshot.index, "automatic");
    else if (voiceDisabled) publish({ phase: "silent" });
    else await narrate(generation, previousPhase === "paused");
  }
  function exit() {
    if (disposed || snapshot.phase === "exited") return;
    invalidate();
    onEvent?.("guided_tour_exited", current());
    publish({ phase: "exited", caption: "", error: null });
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => move(0, "start"),
    startWithoutVoice: () => {
      voiceDisabled = true;
      return move(0, "start");
    },
    next: () => move(snapshot.index + 1, "manual"),
    previous: () => move(snapshot.index - 1, "manual"),
    goTo: (index: number) => move(index, "manual"),
    replay: () => move(Math.max(0, snapshot.index), "manual"),
    pause,
    resume,
    playVoice: resume,
    changeLanguage,
    continueWithoutVoice: () => {
      voiceDisabled = true;
      narrator.stop();
      publish({
        phase: arrived ? "silent" : "pending-location",
        caption: "",
        error: null,
      });
    },
    setMuted: (muted: boolean) => {
      narrator.setMuted(muted);
      publish({ muted });
    },
    setVolume: (volume: number) => {
      const safe = Math.max(0, Math.min(1, volume));
      narrator.setVolume(safe);
      publish({ volume: safe });
    },
    setCaptionsVisible: (captionsVisible: boolean) =>
      publish({ captionsVisible }),
    exit,
    dispose: () => {
      exit();
      disposed = true;
      narrator.dispose();
      listeners.clear();
    },
  };
}
