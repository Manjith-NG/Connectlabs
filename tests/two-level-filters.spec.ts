import { test, expect } from "@playwright/test";
import { entries, openVisitorSearch } from "./fixtures/visitor-search";

const labs = entries.filter((space) => space.category === "Lab");
const amenities = entries.filter((space) => space.category === "Amenities");
const offices = entries.filter((space) => space.category === "Office");
const equipment = entries.filter((space) => space.category === "Equipment");
const shared = entries.filter(
  (space) => space.category === "Shared Work Space",
);
const occupied = entries.filter(
  (space) => space.published_status === "Occupied",
);
const available = entries.filter(
  (space) => space.published_status === "Available",
);
const reserved = entries.filter(
  (space) => space.published_status === "Reserved",
);
const availableLabs = available.filter((space) => space.category === "Lab");
const availableOffices = available.filter(
  (space) => space.category === "Office",
);
const occupiedLabs = occupied.filter((space) => space.category === "Lab");
const occupiedOffices = occupied.filter((space) => space.category === "Office");
const reservedLabs = reserved.filter((space) => space.category === "Lab");

for (const [width, height, theme] of [
  [1440, 900, "light"],
  [390, 844, "light"],
] as const) {
  test(`independent visitor filters apply in either order and preserve the viewer at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openVisitorSearch(page, theme);
    const panel = page.getByLabel("Published spaces", { exact: true });
    const statuses = panel.getByRole("combobox", {
      name: /^Occupancy status$/i,
      exact: true,
    });
    const categories = panel.getByRole("combobox", {
      name: "Space type",
      exact: true,
    });
    const controls = panel.getByRole("group", {
      name: "Search spaces",
      exact: true,
    });
    const segments = controls.locator(".visitor-space-search-field");
    const selectedType = segments.first().locator("strong");
    const selectedStatus = segments.last().locator("strong");
    const toolbar = panel.locator(".discovery-results-toolbar");
    const heading = toolbar.locator(".discovery-results-heading");
    const clear = toolbar.getByRole("button", { name: "Clear", exact: true });
    const tabs = panel.getByRole("group", {
      name: "Browse spaces or equipment",
    });
    const cards = panel.locator(".space-card[data-space-id]");
    const resultCount = heading.locator(".discovery-count");
    const frame = page.locator(".viewer-frame > iframe");
    await frame.evaluate((element) =>
      element.setAttribute("data-search-retained", "true"),
    );
    const camera = () =>
      page.evaluate(() => {
        const state = window as any;
        return {
          pose: state.__testPose,
          moves: state.__testMoves,
          rotations: state.__testRotations,
          connections: state.__testConnections,
        };
      });
    const initialCamera = await camera();
    const matching = async (expected: typeof entries, inPlan = false) => {
      expect(await resultCount.textContent()).toBe(String(expected.length));
      await expect(cards).toHaveCount(expected.length);
      const ids = await cards.evaluateAll((nodes) =>
        nodes.map((node) => node.getAttribute("data-space-id")).sort(),
      );
      expect(ids).toEqual(expected.map((space) => space.id).sort());
      if (inPlan) {
        const rooms = page.locator(".public-floorplan-canvas .blueprint-room");
        await expect(rooms).toHaveCount(expected.length);
        for (const space of expected)
          await expect(rooms.filter({ hasText: `${space.id} ·` })).toHaveCount(
            1,
          );
      } else {
        await expect
          .poll(() =>
            page.evaluate(() => {
              const tags: Map<string, { label: string }> = (window as any)
                .__testTags;
              return [...tags.values()]
                .map((tag) => tag.label.split(" · ")[0])
                .sort();
            }),
          )
          .toEqual(expected.map((space) => space.office_number).sort());
      }
      return ids;
    };

    await expect(categories).toHaveValue("all");
    await expect(statuses).toHaveValue("all");
    const typeOptions = [
      "All spaces",
      "Labs",
      "Equipment spaces",
      "Offices",
      "Shared spaces",
      "Amenities",
      "Support / circulation",
    ];
    await expect(categories.locator("option")).toHaveText(typeOptions);
    await expect(statuses.locator("option")).toHaveText([
      "All statuses",
      "Available",
      "Occupied",
      "Reserved",
      "Common",
    ]);
    await expect(selectedType).toHaveText("All spaces");
    await expect(selectedStatus).toHaveText("All statuses");
    await expect(controls.getByRole("button")).toHaveCount(0);
    await expect(clear).toBeVisible();
    await expect(panel.getByRole("region", { name: /totals/i })).toHaveCount(0);
    await expect(panel.locator(".visitor-space-search-meta")).toHaveCount(0);
    const filtersBounds = (await controls.boundingBox())!;
    const resultsBounds = (await toolbar.boundingBox())!;
    const resultsGap = resultsBounds.y - filtersBounds.y - filtersBounds.height;
    expect(resultsGap).toBeGreaterThanOrEqual(-1);
    expect(resultsGap).toBeLessThan(16);
    await expect(panel.getByText(/selection changed/i)).toHaveCount(0);
    await expect(
      panel.getByRole("searchbox", {
        name: "Search all spaces and equipment",
        exact: true,
      }),
    ).toHaveCount(1);
    await expect(
      tabs.getByRole("button", { name: `Spaces ${entries.length}` }),
    ).toBeVisible();
    await expect(
      tabs.getByRole("button", { name: "Equipment 0" }),
    ).toBeVisible();
    await matching(entries);

    for (const [status, allMatching, matchingLabs] of [
      ["Available", available, availableLabs],
      ["Occupied", occupied, occupiedLabs],
      ["Reserved", reserved, reservedLabs],
    ] as const) {
      await clear.click();
      await statuses.selectOption(status);
      await expect(categories).toHaveValue("all");
      await matching(allMatching);
      await categories.selectOption("labs");
      await expect(statuses).toHaveValue(status);
      const occupancyFirst = await matching(matchingLabs);

      await clear.click();
      await categories.selectOption("labs");
      await expect(heading).toContainText("All labs");
      await expect(selectedType).toHaveText("Labs");
      await matching(labs);
      await statuses.selectOption(status);
      await expect(categories).toHaveValue("labs");
      await expect(selectedStatus).toHaveText(status);
      expect(await matching(matchingLabs)).toEqual(occupancyFirst);
    }

    // Changing either selection keeps the other in force, even when results broaden.
    await statuses.selectOption("Available");
    await matching(availableLabs);
    await expect(heading).toContainText("Available labs");
    await categories.selectOption("offices");
    await expect(statuses).toHaveValue("Available");
    await matching(availableOffices);

    await statuses.selectOption("Occupied");
    await expect(categories).toHaveValue("offices");
    await matching(occupiedOffices);
    await categories.selectOption("labs");
    await expect(statuses).toHaveValue("Occupied");
    await matching(occupiedLabs);

    await statuses.selectOption("all");
    await expect(categories).toHaveValue("labs");
    await matching(labs);

    await statuses.selectOption("Available");
    await categories.selectOption("all");
    await expect(statuses).toHaveValue("Available");
    await matching(available);
    await categories.selectOption("labs");
    await matching(availableLabs);
    await categories.selectOption("amenities");
    await matching(amenities);
    await expect(heading.locator("strong")).toHaveText("Amenities");
    await expect(statuses).toHaveCount(0);
    await expect(segments).toHaveCount(1);

    await categories.selectOption("offices");
    await expect(statuses).toHaveValue("Available");
    await matching(availableOffices);
    await categories.selectOption("amenities");
    await clear.click();
    await expect(categories).toHaveValue("all");
    await expect(statuses).toHaveValue("all");
    await matching(entries);

    await categories.selectOption("offices");
    await matching(offices);
    await categories.selectOption("equipment");
    await matching(equipment);

    await categories.selectOption("shared");
    await matching(shared);
    await statuses.selectOption("Available");
    await matching([]);
    await expect(panel).toContainText(/no .+match/i);
    await expect(categories).toHaveValue("shared");
    await expect(statuses).toHaveValue("Available");
    await expect(categories.locator("option")).toHaveText(typeOptions);
    await expect(
      tabs.getByRole("button", { name: `Spaces ${entries.length}` }),
    ).toBeVisible();
    await expect(
      tabs.getByRole("button", { name: "Equipment 0" }),
    ).toBeVisible();

    await clear.click();
    await expect(categories).toHaveValue("all");
    await expect(statuses).toHaveValue("all");
    await matching(entries);
    expect(await camera()).toEqual(initialCamera);
    await expect(frame).toHaveAttribute("data-search-retained", "true");

    await categories.selectOption("labs");
    await statuses.selectOption("Available");
    await matching(availableLabs);
    await panel
      .getByRole("button", { name: "Close spaces", exact: true })
      .click();
    await page.getByRole("button", { name: "2D", exact: true }).click();
    await page
      .getByRole("button", { name: "Search spaces", exact: true })
      .click();
    await expect(categories).toHaveValue("labs");
    await expect(statuses).toHaveValue("Available");
    await matching(availableLabs, true);

    const profile = width === 390 ? "mobile" : "desktop";
    if (process.env.VISITOR_SEARCH_SCREENSHOTS) {
      await page.screenshot({
        path: `docs/visitor-search-screenshots/${profile}-labs-available.png`,
      });
    }
    await categories.selectOption("amenities");
    await matching(amenities, true);
    if (process.env.VISITOR_SEARCH_SCREENSHOTS && profile === "mobile")
      await page.screenshot({
        path: "docs/visitor-search-screenshots/mobile-amenities.png",
      });
    await categories.selectOption("labs");
    await expect(statuses).toHaveValue("Available");
    await matching(availableLabs, true);
    await statuses.selectOption("all");
    await matching(labs, true);
    await expect(frame).toHaveAttribute("data-search-retained", "true");
    expect((await camera()).connections).toBe(1);
  });
}
