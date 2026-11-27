import { describe, expect, it, vi } from "vitest";
import {
  createGuidedTourController,
  type NarrationCallbacks,
  type NarrationDriver,
} from "./guided-tour-controller";
import {
  knownTourDuration,
  tourLocale,
  type NarratedTour,
  type NarratedTourStop,
  type TourTrack,
} from "./narrated-tour";
import { speechSegments } from "./speech-tour-narrator";

const track = (title: string): TourTrack => ({
  storagePath: "",
  durationMs: 0,
  title,
  description: title,
  narration: `${title}. Welcome.`,
  audioDescription: "",
  captions: [],
  cues: [],
});
const tour: NarratedTour = {
  id: "draft-tour",
  versionId: "draft",
  mode: "quick",
  modelId: "msie3zFeryv",
  scanId: "scan-1",
  stops: ["Café", "Laboratory"].map((title, index) => ({
    id: `stop-${index + 1}`,
    sequence: index + 1,
    buildingId: "building-1",
    scanId: "scan-1",
    floorId: "floor-1",
    modelId: "msie3zFeryv",
    sweepId: `verified-sweep-${index + 1}`,
    rotationX: 0,
    rotationY: 0,
    tracks: { "en-US": track(title), "es-US": track(`${title} ES`) },
  })),
};

function narrator() {
  let finish = () => {};
  let callbacks: NarrationCallbacks | null = null;
  let completion: Promise<void> | null = null;
  const stop = vi.fn(() => {
    finish();
    completion = null;
  });
  const driver: NarrationDriver = {
    prepare: vi.fn(async (_track, _language, next) => {
      callbacks = next;
    }),
    play: vi.fn(() => {
      completion = new Promise<void>((resolve) => {
        finish = resolve;
      });
      return completion;
    }),
    pause: vi.fn(),
    resume: vi.fn(() => completion || Promise.resolve()),
    stop,
    setMuted: vi.fn(),
    setVolume: vi.fn(),
    dispose: vi.fn(),
  };
  return { driver, end: () => finish(), callbacks: () => callbacks };
}

async function settle() {
  for (let index = 0; index < 8; index++) await Promise.resolve();
}

describe("narrated guided tour controller", () => {
  it("waits for a full camera orbit after the voice ends before moving to the next stop", async () => {
    const voice = narrator();
    voice.driver.getDurationMs = () => 24_000;
    let finishOrbit = (_complete: boolean) => {};
    const cameraOrbit = vi.fn(
      (
        _stop: NarratedTourStop,
        _duration: number,
        _getProgress: () => number,
        onProgress: (degrees: number) => void,
      ) =>
        new Promise<boolean>((resolve) => {
          finishOrbit = (complete) => {
            if (complete) onProgress(360);
            resolve(complete);
          };
        }),
    );
    const navigate = vi.fn(async () => true);
    const controller = createGuidedTourController({
      tour,
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
      cameraOrbit,
    });
    const running = controller.start();
    await settle();
    expect(cameraOrbit).toHaveBeenCalledWith(
      tour.stops[0],
      24_000,
      expect.any(Function),
      expect.any(Function),
      expect.any(Function),
      undefined,
      expect.any(Function),
    );
    voice.end();
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    finishOrbit(true);
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    controller.exit();
    await running;
  });
  it("waits for confirmed Matterport arrival and narration completion before advancing", async () => {
    const voice = narrator();
    let arrive = (_value: boolean) => {};
    const navigate = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          arrive = resolve;
        }),
    );
    const controller = createGuidedTourController({
      tour,
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
    });
    const first = controller.start();
    expect(controller.getSnapshot().phase).toBe("navigating");
    expect(voice.driver.play).not.toHaveBeenCalled();
    arrive(true);
    await settle();
    expect(controller.getSnapshot().phase).toBe("narrating");
    expect(navigate).toHaveBeenCalledTimes(1);
    voice.end();
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    expect(controller.getSnapshot().phase).toBe("navigating");
    arrive(true);
    await settle();
    voice.end();
    await first;
    expect(controller.getSnapshot().phase).toBe("completed");
    controller.dispose();
  });

  it("does not advance after an interrupted navigation or paused narration", async () => {
    const voice = narrator();
    const arrivals: Array<(value: boolean) => void> = [];
    const navigate = vi.fn(
      () => new Promise<boolean>((resolve) => arrivals.push(resolve)),
    );
    const controller = createGuidedTourController({
      tour,
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
    });
    void controller.start();
    controller.pause();
    arrivals[0](true);
    await settle();
    expect(voice.driver.play).not.toHaveBeenCalled();
    void controller.resume();
    arrivals[1](true);
    await settle();
    expect(controller.getSnapshot().phase).toBe("narrating");
    controller.pause();
    expect(controller.getSnapshot().phase).toBe("paused");
    voice.end();
    await settle();
    expect(navigate).toHaveBeenCalledTimes(2);
    controller.dispose();
  });

  it("switches language at the current stop without starting a second navigation", async () => {
    const voice = narrator();
    const navigate = vi.fn(async () => true);
    const controller = createGuidedTourController({
      tour,
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
    });
    void controller.start();
    await settle();
    void controller.changeLanguage("es-US");
    await settle();
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(controller.getSnapshot().language).toBe("es-US");
    expect(voice.driver.stop).toHaveBeenCalled();
    expect(voice.driver.prepare).toHaveBeenLastCalledWith(
      expect.objectContaining({ title: "Café ES" }),
      "es-US",
      expect.any(Object),
    );
    controller.dispose();
  });

  it("leaves duration unknown for device voices and maps the existing locale codes", () => {
    expect(knownTourDuration(tour, "en-US")).toBeNull();
    expect(tourLocale("es")).toBe("es-US");
    expect(tourLocale("zh-CN")).toBe("zh-CN");
    expect(speechSegments("Welcome. Look around! Thank you.")).toEqual([
      "Welcome.",
      "Look around!",
      "Thank you.",
    ]);
  });

  it("retains all sixteen positions and pauses at unverified locations without navigating or skipping them", async () => {
    const voice = narrator();
    const navigate = vi.fn(async (_stop: NarratedTourStop) => true);
    const stops = Array.from({ length: 16 }, (_, index) => ({
      ...tour.stops[index % 2],
      id: `sequence-${index + 1}`,
      sequence: index + 1,
      sweepId: index === 1 ? "" : `verified-${index + 1}`,
      locationStatus:
        index === 1 ? ("pending" as const) : ("verified" as const),
    }));
    const controller = createGuidedTourController({
      tour: { ...tour, mode: "complete", stops },
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
    });
    void controller.start();
    await settle();
    voice.end();
    await settle();
    expect(controller.getSnapshot()).toMatchObject({
      index: 1,
      phase: "pending-location",
      caption: "",
    });
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(voice.driver.prepare).toHaveBeenCalledTimes(1);
    await controller.changeLanguage("es-US");
    expect(controller.getSnapshot()).toMatchObject({
      index: 1,
      phase: "pending-location",
      language: "es-US",
    });
    expect(navigate).toHaveBeenCalledTimes(1);
    void controller.next();
    await settle();
    expect(controller.getSnapshot()).toMatchObject({
      index: 2,
      phase: "narrating",
    });
    expect(navigate.mock.calls[1][0].id).toBe("sequence-3");
    await controller.previous();
    expect(controller.getSnapshot()).toMatchObject({
      index: 1,
      phase: "pending-location",
    });
    expect(navigate).toHaveBeenCalledTimes(2);
    controller.dispose();
  });

  it("shows content pending for a missing translation while preserving the current stop and language", async () => {
    const voice = narrator();
    const navigate = vi.fn(async () => true);
    const controller = createGuidedTourController({
      tour,
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
    });
    void controller.start();
    await settle();
    await controller.changeLanguage("ar");
    expect(controller.getSnapshot()).toMatchObject({
      index: 0,
      phase: "content-pending",
      language: "ar",
      caption: "",
      error: null,
    });
    expect(voice.driver.prepare).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledTimes(1);
    void controller.changeLanguage("es-US");
    await settle();
    expect(controller.getSnapshot()).toMatchObject({
      index: 0,
      phase: "narrating",
      language: "es-US",
    });
    expect(navigate).toHaveBeenCalledTimes(1);
    controller.dispose();
  });

  it("never invokes navigation for an unverified first stop, including replay and language changes", async () => {
    const voice = narrator();
    const navigate = vi.fn(async () => true);
    const controller = createGuidedTourController({
      tour: {
        ...tour,
        stops: [{ ...tour.stops[0], locationStatus: "pending" }],
      },
      language: "en-US",
      narrator: voice.driver,
      navigate,
      cameraCue: async () => true,
    });
    await controller.start();
    await controller.replay();
    await controller.changeLanguage("es-US");
    controller.continueWithoutVoice();
    expect(controller.getSnapshot()).toMatchObject({
      index: 0,
      phase: "pending-location",
    });
    expect(navigate).not.toHaveBeenCalled();
    expect(voice.driver.prepare).not.toHaveBeenCalled();
    controller.dispose();
  });
});
