import { describe, expect, it } from "vitest";
import { parseGuidedTourDraftExport } from "./guided-tour-draft";

const exportFile = {
  format: "connectlabs-guided-tour-draft",
  version: 1,
  scanId: "scan-1",
  modelId: "model-1",
  exportedAt: "2026-11-26T00:00:00.000Z",
  draft: {
    itinerary: "connect-labs-16",
    order: ["welcome-cafe"],
    stops: { "welcome-cafe": { locationReviewed: true } },
    updatedAt: "2026-11-26T00:00:00.000Z",
  },
};

describe("guided tour draft import", () => {
  it("preserves the exact draft for the same scan", () => {
    expect(
      parseGuidedTourDraftExport(
        JSON.stringify(exportFile),
        "scan-1",
        "model-1",
      ),
    ).toEqual(exportFile.draft);
  });

  it("rejects exports from another model or a damaged draft", () => {
    expect(() =>
      parseGuidedTourDraftExport(
        JSON.stringify(exportFile),
        "scan-1",
        "other-model",
      ),
    ).toThrow("different tour or scan");
    expect(() =>
      parseGuidedTourDraftExport(
        JSON.stringify({ ...exportFile, draft: { order: [] } }),
        "scan-1",
        "model-1",
      ),
    ).toThrow("incomplete or damaged");
  });
});
