import { describe, expect, it, vi } from "vitest";
import type { NarrationCallbacks } from "./guided-tour-controller";
import type { TourLanguage, TourTrack } from "./narrated-tour";
import {
  createSpeechTourNarrator,
  selectTourVoice,
} from "./speech-tour-narrator";
import {
  getTourVoiceChoices,
  getTourNarrationChoices,
  resolveTourNarrationChoice,
  resolveTourVoiceProfile,
} from "./tour-voice-catalog";

const voice = (name: string, lang = "en-US", overrides = {}) =>
  ({
    name,
    lang,
    voiceURI: name,
    localService: true,
    default: false,
    ...overrides,
  }) as SpeechSynthesisVoice;

class Utterance {
  lang = "";
  rate = 1;
  volume = 1;
  voice: SpeechSynthesisVoice | null = null;
  onstart: SpeechSynthesisUtterance["onstart"] = null;
  onend: SpeechSynthesisUtterance["onend"] = null;
  onerror: SpeechSynthesisUtterance["onerror"] = null;
  constructor(public text: string) {}
}

const track: TourTrack = {
  storagePath: "",
  durationMs: 0,
  title: "Welcome",
  description: "Welcome",
  narration: "Welcome. Look around.",
  audioDescription: "",
  captions: [],
  cues: [
    {
      atMs: 0,
      segmentIndex: 0,
      horizontalDegrees: 10,
      verticalDegrees: 0,
      speedDegreesPerSecond: 4,
    },
  ],
};

async function settle() {
  for (let count = 0; count < 5; count++) await Promise.resolve();
}

function speechFixture() {
  let voices: SpeechSynthesisVoice[] = [];
  const spoken: SpeechSynthesisUtterance[] = [];
  const synthesis = Object.assign(new EventTarget(), {
    getVoices: () => voices,
    cancel: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    speak: vi.fn((utterance: SpeechSynthesisUtterance) =>
      spoken.push(utterance),
    ),
  }) as unknown as SpeechSynthesis;
  return {
    synthesis,
    spoken,
    setVoices: (next: SpeechSynthesisVoice[]) => {
      voices = next;
      synthesis.dispatchEvent(new Event("voiceschanged"));
    },
  };
}

describe("guided tour voice choice", () => {
  it("uses Samantha for English Female while keeping two choices and studio voices for other profiles", () => {
    const samantha = voice("Samantha (Enhanced)");
    const daniel = voice("Daniel", "en-GB");
    expect(getTourNarrationChoices([samantha, daniel], "en-US", true)).toEqual([
      { profile: "female", voice: samantha, source: "device" },
      { profile: "male", voice: undefined, source: "studio" },
    ]);
    expect(
      resolveTourNarrationChoice([samantha], "en-US", "female", true),
    ).toMatchObject({
      source: "device",
      voice: samantha,
    });
    expect(
      resolveTourNarrationChoice([samantha, daniel], "en-US", "male", true),
    ).toMatchObject({
      profile: "male",
      source: "studio",
    });
    expect(
      getTourNarrationChoices([voice("Salma", "ar-SA")], "ar", true).map(
        (choice) => choice.source,
      ),
    ).toEqual(["studio", "studio"]);
  });

  it("uses studio fallback when Samantha is missing and retains device-only speech when studio is unavailable", () => {
    expect(
      resolveTourNarrationChoice([voice("Ava")], "en-US", "female", true),
    ).toMatchObject({
      source: "studio",
      voice: undefined,
    });
    const samantha = voice("Samantha");
    expect(
      resolveTourNarrationChoice([samantha], "en-US", "Samantha", false),
    ).toMatchObject({
      profile: "female",
      source: "device",
      voice: samantha,
    });
    expect(resolveTourNarrationChoice([], "en-US", "female", true).source).toBe(
      "studio",
    );
  });

  it("uses an explicit matching-language choice before the automatic natural voice", () => {
    const samantha = voice("Samantha (Enhanced)");
    const alex = voice("Alex");
    expect(selectTourVoice([samantha, alex], "en-US", "Alex")).toBe(alex);
    expect(selectTourVoice([alex, samantha], "en-US")).toBe(samantha);
    const plainSamantha = voice("Samantha");
    expect(selectTourVoice([alex, plainSamantha], "en-US")).toBe(plainSamantha);
  });

  it("ignores a missing or different-language preference and chooses a natural matching voice", () => {
    const french = voice("Thomas (Enhanced)", "fr-FR");
    const english = voice("Samantha");
    expect(selectTourVoice([french, english], "en-US", french.voiceURI)).toBe(
      english,
    );
    expect(
      selectTourVoice([french, english], "en-US", "old-device-voice"),
    ).toBe(english);
    expect(selectTourVoice([english], "ja-JP")).toBeUndefined();
  });

  it("offers only Samantha and the best curated male option, excluding novelty and unknown voices", () => {
    const samantha = voice("Samantha");
    const enhancedSamantha = voice("Samantha (Enhanced)");
    const alex = voice("Alex");
    const daniel = voice("Daniel", "en-GB");
    const voices = [
      voice("Bubbles"),
      voice("Whisper"),
      voice("Novel Robot"),
      voice("Unknown natural voice"),
      alex,
      daniel,
      samantha,
      enhancedSamantha,
    ];
    const choices = getTourVoiceChoices(voices, "en-US");
    expect(
      choices.map((choice) => [choice.profile, choice.voice?.name]),
    ).toEqual([
      ["female", "Samantha (Enhanced)"],
      ["male", "Daniel"],
    ]);
    expect(selectTourVoice(voices, "en-US", "Bubbles")).toBe(enhancedSamantha);
    expect(selectTourVoice(voices, "en-US", "male")).toBe(daniel);
    expect(resolveTourVoiceProfile(voices, "en-US", alex.voiceURI)).toBe(
      "male",
    );
    expect(getTourVoiceChoices([voice("Bubbles")], "en-US")).toEqual([
      { profile: "female", voice: undefined },
      { profile: "male", voice: undefined },
    ]);
    expect(selectTourVoice([samantha], "en-US", "male")).toBeUndefined();
    const france = voice("Thomas (Enhanced)", "fr-FR");
    const canada = voice("Thomas (Enhanced)", "fr-CA");
    expect(selectTourVoice([canada, france], "fr-FR")).toBe(france);
  });

  it("recognizes installed Mac voices in all seven languages without inventing missing genders", () => {
    // Names, locales, and IDs were read from NSSpeechSynthesizer on the
    // development Mac; Majed's display name differs from its underlying ID.
    const installed = [
      voice("Samantha", "en_US", {
        voiceURI: "com.apple.voice.compact.en-US.Samantha",
      }),
      voice("Daniel", "en_GB", {
        voiceURI: "com.apple.voice.compact.en-GB.Daniel",
      }),
      voice("Mónica", "es_ES", {
        voiceURI: "com.apple.voice.compact.es-ES.Monica",
      }),
      voice("Amélie", "fr_CA", {
        voiceURI: "com.apple.voice.compact.fr-CA.Amelie",
      }),
      voice("Thomas", "fr_FR", {
        voiceURI: "com.apple.voice.compact.fr-FR.Thomas",
      }),
      voice("Majed", "ar_001", {
        voiceURI: "com.apple.voice.compact.ar-001.Maged",
      }),
      voice("Tingting", "zh_CN", {
        voiceURI: "com.apple.voice.compact.zh-CN.Tingting",
      }),
      voice("Kyoko", "ja_JP", {
        voiceURI: "com.apple.voice.compact.ja-JP.Kyoko",
      }),
      voice("Luciana", "pt_BR", {
        voiceURI: "com.apple.voice.compact.pt-BR.Luciana",
      }),
    ];
    const expected: [TourLanguage, string | undefined, string | undefined][] = [
      ["en-US", "Samantha", "Daniel"],
      ["es-US", "Mónica", undefined],
      ["fr-FR", "Amélie", "Thomas"],
      ["ar", undefined, "Majed"],
      ["zh-CN", "Tingting", undefined],
      ["ja-JP", "Kyoko", undefined],
      ["pt-BR", "Luciana", undefined],
    ];
    for (const [language, female, male] of expected) {
      expect(
        getTourVoiceChoices(installed, language).map(
          ({ profile, voice: item }) => [profile, item?.name],
        ),
      ).toEqual([
        ["female", female],
        ["male", male],
      ]);
    }
    expect(resolveTourVoiceProfile(installed, "ar")).toBe("male");
  });

  it("uses known provider IDs when display names are localized", () => {
    const majed = voice("ماجِد", "ar-001", {
      voiceURI: "com.apple.voice.compact.ar-001.Maged",
    });
    const kyoko = voice("京子", "ja-JP", {
      voiceURI: "com.apple.voice.compact.ja-JP.Kyoko",
    });
    const tingting = voice("婷婷", "zh-CN", {
      voiceURI: "com.apple.voice.compact.zh-CN.Tingting",
    });
    expect(selectTourVoice([majed, kyoko, tingting], "ar", "male")).toBe(majed);
    expect(selectTourVoice([majed, kyoko, tingting], "ja-JP", "female")).toBe(
      kyoko,
    );
    expect(selectTourVoice([majed, kyoko, tingting], "zh-CN", "female")).toBe(
      tingting,
    );
    expect(selectTourVoice([majed], "ar", "female")).toBeUndefined();
    expect(
      getTourVoiceChoices(
        [voice("Samantha", "en-US", { voiceURI: "novelty.Whisper" })],
        "en-US",
      ).every(({ voice: item }) => !item),
    ).toBe(true);
  });

  it("applies voice changes at the next sentence while waiting for camera completion", async () => {
    const fixture = speechFixture();
    fixture.setVoices([voice("Samantha"), voice("Alex")]);
    let preferred = "Samantha";
    let finishCue = (_result: boolean) => {};
    const callbacks: NarrationCallbacks = {
      isCurrent: () => true,
      onCaption: vi.fn(),
      onProgress: vi.fn(),
      onCue: vi.fn(
        () =>
          new Promise<boolean>((resolve) => {
            finishCue = resolve;
          }),
      ),
    };
    const narrator = createSpeechTourNarrator(
      fixture.synthesis,
      Utterance as unknown as typeof SpeechSynthesisUtterance,
      () => preferred,
    );
    await narrator.prepare(track, "en-US", callbacks);
    const playing = narrator.play();
    const first = fixture.spoken[0];
    expect(first.voice?.name).toBe("Samantha");
    first.onstart?.call(first, {} as SpeechSynthesisEvent);
    expect(callbacks.onCaption).toHaveBeenCalledWith("Welcome.");
    first.onend?.call(first, {} as SpeechSynthesisEvent);
    await settle();
    expect(fixture.spoken).toHaveLength(1);
    preferred = "Alex";
    finishCue(true);
    await settle();
    const second = fixture.spoken[1];
    expect(second.voice?.name).toBe("Alex");
    second.onend?.call(second, {} as SpeechSynthesisEvent);
    await playing;
    expect(callbacks.onCaption).toHaveBeenLastCalledWith("");
    narrator.dispose();
  });

  it("waits for the device voice list instead of speaking a random default", async () => {
    const fixture = speechFixture();
    const narrator = createSpeechTourNarrator(
      fixture.synthesis,
      Utterance as unknown as typeof SpeechSynthesisUtterance,
      () => "Samantha",
    );
    const preparing = narrator.prepare({ ...track, cues: [] }, "en-US", {
      isCurrent: () => true,
      onCaption: vi.fn(),
      onProgress: vi.fn(),
      onCue: async () => true,
    });
    expect(fixture.spoken).toHaveLength(0);
    fixture.setVoices([voice("Samantha")]);
    await preparing;
    const playing = narrator.play();
    expect(fixture.spoken[0].voice?.name).toBe("Samantha");
    fixture.spoken[0].onend?.call(
      fixture.spoken[0],
      {} as SpeechSynthesisEvent,
    );
    await settle();
    expect(fixture.spoken[1].voice?.name).toBe("Samantha");
    fixture.spoken[1].onend?.call(
      fixture.spoken[1],
      {} as SpeechSynthesisEvent,
    );
    await playing;
    narrator.dispose();
  });

  it("rejects missing or novelty-only voices without speaking", async () => {
    const fixture = speechFixture();
    fixture.setVoices([voice("Bubbles"), voice("Zarvox")]);
    const narrator = createSpeechTourNarrator(
      fixture.synthesis,
      Utterance as unknown as typeof SpeechSynthesisUtterance,
      () => "female",
    );
    await expect(
      narrator.prepare(track, "en-US", {
        isCurrent: () => true,
        onCaption: vi.fn(),
        onProgress: vi.fn(),
        onCue: async () => true,
      }),
    ).rejects.toThrow("unavailable");
    expect(fixture.spoken).toHaveLength(0);
    narrator.dispose();
  });

  it("cancels a pending voice-list wait when stopped", async () => {
    const fixture = speechFixture();
    const remove = vi.spyOn(fixture.synthesis, "removeEventListener");
    const narrator = createSpeechTourNarrator(
      fixture.synthesis,
      Utterance as unknown as typeof SpeechSynthesisUtterance,
      () => "female",
    );
    const preparing = narrator.prepare(track, "en-US", {
      isCurrent: () => true,
      onCaption: vi.fn(),
      onProgress: vi.fn(),
      onCue: async () => true,
    });
    narrator.stop();
    await preparing;
    expect(remove).toHaveBeenCalledWith("voiceschanged", expect.any(Function));
    expect(fixture.spoken).toHaveLength(0);
  });

  it("does not fall back to a novelty voice if the selected voice disappears before play", async () => {
    const fixture = speechFixture();
    fixture.setVoices([voice("Samantha")]);
    const narrator = createSpeechTourNarrator(
      fixture.synthesis,
      Utterance as unknown as typeof SpeechSynthesisUtterance,
      () => "female",
    );
    await narrator.prepare(track, "en-US", {
      isCurrent: () => true,
      onCaption: vi.fn(),
      onProgress: vi.fn(),
      onCue: async () => true,
    });
    fixture.setVoices([voice("Whisper")]);
    await expect(narrator.play()).rejects.toThrow("unavailable");
    expect(fixture.spoken).toHaveLength(0);
    narrator.dispose();
  });
});
