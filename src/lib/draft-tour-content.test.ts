import { describe, expect, it } from "vitest";
import { emptyData } from "./data";
import {
  DRAFT_TOUR_STOPS,
  buildDraftNarratedTour,
  orderedDraftTourStops,
} from "./draft-tour-content";
import { TOUR_LANGUAGES, knownTourDuration } from "./narrated-tour";
import type { GuidedTourDraft } from "./guided-tour-draft";
import type { Row } from "./types";

const scan: Row = {
  id: "scan",
  building_id: "building",
  model_id: "model123456",
};
const data = {
  ...emptyData,
  floors: [{ id: "floor", building_id: "building", public_published: true }],
  scan_floors: [
    {
      id: "scan-floor",
      scan_id: "scan",
      floor_id: "floor",
      building_id: "building",
    },
  ],
  spaces: [
    {
      id: "cafe",
      building_id: "building",
      floor_id: "floor",
      office_number: "C-3",
      public_published: false,
    },
    {
      id: "lab",
      building_id: "building",
      floor_id: "floor",
      office_number: "L-3",
      public_published: true,
    },
  ],
  room_viewpoints: ["cafe", "lab"].map((id) => ({
    id: `view-${id}`,
    building_id: "building",
    scan_id: "scan",
    model_id: "model123456",
    space_id: id,
    sweep_id: `sweep-${id}`,
    position_x: 1,
    position_y: 2,
    position_z: 3,
    rotation_x: 0,
    rotation_y: 0,
  })),
};

describe("draft narrated tour safety", () => {
  it("keeps the exact sixteen-stop itinerary with seven draft scripts per stop", () => {
    expect(DRAFT_TOUR_STOPS.map((stop) => stop.title)).toEqual([
      "Welcome to Connect Labs",
      "Connect Labs Cafe",
      "Innovation Mural",
      "Art & Creativity",
      "Food & Shared Amenities",
      "Private Offices",
      "Wet Laboratories",
      "Dedicated Desks & Shared Workspaces",
      "Phone Booths & Wellness Room",
      "Economic Development Partners",
      "Investors & Advisors",
      "Company Ecosystem",
      "Medical Device Innovation – IRCAD",
      "Shared Equipment & Rent-by-Bench",
      "Huddle & Conference Rooms",
      "Closing – The Connect Labs Experience",
    ]);
    for (const stop of DRAFT_TOUR_STOPS)
      for (const language of TOUR_LANGUAGES)
        expect(stop.scripts[language].length).toBeGreaterThan(35);
    const { tour, missing } = buildDraftNarratedTour(data, scan, "quick");
    expect(tour.mode).toBe("complete");
    expect(tour.stops).toHaveLength(16);
    expect(tour.stops.map((stop) => stop.sequence)).toEqual(
      Array.from({ length: 16 }, (_, index) => index + 1),
    );
    expect(missing).toHaveLength(16);
    expect(tour.stops.every((stop) => stop.locationStatus === "pending")).toBe(
      true,
    );
    expect(knownTourDuration(tour, "en-US")).toBeNull();
  });

  it("does not infer a tour location from a matching room code or a private viewpoint", () => {
    const draft: GuidedTourDraft = {
      order: [],
      updatedAt: "",
      stops: {
        "welcome-cafe": { roomId: "cafe", locationReviewed: true },
        "wet-laboratories": { roomId: "lab" },
      },
    };
    const { tour } = buildDraftNarratedTour(data, scan, "complete", draft);
    for (const id of ["welcome-cafe", "wet-laboratories"])
      expect(
        tour.stops.find((stop) => stop.id === `draft:${id}`),
      ).toMatchObject({
        locationStatus: "pending",
        sweepId: "",
        floorId: "",
      });
    draft.stops["wet-laboratories"].locationReviewed = true;
    expect(
      buildDraftNarratedTour(data, scan, "complete", draft).tour.stops[6],
    ).toMatchObject({
      locationStatus: "verified",
      roomId: "lab",
      sweepId: "sweep-lab",
      floorId: "floor",
    });
  });

  it("requires an explicit panorama review and rejects stale model or floor captures", () => {
    const draft: GuidedTourDraft = {
      order: [],
      updatedAt: "",
      stops: {
        mural: {
          viewpoint: {
            buildingId: "building",
            scanId: "scan",
            modelId: "model123456",
            floorId: "floor",
            sweepId: "new-sweep",
            rotationX: 4,
            rotationY: 40,
            positionX: 1,
            positionY: 2,
            positionZ: 3,
          },
        },
      },
    };
    const result = () =>
      buildDraftNarratedTour(data, scan, "complete", draft).tour.stops[2];
    expect(result().locationStatus).toBe("pending");
    draft.stops.mural.locationReviewed = true;
    expect(result()).toMatchObject({
      locationStatus: "verified",
      sweepId: "new-sweep",
      roomId: undefined,
      floorId: "floor",
      modelId: "model123456",
    });
    draft.stops.mural.viewpoint!.modelId = "other-model";
    expect(result().locationStatus).toBe("pending");
    draft.stops.mural.viewpoint!.modelId = "model123456";
    draft.stops.mural.viewpoint!.floorId = "other-floor";
    expect(result().locationStatus).toBe("pending");
  });

  it("uses an opposite sweep only after a same-floor, distinct-point review", () => {
    const oppositeViewpoint = {
      buildingId: "building",
      scanId: "scan",
      modelId: "model123456",
      floorId: "floor",
      sweepId: "sweep-opposite",
      rotationX: 2,
      rotationY: 180,
      positionX: 5,
      positionY: 2,
      positionZ: 3,
    };
    const draft: GuidedTourDraft = {
      order: [],
      updatedAt: "",
      stops: {
        "wet-laboratories": {
          roomId: "lab",
          locationReviewed: true,
          oppositeViewpoint,
          oppositeViewpointReviewed: false,
        },
      },
    };
    const stop = () =>
      buildDraftNarratedTour(data, scan, "complete", draft).tour.stops[6];
    expect(stop().oppositeViewpoint).toBeUndefined();
    draft.stops["wet-laboratories"].oppositeViewpointReviewed = true;
    expect(stop().oppositeViewpoint).toMatchObject({
      sweepId: "sweep-opposite",
      rotationY: 180,
    });
    oppositeViewpoint.sweepId = "sweep-lab";
    expect(stop().oppositeViewpoint).toBeUndefined();
    oppositeViewpoint.sweepId = "sweep-opposite";
    oppositeViewpoint.floorId = "other-floor";
    expect(stop().oppositeViewpoint).toBeUndefined();
    oppositeViewpoint.floorId = "floor";
    oppositeViewpoint.positionX = 1.5;
    expect(stop().oppositeViewpoint).toBeUndefined();
  });

  it("preserves the required sequence while keeping old custom edits available separately", () => {
    const draft: GuidedTourDraft = {
      order: ["closing", "welcome-cafe"],
      updatedAt: "",
      deletedStopIds: ["mural"],
      stops: {},
    };
    expect(orderedDraftTourStops(draft).map((stop) => stop.id)).toEqual(
      DRAFT_TOUR_STOPS.map((stop) => stop.id),
    );
    draft.itinerary = "custom";
    expect(orderedDraftTourStops(draft)[0].id).toBe("closing");
    expect(
      orderedDraftTourStops(draft).some((stop) => stop.id === "mural"),
    ).toBe(false);
  });

  it("keeps custom CRUD and marks untranslated or empty scripts pending without English fallback", () => {
    const customId = "custom:research-stop";
    const draft: GuidedTourDraft = {
      itinerary: "custom",
      order: [customId],
      updatedAt: "",
      customStops: {
        [customId]: {
          id: customId,
          title: "New stop",
          scripts: Object.fromEntries(
            TOUR_LANGUAGES.map((code) => [code, ""]),
          ) as Record<(typeof TOUR_LANGUAGES)[number], string>,
        },
      },
      deletedStopIds: DRAFT_TOUR_STOPS.map((stop) => stop.id),
      stops: {
        [customId]: {
          roomId: "lab",
          locationReviewed: true,
          includeInQuick: true,
          titles: { "en-US": "Research stop" },
          scripts: { "en-US": "This is a new narrated research stop." },
        },
      },
    };
    const { tour } = buildDraftNarratedTour(data, scan, "complete", draft);
    expect(tour.stops.map((stop) => stop.id)).toEqual([`draft:${customId}`]);
    expect(tour.stops[0].tracks["en-US"]?.title).toBe("Research stop");
    expect(tour.stops[0].tracks["es-US"]).toBeUndefined();
    draft.stops[customId].scripts = { "en-US": "" };
    const empty = buildDraftNarratedTour(data, scan, "complete", draft);
    expect(empty.tour.stops).toHaveLength(1);
    expect(empty.tour.stops[0].tracks["en-US"]).toBeUndefined();
    expect(empty.missing).toHaveLength(1);
  });

  it("uses independently reviewed framing and bounded pacing without inventing a focus point", () => {
    const draft: GuidedTourDraft = {
      order: [],
      updatedAt: "",
      stops: {
        "wet-laboratories": {
          roomId: "lab",
          locationReviewed: true,
          camera: {
            rotationX: 12,
            rotationY: -70,
            transitionDurationMs: 100000,
            pauseMs: -100,
            cue: {
              atMs: 0,
              segmentIndex: 0,
              horizontalDegrees: 15,
              verticalDegrees: 0,
              speedDegreesPerSecond: 5,
              zoom: { level: 1.4, inMs: 1200, holdMs: 1500, outMs: 1200 },
            },
          },
        },
      },
    };
    const stop = buildDraftNarratedTour(data, scan, "complete", draft).tour
      .stops[6];
    expect(stop).toMatchObject({
      rotationX: 12,
      rotationY: -70,
      camera: { transitionDurationMs: 8000, pauseMs: 0 },
    });
    expect(stop.tracks["ar"]?.cues[0].zoom).toEqual({
      level: 1.4,
      inMs: 1200,
      holdMs: 1500,
      outMs: 1200,
    });
    draft.stops["wet-laboratories"].camera!.rotationX = 999;
    expect(
      buildDraftNarratedTour(data, scan, "complete", draft).tour.stops[6]
        .locationStatus,
    ).toBe("pending");
  });
});
