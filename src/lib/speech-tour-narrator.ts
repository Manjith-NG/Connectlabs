import type {
  NarrationCallbacks,
  NarrationDriver,
} from "./guided-tour-controller";
import type { TourLanguage, TourTrack } from "./narrated-tour";
import { readTourVoicePreference } from "./tour-voice-preferences";
import {
  getTourVoiceChoices,
  resolveTourVoiceProfile,
} from "./tour-voice-catalog";

export function speechSegments(script: string) {
  return script
    .trim()
    .split(/(?<=[.!?。！？؟])\s+|\n+/u)
    .map((segment) => segment.trim())
    .filter(Boolean);
}

export function selectTourVoice(
  voices: SpeechSynthesisVoice[],
  language: TourLanguage,
  preferredVoiceURI = "",
) {
  const profile = resolveTourVoiceProfile(voices, language, preferredVoiceURI);
  return getTourVoiceChoices(voices, language).find(
    (choice) => choice.profile === profile,
  )?.voice;
}

export function createSpeechTourNarrator(
  synthesis: SpeechSynthesis | undefined = window.speechSynthesis,
  Utterance:
    | typeof SpeechSynthesisUtterance
    | undefined = window.SpeechSynthesisUtterance,
  getPreferredVoiceURI: (
    language: TourLanguage,
  ) => string = readTourVoicePreference,
): NarrationDriver {
  let track: TourTrack | null = null;
  let language: TourLanguage = "en-US";
  let callbacks: NarrationCallbacks | null = null;
  let segments: string[] = [];
  let index = 0;
  let generation = 0;
  let current: SpeechSynthesisUtterance | null = null;
  let pending: Promise<void> | null = null;
  let resolvePending: (() => void) | null = null;
  let rejectPending: ((error: Error) => void) | null = null;
  let muted = false;
  let volume = 1;
  let paused = false;
  let cancelVoiceWait: (() => void) | null = null;

  function settle(error?: Error) {
    if (error) rejectPending?.(error);
    else resolvePending?.();
    resolvePending = null;
    rejectPending = null;
    pending = null;
  }
  function stop() {
    generation++;
    cancelVoiceWait?.();
    current = null;
    paused = false;
    synthesis?.cancel();
    settle();
    callbacks?.onCaption("");
  }
  function runSegment(token: number) {
    if (
      token !== generation ||
      !callbacks?.isCurrent() ||
      !track ||
      !synthesis ||
      !Utterance
    )
      return;
    if (index >= segments.length) {
      callbacks.onCaption("");
      settle();
      return;
    }
    const segmentIndex = index;
    const utterance = new Utterance(segments[segmentIndex]);
    utterance.lang = language;
    utterance.rate = 0.94;
    utterance.volume = muted ? 0 : volume;
    // Fetch voices and the preference for every sentence: mobile Safari can
    // populate its voices late, and changing the voice need not restart a tour.
    const voice = selectTourVoice(
      synthesis.getVoices(),
      language,
      getPreferredVoiceURI(language),
    );
    if (!voice) {
      settle(
        new Error(
          "The selected narration voice is unavailable on this device. Choose another voice or continue without voice.",
        ),
      );
      return;
    }
    utterance.voice = voice;
    current = utterance;
    let cameraPending: Promise<boolean> = Promise.resolve(true);
    utterance.onstart = () => {
      if (token !== generation || current !== utterance) return;
      callbacks?.onCaption(segments[segmentIndex]);
      // A draft voice has no reliable timebase. Segment starts are real Web
      // Speech events, so preview cues use a language-specific segment index.
      const cue = track?.cues.find(
        (item) => item.segmentIndex === segmentIndex,
      );
      if (cue && callbacks) cameraPending = callbacks.onCue(cue);
    };
    utterance.onend = () => {
      if (token !== generation || current !== utterance) return;
      current = null;
      void cameraPending
        .then((success) => {
          if (token !== generation) return;
          if (!success) {
            settle(new Error("Camera movement could not finish."));
            return;
          }
          index++;
          if (paused) return;
          runSegment(token);
        })
        .catch(() => {
          if (token === generation)
            settle(new Error("Camera movement could not finish."));
        });
    };
    utterance.onerror = (event) => {
      if (token !== generation || current !== utterance) return;
      current = null;
      const blocked = event.error === "not-allowed";
      settle(
        blocked
          ? new DOMException("Voice playback was blocked.", "NotAllowedError")
          : new Error(
              "Browser voice playback failed. Retry or skip this stop.",
            ),
      );
    };
    synthesis.speak(utterance);
  }
  return {
    async prepare(nextTrack, nextLanguage, nextCallbacks) {
      stop();
      if (!synthesis || !Utterance)
        throw new Error(
          "Browser voice narration is unavailable on this device.",
        );
      track = nextTrack;
      language = nextLanguage;
      callbacks = nextCallbacks;
      segments = speechSegments(track.narration);
      index = 0;
      if (!segments.length)
        throw new Error("This stop has no draft narration script.");
      const token = generation;
      if (!synthesis.getVoices().length) {
        await new Promise<void>((resolve) => {
          let timer: ReturnType<typeof setTimeout>;
          const finish = () => {
            clearTimeout(timer);
            synthesis.removeEventListener?.("voiceschanged", changed);
            cancelVoiceWait = null;
            resolve();
          };
          const changed = () => {
            if (synthesis.getVoices().length) finish();
          };
          cancelVoiceWait = finish;
          synthesis.addEventListener?.("voiceschanged", changed);
          timer = setTimeout(finish, 1200);
          changed();
        });
      }
      if (token !== generation || !nextCallbacks.isCurrent()) return;
      if (
        !selectTourVoice(
          synthesis.getVoices(),
          language,
          getPreferredVoiceURI(language),
        )
      )
        throw new Error(
          "The selected narration voice is unavailable on this device. Choose another voice or continue without voice.",
        );
    },
    play() {
      if (!track || !callbacks)
        return Promise.reject(new Error("Narration is not ready."));
      if (pending) return pending;
      const playing = new Promise<void>((resolve, reject) => {
        resolvePending = resolve;
        rejectPending = reject;
      });
      pending = playing;
      paused = false;
      runSegment(generation);
      return playing;
    },
    pause() {
      if (!pending) return;
      paused = true;
      synthesis?.pause();
    },
    resume() {
      if (!pending) return this.play();
      paused = false;
      synthesis?.resume();
      if (!current) runSegment(generation);
      return pending;
    },
    stop,
    setMuted(next) {
      muted = next;
      if (current) current.volume = muted ? 0 : volume;
    },
    setVolume(next) {
      volume = next;
      if (current) current.volume = muted ? 0 : volume;
    },
    dispose: stop,
  };
}
