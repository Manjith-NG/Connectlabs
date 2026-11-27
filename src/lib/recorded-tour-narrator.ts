import type {
  NarrationCallbacks,
  NarrationDriver,
} from "./guided-tour-controller";
import type { TourLanguage, TourTrack } from "./narrated-tour";

export function createRecordedTourNarrator(
  resolveUrl: (storagePath: string) => Promise<string>,
  audio: HTMLAudioElement = new Audio(),
): NarrationDriver {
  audio.preload = "metadata";
  let track: TourTrack | null = null;
  let callbacks: NarrationCallbacks | null = null;
  let cueIndex = 0;
  let cuePending: Promise<void> | null = null;
  let ended = false;
  let token = 0;
  let pending: Promise<void> | null = null;
  let resolvePending: (() => void) | null = null;
  let rejectPending: ((error: Error) => void) | null = null;

  function settle(error?: Error) {
    if (error) rejectPending?.(error);
    else resolvePending?.();
    resolvePending = null;
    rejectPending = null;
    pending = null;
  }
  function stop() {
    token++;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    cueIndex = 0;
    cuePending = null;
    ended = false;
    settle();
    callbacks?.onCaption("");
  }
  function drainCues() {
    if (!track || !callbacks || cuePending || !callbacks.isCurrent()) return;
    const cue = track.cues[cueIndex];
    if (!cue || cue.atMs > audio.currentTime * 1000 + 25) {
      if (ended) {
        if (cue)
          settle(
            new Error("The narration ended before an approved camera cue."),
          );
        else settle();
      }
      return;
    }
    const currentToken = token;
    cuePending = callbacks
      .onCue(cue)
      .then((success) => {
        if (currentToken !== token) return;
        cuePending = null;
        if (!success) {
          audio.pause();
          settle(new Error("Camera movement could not finish."));
          return;
        }
        cueIndex++;
        drainCues();
      })
      .catch(() => {
        if (currentToken !== token) return;
        cuePending = null;
        audio.pause();
        settle(new Error("Camera movement could not finish."));
      });
  }
  const onTime = () => {
    if (!track || !callbacks?.isCurrent()) return;
    const currentMs = Math.max(0, audio.currentTime * 1000);
    callbacks.onProgress(currentMs);
    callbacks.onCaption(
      track.captions.find(
        (cue) => cue.startMs <= currentMs && currentMs < cue.endMs,
      )?.text || "",
    );
    drainCues();
  };
  const onEnded = () => {
    ended = true;
    onTime();
    drainCues();
  };
  const onError = () => {
    if (pending)
      settle(
        new Error("Narration could not be loaded. Retry or skip this stop."),
      );
  };
  audio.addEventListener("timeupdate", onTime);
  audio.addEventListener("ended", onEnded);
  audio.addEventListener("error", onError);

  async function play() {
    if (!track || !callbacks) throw new Error("Narration is not ready.");
    if (!pending)
      pending = new Promise<void>((resolve, reject) => {
        resolvePending = resolve;
        rejectPending = reject;
      });
    const completion = pending;
    try {
      await audio.play();
      drainCues();
    } catch (error) {
      const failure =
        error instanceof Error
          ? error
          : new Error("Narration playback was blocked.");
      settle();
      throw failure;
    }
    return completion;
  }
  return {
    async prepare(
      nextTrack: TourTrack,
      _language: TourLanguage,
      nextCallbacks,
    ) {
      stop();
      if (!nextTrack.storagePath)
        throw new Error("No approved audio is available for this stop.");
      const currentToken = token;
      const url = await resolveUrl(nextTrack.storagePath);
      if (currentToken !== token) return;
      track = nextTrack;
      callbacks = nextCallbacks;
      audio.src = url;
      audio.currentTime = 0;
    },
    play,
    pause: () => audio.pause(),
    resume: play,
    stop,
    setMuted: (muted) => {
      audio.muted = muted;
    },
    setVolume: (volume) => {
      audio.volume = volume;
    },
    dispose: () => {
      stop();
      audio.removeEventListener("timeupdate", onTime);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("error", onError);
    },
  };
}
