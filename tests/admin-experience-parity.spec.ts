import { expect, test, type Page } from "@playwright/test";
import { mockMatterport } from "./fixtures/matterport";
import { supabaseAuthStorageKey } from "./fixtures/supabase";
import { interfaceCatalogs } from "./fixtures/i18n";
import { mockConversationalVoices } from "./fixtures/speech";

const owner = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin-parity@example.test",
  aud: "authenticated",
  role: "authenticated",
  app_metadata: {},
  user_metadata: {},
  created_at: "2026-01-01T00:00:00Z",
};

/** These fixtures exercise owner UI behavior without changing hosted records. */
async function adminFixture(page: Page) {
  await page.route("**/__guided-tour-speech/status", (route) =>
    route.fulfill({ json: { available: false } }),
  );
  const data: Record<string, Record<string, unknown>[]> = {
    buildings: [
      {
        id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        owner_id: owner.id,
        name: "Pearl Admin",
        public_published: false,
      },
    ],
    floors: [
      {
        id: "level7",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        name: "Level 7",
        floor_number: 7,
        public_published: false,
      },
      {
        id: "level8",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        name: "Level 8",
        floor_number: 8,
        public_published: false,
      },
    ],
    scans: [
      {
        id: "scan7",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        name: "Pearl Level 7",
        model_id: "dAEG5d4UhFo",
        original_url: "https://my.matterport.com/show/?m=dAEG5d4UhFo",
      },
      {
        id: "scan8",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        name: "Pearl Level 8",
        model_id: "msie3zFeryv",
        original_url: "https://my.matterport.com/show/?m=msie3zFeryv",
      },
    ],
    scan_floors: [
      {
        scan_id: "scan7",
        floor_id: "level7",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
      },
      {
        scan_id: "scan8",
        floor_id: "level8",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
      },
    ],
    spaces: [
      {
        id: "room7",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        floor_id: "level7",
        office_number: "L-30",
        name: "Private office",
        type: "Private office",
        category: "Offices",
        status: "Available",
        public_published: false,
      },
      {
        id: "room8",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        floor_id: "level8",
        office_number: "Z-81",
        name: "Unpublished research room",
        type: "Core Lab",
        category: "Labs",
        status: "Available",
        public_published: false,
      },
    ],
    room_viewpoints: [
      {
        id: "view7",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        scan_id: "scan7",
        space_id: "room7",
        model_id: "dAEG5d4UhFo",
        sweep_id: "sweep-1",
        position_x: 4,
        position_y: 5,
        position_z: 6,
        rotation_x: 10,
        rotation_y: 20,
      },
      {
        id: "view8",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        scan_id: "scan8",
        space_id: "room8",
        model_id: "msie3zFeryv",
        sweep_id: "sweep-1",
        position_x: 4,
        position_y: 5,
        position_z: 6,
        rotation_x: 10,
        rotation_y: 20,
      },
    ],
    blueprints: [
      {
        id: "plan7",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        scan_id: "scan7",
        source_key: "pearl-l7",
        asset_path: "/blueprints/pearl-l7.webp",
        width: 3024,
        height: 2160,
      },
    ],
    room_polygons: [],
    equipment: [
      {
        id: "equipment8",
        building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
        floor_id: "level8",
        scan_id: "scan8",
        model_id: "msie3zFeryv",
        space_id: "room8",
        matterport_tag_id: "private-spectrometer",
        name: "Unpublished spectrometer",
        description: "Owner-only instrumentation",
        manufacturer: "Parity Instruments",
        equipment_model: "PARITY-8",
        review_status: "Approved",
        public_published: false,
        position_x: 4,
        position_y: 5,
        position_z: 4,
        visible: true,
      },
    ],
    companies: [],
    occupancies: [],
    markers: [],
    building_experiences: [],
    space_categories: [],
    space_types: [],
  };
  const mutations: string[] = [];
  await page.addInitScript(
    ({ owner, storageKey }) => {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          access_token: "isolated-parity-access",
          refresh_token: "isolated-parity-refresh",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          token_type: "bearer",
          user: owner,
        }),
      );
      (window as any).__testEnableCameraRotate = true;
      (window as any).__testConfirmEquipmentFocus = true;
    },
    { owner, storageKey: supabaseAuthStorageKey },
  );
  await page.route("**/auth/v1/**", (route) => route.fulfill({ json: owner }));
  await page.route("**/rest/v1/**", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const table = url.pathname.split("/").at(-1)!.replace("spatial_", "");
    if (table === "workspace_access")
      return route.fulfill({ json: { analytics_only: false } });
    if (table === "master_data_schema")
      return route.fulfill({
        status: 404,
        json: { code: "PGRST202", message: "Optional schema unavailable" },
      });
    if (request.method() !== "GET") {
      mutations.push(`${request.method()} ${url.pathname}`);
      return route.fulfill({
        status: 403,
        json: { message: "Read-only fixture" },
      });
    }
    const rows = (data[table] || []).filter((row) =>
      [...url.searchParams].every(
        ([key, value]) =>
          !value.startsWith("eq.") || String(row[key]) === value.slice(3),
      ),
    );
    const single = request.headers().accept?.includes("pgrst.object");
    return route.fulfill({ json: single ? rows[0] || null : rows });
  });
  await mockMatterport(page);
  await page.goto("/admin");
  await expect(page.getByTestId("matterport-connection")).toHaveText(
    "SDK connected",
  );
  const frame = page.locator(".viewer-frame > iframe");
  await expect(frame).toHaveCount(1);
  await frame.evaluate((node) =>
    node.setAttribute("data-admin-retained", "true"),
  );
  return { data, mutations, frame };
}

test("Guided Tours admin keeps draft edits local and publication locked", async ({
  page,
}) => {
  const { mutations, frame } = await adminFixture(page);
  await page.goto("/admin/guided-tours");
  const editor = page.getByRole("dialog", { name: "Guided Tours" });
  await expect(editor).toBeVisible();
  await expect(
    editor.getByRole("button", { name: "Publish", exact: true }),
  ).toBeDisabled();
  await editor
    .getByRole("button", { name: "Why is Publish unavailable?" })
    .click();
  await expect(
    editor.getByRole("region", { name: "Publishing requirements" }),
  ).toContainText("Approved production database migration");
  await editor.getByRole("tab", { name: "Narration" }).click();
  await editor
    .getByRole("textbox", { name: "Narration script" })
    .fill("Draft welcome for client review.");
  await expect(editor.getByRole("status")).toContainText("Unsaved changes");
  await expect(
    editor.getByRole("button", { name: "Save changes" }),
  ).toBeEnabled();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).some((key) =>
        key.startsWith("connectlabs:narrated-tour-draft:"),
      ),
    ),
  ).toBe(false);
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(editor.getByRole("status")).toContainText("Draft saved");
  await expect(
    editor.getByRole("button", { name: "Save changes" }),
  ).toBeDisabled();
  expect(
    await page.evaluate(() =>
      Object.keys(localStorage).some((key) =>
        key.startsWith("connectlabs:narrated-tour-draft:"),
      ),
    ),
  ).toBe(true);
  expect(mutations).toEqual([]);
  await expect(frame).toHaveCount(1);
});

test("Guided Tour Studio exports and restores the saved device draft", async ({
  page,
}) => {
  const { mutations, frame } = await adminFixture(page);
  await page.goto("/admin/guided-tours");
  const editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor.getByRole("tab", { name: "Narration" }).click();
  const script = editor.getByRole("textbox", { name: "Narration script" });
  await script.fill("A saved draft for export and restore.");
  await editor.getByRole("button", { name: "Save changes" }).click();
  const downloadPromise = page.waitForEvent("download");
  await editor.getByRole("button", { name: "Export draft" }).click();
  const download = await downloadPromise;
  const exportedPath = await download.path();
  expect(exportedPath).toBeTruthy();
  await script.fill("A later edit that will be replaced.");
  await editor.getByRole("button", { name: "Save changes" }).click();
  page.once("dialog", (dialog) => void dialog.accept());
  await editor
    .getByLabel("Import guided tour draft file")
    .setInputFiles(exportedPath!);
  await expect(script).toHaveValue("A saved draft for export and restore.");
  await expect(editor.getByRole("status")).toContainText(
    "Imported draft saved on this device",
  );
  await expect(frame).toHaveCount(1);
  expect(mutations).toEqual([]);
});

test("Guided Tour Studio keeps the existing viewer in desktop and mobile layouts", async ({
  page,
}) => {
  const { frame, mutations } = await adminFixture(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/admin/guided-tours");
  const editor = page.getByRole("dialog", { name: "Guided Tours" });
  await expect(editor.getByRole("tab", { name: "Overview" })).toBeVisible();
  await expect(frame).toHaveCount(1);
  await page.screenshot({ path: "docs/guided-tour/studio-desktop-mock.png" });
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(editor.getByRole("tab", { name: "Overview" })).toBeVisible();
  await expect(
    editor.locator(".narrated-manager-width-control:visible"),
  ).toHaveCount(0);
  await editor.getByRole("tab", { name: "Narration" }).click();
  await expect(
    editor.getByRole("textbox", { name: "Narration script" }),
  ).toBeVisible();
  await page.screenshot({ path: "docs/guided-tour/studio-mobile-mock.png" });
  await expect(frame).toHaveCount(1);
  expect(mutations).toEqual([]);
});

test("Guided Tour Studio previews only the selected stop", async ({ page }) => {
  const { frame, mutations } = await adminFixture(page);
  await page.goto("/admin/guided-tours");
  const editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor
    .getByRole("button", { name: "Preview Innovation Mural" })
    .click();
  const preview = page.getByRole("dialog", {
    name: "Draft guided tour preview",
  });
  await expect(preview).toBeVisible();
  await expect(preview).toContainText("1 tour stops");
  await expect(frame).toHaveCount(1);
  expect(mutations).toEqual([]);
});

test("tour locations require an explicit room choice and camera review before preview navigation", async ({
  page,
}) => {
  const { data } = await adminFixture(page);
  data.floors[0].public_published = true;
  data.spaces[0].public_published = true;
  data.spaces[0].office_number = "C-3";
  await page.goto("/admin/guided-tours");
  let editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  const room = editor.getByRole("combobox", {
    name: "Use an existing room view",
  });
  await expect(room).toHaveValue("");
  await expect(editor).toContainText("Location confirmation pending");
  await room.selectOption("room7");
  await expect(editor).toContainText(
    "This stop already uses the C-3 room view as a candidate.",
  );
  const reviewName =
    "I checked that this panorama and camera direction show this tour stop";
  await expect(
    editor.getByRole("checkbox", { name: reviewName }),
  ).not.toBeChecked();
  await expect(
    editor.getByRole("combobox", { name: "Floor for a new viewpoint" }),
  ).toHaveCount(0);
  await expect(
    editor.getByRole("textbox", {
      name: "Audio description for accessibility",
    }),
  ).toHaveCount(0);
  await expect(
    editor.locator('.narrated-manager-editor input[type="file"]'),
  ).toHaveCount(0);
  await editor.getByRole("tab", { name: "Review" }).click();
  await editor.getByText("More options: description and accessibility").click();
  await expect(
    editor.getByRole("textbox", {
      name: "Audio description for accessibility",
    }),
  ).toBeVisible();
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  await editor
    .getByRole("button", { name: "Capture a different view" })
    .click();
  await expect(
    editor.getByRole("combobox", { name: "Floor for a new viewpoint" }),
  ).toBeVisible();
  await editor.getByRole("tab", { name: "Camera" }).click();
  await editor
    .getByText("Camera framing and movement", { exact: true })
    .click();
  await editor
    .getByRole("spinbutton", { name: "Camera heading (degrees)" })
    .fill("45");
  await editor
    .getByRole("spinbutton", { name: "Camera tilt (degrees)" })
    .fill("5");
  await editor
    .getByRole("spinbutton", { name: "Arrival transition (seconds)" })
    .fill("1.4");
  await editor
    .getByRole("spinbutton", { name: "Pause before narration (seconds)" })
    .fill("0.2");
  await editor
    .getByRole("checkbox", {
      name: "Camera movement at the start of narration",
    })
    .check();
  await editor
    .getByRole("spinbutton", { name: "Horizontal pan (degrees)" })
    .fill("12");
  await editor
    .getByRole("spinbutton", { name: "Vertical pan (degrees)" })
    .fill("2");
  await editor
    .getByRole("spinbutton", { name: "Pan speed (degrees per second)" })
    .fill("4");
  await editor
    .getByRole("checkbox", {
      name: "Zoom in on the focus, then return to a wide view",
    })
    .check();
  await editor.getByRole("spinbutton", { name: "Zoom level" }).fill("1.5");
  await editor
    .getByRole("spinbutton", { name: "Zoom in duration (seconds)" })
    .fill("1.6");
  await editor
    .getByRole("spinbutton", { name: "Focus hold (seconds)" })
    .fill("2");
  await editor
    .getByRole("spinbutton", { name: "Zoom out duration (seconds)" })
    .fill("1.4");
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  await expect(
    editor.getByRole("checkbox", { name: reviewName }),
  ).not.toBeChecked();
  await editor.getByRole("checkbox", { name: reviewName }).check();
  await editor.getByRole("button", { name: "Save changes" }).click();
  await page.reload();
  editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  await expect(
    editor.getByRole("checkbox", { name: reviewName }),
  ).toBeChecked();
  await editor.getByRole("tab", { name: "Camera" }).click();
  await editor
    .getByText("Camera framing and movement", { exact: true })
    .click();
  for (const [name, value] of [
    ["Camera heading (degrees)", "45"],
    ["Camera tilt (degrees)", "5"],
    ["Arrival transition (seconds)", "1.4"],
    ["Pause before narration (seconds)", "0.2"],
    ["Horizontal pan (degrees)", "12"],
    ["Vertical pan (degrees)", "2"],
    ["Pan speed (degrees per second)", "4"],
    ["Zoom level", "1.5"],
    ["Zoom in duration (seconds)", "1.6"],
    ["Focus hold (seconds)", "2"],
    ["Zoom out duration (seconds)", "1.4"],
  ])
    await expect(
      editor.getByRole("spinbutton", { name, exact: true }),
    ).toHaveValue(value);
  await mockConversationalVoices(page);
  await page.evaluate(() => {
    window.speechSynthesis.speak = (utterance) => {
      (window as any).__tourNarrationText = utterance.text;
      utterance.onstart?.(new Event("start") as SpeechSynthesisEvent);
    };
  });
  await editor.getByRole("button", { name: "Preview full tour (16)" }).click();
  const preview = page.locator(".narrated-tour-player");
  await expect(preview).toContainText("16 tour stops · 1 mapped stops");
  await preview.getByRole("button", { name: "Start Guided Tour" }).click();
  await expect(preview).toHaveAttribute("data-phase", "narrating");
  await expect(preview.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
  await expect
    .poll(() => page.evaluate(() => (window as any).__testMoves.at(-1)))
    .toMatchObject({ id: "sweep-1", options: { rotation: { x: 5, y: 45 } } });
  await expect
    .poll(() => page.evaluate(() => (window as any).__tourNarrationText))
    .toContain("Welcome to Connect Labs");
  await preview
    .getByRole("combobox", { name: "Tour language" })
    .selectOption("es");
  await expect(preview).toHaveAttribute("lang", "es-US");
  await expect(preview.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
});

test("admin can save edits and permanently delete draft tour stops", async ({
  page,
}) => {
  const { data, mutations } = await adminFixture(page);
  data.floors[0].public_published = true;
  data.spaces[0].public_published = true;
  await page.goto("/admin/guided-tours");
  let editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor
    .getByRole("combobox", { name: "Tour itinerary", exact: true })
    .selectOption("custom");
  await editor.getByRole("button", { name: "Create stop" }).click();
  await expect(editor.getByRole("listitem")).toHaveCount(17);
  await editor.getByRole("tab", { name: "Narration" }).click();
  await editor.getByRole("textbox", { name: "Title" }).fill("Research stop");
  await editor
    .getByRole("textbox", { name: "Narration script" })
    .fill("This is a new research stop for client review.");
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  await editor
    .getByRole("combobox", { name: "Use an existing room view" })
    .selectOption("room7");
  await editor.getByRole("tab", { name: "Narration" }).click();
  await editor.getByRole("checkbox", { name: "Include in quick tour" }).check();
  await expect(
    editor.getByRole("button", { name: "Edit Research stop" }),
  ).toBeVisible();
  await expect(
    editor.getByRole("button", { name: /^Preview full tour/ }),
  ).toBeDisabled();
  await editor.getByRole("button", { name: "Save changes" }).click();
  await page.reload();
  editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor.getByRole("button", { name: "Edit Research stop" }).click();
  await editor.getByRole("tab", { name: "Narration" }).click();
  await expect(editor.getByRole("textbox", { name: "Title" })).toHaveValue(
    "Research stop",
  );
  await expect(
    editor.getByRole("checkbox", { name: "Include in quick tour" }),
  ).toBeChecked();
  await editor.getByRole("button", { name: "Delete stop" }).click();
  await expect(
    editor.getByText("Delete this stop from the local draft?", {
      exact: false,
    }),
  ).toBeVisible();
  await editor.getByRole("button", { name: "Confirm delete" }).click();
  await expect(editor.getByRole("listitem")).toHaveCount(16);
  await expect(editor.getByText("Deleted stops", { exact: false })).toHaveCount(
    0,
  );
  await page.reload();
  editor = page.getByRole("dialog", { name: "Guided Tours" });
  await expect(editor.getByRole("listitem")).toHaveCount(16);
  await expect(
    editor.getByRole("button", { name: "Edit Research stop" }),
  ).toHaveCount(0);
  await editor.getByRole("button", { name: "Edit Innovation Mural" }).click();
  await editor.getByRole("button", { name: "Delete stop" }).click();
  await editor.getByRole("button", { name: "Confirm delete" }).click();
  await page.reload();
  editor = page.getByRole("dialog", { name: "Guided Tours" });
  await expect(editor.getByRole("listitem")).toHaveCount(15);
  await expect(
    editor.getByRole("button", { name: "Edit Innovation Mural" }),
  ).toHaveCount(0);
  expect(mutations).toEqual([]);
});

test("admin preview opens the complete saved tour directly", async ({
  page,
}) => {
  const { data } = await adminFixture(page);
  data.floors[0].public_published = true;
  data.spaces[0].public_published = true;
  data.spaces[0].office_number = "C-3";
  await page.evaluate(() => {
    localStorage.setItem(
      "connectlabs:narrated-tour-draft:11111111-1111-4111-8111-111111111111:scan7:dAEG5d4UhFo",
      JSON.stringify({
        order: ["closing", "mural", "welcome-cafe"],
        deletedStopIds: ["welcome-cafe", "mural"],
        customStops: {
          "custom:legacy": {
            id: "custom:legacy",
            title: "Old custom stop",
            scripts: { "en-US": "Legacy custom content." },
          },
        },
        stops: {},
        updatedAt: "2026-11-25T00:00:00.000Z",
      }),
    );
  });
  await page.goto("/admin/guided-tours");
  const editor = page.getByRole("dialog", { name: "Guided Tours" });
  await expect(
    editor.getByRole("combobox", { name: "Tour itinerary", exact: true }),
  ).toHaveValue("connect-labs-16");
  await expect(
    editor
      .getByRole("list", { name: "Tour stops", exact: true })
      .getByRole("listitem"),
  ).toHaveCount(16);
  await expect(
    editor.getByRole("button", { name: "Edit Old custom stop", exact: true }),
  ).toHaveCount(0);
  await expect(
    editor.getByRole("button", { name: /^1\. Welcome to Connect Labs/ }),
  ).toBeVisible();
  await expect(
    editor.getByRole("button", { name: "Preview full tour (16)" }),
  ).toBeEnabled();
  await editor.getByRole("button", { name: "Preview full tour (16)" }).click();
  const preview = page.getByRole("dialog", {
    name: "Draft guided tour preview",
  });
  await expect(preview).toBeVisible();
  await expect(
    preview.getByRole("combobox", { name: "Tour mode" }),
  ).toHaveCount(0);
  await expect(preview).toContainText("16 tour stops · 0 mapped stops");
});

test("admin captures an unmapped tour viewpoint from the existing SDK", async ({
  page,
}) => {
  const { data, mutations, frame } = await adminFixture(page);
  data.floors[0].public_published = true;
  await page.goto("/admin/guided-tours");
  let editor = page.getByRole("dialog", { name: "Guided Tours" });
  await editor.getByRole("button", { name: "Edit Innovation Mural" }).click();
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  await editor
    .getByRole("combobox", { name: "Floor for a new viewpoint" })
    .selectOption("level7");
  await editor
    .getByRole("button", { name: "Capture current Matterport view" })
    .click();
  const capture = page.getByRole("region", {
    name: "Capture guided tour viewpoint",
  });
  await expect(capture).toBeVisible();
  await capture
    .getByRole("button", { name: "Capture Current Viewpoint" })
    .click();
  editor = page.getByRole("dialog", { name: "Guided Tours" });
  await expect(editor).toBeVisible();
  await editor.getByRole("button", { name: "Edit Innovation Mural" }).click();
  await expect(editor).toContainText("Point A captured");
  await editor.getByRole("tab", { name: "Viewpoints" }).click();
  await editor
    .getByRole("checkbox", {
      name: "I checked that this panorama and camera direction show this tour stop",
    })
    .check();
  await editor.getByRole("button", { name: "Save changes" }).click();
  await expect(frame).toHaveCount(1);
  await mockConversationalVoices(page);
  await page.evaluate(() => {
    window.speechSynthesis.speak = (utterance) => {
      window.setTimeout(() => {
        utterance.onstart?.(new Event("start") as SpeechSynthesisEvent);
        window.setTimeout(
          () => utterance.onend?.(new Event("end") as SpeechSynthesisEvent),
          30,
        );
      }, 30);
    };
  });
  await editor.getByRole("button", { name: "Preview full tour (16)" }).click();
  const preview = page.getByRole("dialog", {
    name: "Draft guided tour preview",
  });
  await expect(
    preview.getByRole("combobox", { name: "Tour mode" }),
  ).toHaveCount(0);
  await expect(preview).toContainText("16 tour stops · 1 mapped stops");
  await preview.getByRole("button", { name: "Start Guided Tour" }).click();
  await expect(preview).toHaveAttribute("data-phase", "pending-location");
  await preview.getByRole("button", { name: "Next stop", exact: true }).click();
  await expect(preview.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "2",
  );
  await preview.getByRole("button", { name: "Next stop", exact: true }).click();
  await expect(preview.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "3",
  );
  await preview.getByRole("button", { name: "Next stop", exact: true }).click();
  await expect(preview.getByRole("progressbar")).toHaveAttribute(
    "aria-valuenow",
    "4",
  );
  await expect(preview).toHaveAttribute("data-phase", "pending-location");
  await expect(frame).toHaveCount(1);
  expect(mutations).toEqual([]);
});

async function openViewerTools(page: Page) {
  const handle = page.getByRole("button", {
    name: "Open viewer tools",
    exact: true,
  });
  if (await handle.isVisible()) await handle.click();
}

async function openAdminHome(page: Page) {
  await page
    .getByRole("button", { name: /^Admin: Profile and account$/ })
    .click();
  const account = page.getByRole("dialog", {
    name: "ConnectLabs account",
    exact: true,
  });
  await account.getByRole("button", { name: /^Home/ }).click();
}

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`admin uses the Experience shell while preserving editing and the viewer at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { frame, mutations } = await adminFixture(page);
    await expect(page.locator(".reception-home")).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Edit spaces", exact: true }),
    ).toBeVisible();
    const header = page.locator(".admin-experience > .experience-header");
    await expect(header).toBeVisible();
    await expect(
      header.getByRole("button", { name: "Replay Intro", exact: true }),
    ).toBeVisible();
    await expect(
      header.getByRole("button", { name: "Edit spaces", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Ask Craig", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Navigation and zoom", exact: true }),
    ).toHaveCount(0);
    if (viewport.width > 900) {
      const viewControls = await page
        .getByRole("navigation", { name: "Workspace view", exact: true })
        .boundingBox();
      expect(viewControls).not.toBeNull();
      expect(viewControls!.x + viewControls!.width / 2).toBeGreaterThan(
        viewport.width / 2,
      );
    }
    await page.screenshot({
      path: `/tmp/admin-parity-experience-shell-${viewport.width}.png`,
    });
    const viewSwitcher = page.getByRole("navigation", {
      name: "Workspace view",
      exact: true,
    });
    await viewSwitcher
      .getByRole("button", { name: "Search spaces", exact: true })
      .click();
    const discovery = page.locator(".admin-experience-discovery");
    await expect(discovery).toBeVisible();
    await expect(
      discovery.getByRole("textbox", {
        name: "Search room, space or company",
        exact: true,
      }),
    ).toHaveAttribute(
      "placeholder",
      "Search spaces, companies, amenities or equipment",
    );
    if (viewport.width > 900) {
      const discoveryBox = await discovery.boundingBox();
      const switcherBox = await viewSwitcher.boundingBox();
      expect(discoveryBox).not.toBeNull();
      expect(switcherBox).not.toBeNull();
      expect(discoveryBox!.x).toBeGreaterThan(viewport.width / 2);
      expect(switcherBox!.x + switcherBox!.width).toBeLessThanOrEqual(
        discoveryBox!.x,
      );
      const firstCardBox = await discovery
        .locator(".spaces-navigator-list > li[data-space-id]")
        .first()
        .boundingBox();
      expect(firstCardBox).not.toBeNull();
      expect(
        discoveryBox!.y +
          discoveryBox!.height -
          (firstCardBox!.y + firstCardBox!.height),
      ).toBeLessThan(30);
      if (viewport.width >= 1920)
        expect(
          await discovery
            .locator(".spaces-navigator-list")
            .evaluate(
              (element) =>
                getComputedStyle(element).gridTemplateColumns.split(" ").length,
            ),
        ).toBe(2);
    } else await expect(viewSwitcher).toBeHidden();
    await page.screenshot({
      path: `/tmp/admin-parity-search-${viewport.width}.png`,
    });
    await discovery
      .getByRole("button", { name: "Close Spaces", exact: true })
      .click();
    await openAdminHome(page);
    const home = page.locator(".reception-home");
    await expect(home).toBeVisible();
    await page.screenshot({
      path: `/tmp/admin-parity-home-${viewport.width}.png`,
    });
    if (viewport.width < 900) {
      const available = await home
        .getByRole("button", { name: "View Available Spaces", exact: true })
        .boundingBox();
      const contact = await home
        .getByRole("button", { name: "Ask Craig", exact: true })
        .boundingBox();
      expect(available).not.toBeNull();
      expect(contact).not.toBeNull();
      expect(
        available!.x < contact!.x + contact!.width &&
          available!.x + available!.width > contact!.x &&
          available!.y < contact!.y + contact!.height &&
          available!.y + available!.height > contact!.y,
      ).toBe(false);
    }
    await home
      .getByRole("button", { name: "View Available Spaces", exact: true })
      .click();
    await expect(home).toHaveCount(0);
    const navigator = page.locator("#spaces-navigator");
    await expect(navigator).toBeVisible();
    await expect(
      navigator.getByRole("combobox", {
        name: "Occupancy status",
        exact: true,
      }),
    ).toHaveValue("Available");
    await expect(
      navigator.getByRole("button", {
        name: /^Go to (room|space) L-30 · Available$/,
      }),
    ).toBeVisible();
    await navigator
      .getByRole("button", { name: "Close Spaces", exact: true })
      .click();
    await openAdminHome(page);
    await home
      .getByRole("button", { name: "Explore the Space", exact: true })
      .click();
    await expect(home).toHaveCount(0);
    await page
      .getByRole("button", { name: "Replay Intro", exact: true })
      .click();
    const intro = page.locator(".cinematic-arrival");
    await expect(intro).toBeVisible();
    await intro
      .getByRole("button", { name: "Skip Intro", exact: true })
      .click();
    await expect(intro).toHaveCount(0);
    await page
      .getByRole("button", { name: "Replay Intro", exact: true })
      .click();
    await intro
      .getByRole("button", { name: "Reduce motion", exact: true })
      .click();
    await expect(page.locator("html")).toHaveAttribute(
      "data-a11y-motion",
      "true",
    );
    await expect(intro).toHaveAttribute("data-playback-requested", "false");
    await expect(intro).toHaveAttribute("data-scene", "complete");
    await intro
      .getByRole("button", { name: "Explore the 3D Space", exact: true })
      .click();
    await expect(intro).toHaveCount(0);
    await expect(frame).toHaveAttribute("data-admin-retained", "true");
    await expect(
      page.getByRole("button", { name: "Edit spaces", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    expect(mutations).toEqual([]);
  });

  test(`admin footer remains usable in the drawing and native floorplan at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const { frame, mutations } = await adminFixture(page);
    const footer = page.locator(".experience-shared-footer");
    await openViewerTools(page);
    await expect(footer.locator(".viewer-control-dock")).toBeVisible();
    await footer
      .getByRole("button", { name: "View Floor Plan", exact: true })
      .click();
    await expect
      .poll(() => page.evaluate(() => (window as any).__testModes))
      .toContain("mode.floorplan");
    await expect(page.locator(".blueprint-canvas")).toBeHidden();
    await page.getByRole("button", { name: "2D", exact: true }).click();
    const drawing = page.locator(".blueprint-canvas");
    await expect(drawing).toBeVisible();
    if (viewport.width > 900) {
      const toolbar = page.locator(".blueprint-tools");
      const switcher = toolbar.getByRole("navigation", {
        name: "Workspace view",
        exact: true,
      });
      await expect
        .poll(async () => {
          const toolbarBox = await toolbar.boundingBox();
          const switcherBox = await switcher.boundingBox();
          return toolbarBox && switcherBox
            ? toolbarBox.x +
                toolbarBox.width -
                (switcherBox.x + switcherBox.width)
            : Infinity;
        })
        .toBeLessThan(32);
      await switcher
        .getByRole("button", { name: "Search spaces", exact: true })
        .click();
      const discovery = page.locator(".admin-experience-discovery");
      await expect(discovery).toBeVisible();
      await expect
        .poll(async () => {
          const toolbarBox = await toolbar.boundingBox();
          const discoveryBox = await discovery.boundingBox();
          return toolbarBox && discoveryBox
            ? discoveryBox.y - (toolbarBox.y + toolbarBox.height)
            : -Infinity;
        })
        .toBeGreaterThanOrEqual(8);
      await expect(discovery).toHaveCSS("opacity", "1");
      await page.screenshot({
        path: `/tmp/admin-parity-2d-search-${viewport.width}.png`,
      });
      await discovery
        .getByRole("button", { name: "Close Spaces", exact: true })
        .click();
    } else {
      const switcher = page
        .locator(".blueprint-tools")
        .getByRole("navigation", { name: "Workspace view", exact: true });
      await switcher
        .getByRole("button", { name: "Search spaces", exact: true })
        .click();
      const discovery = page.locator(".admin-experience-discovery");
      await expect(discovery).toBeVisible();
      await discovery
        .getByRole("button", { name: "Close Spaces", exact: true })
        .click();
      await page.getByRole("button", { name: "Fit plan", exact: true }).click();
    }
    await expect(page.locator(".admin-experience-discovery")).toBeHidden();
    await page.screenshot({
      path: `/tmp/admin-parity-drawing-${viewport.width}.png`,
    });
    await openViewerTools(page);
    await expect(footer.locator(".viewer-control-dock")).toBeVisible();
    if (viewport.width > 900) {
      const navigation = page.getByRole("group", {
        name: "Navigation and zoom",
        exact: true,
      });
      await expect(navigation).toBeVisible();
      const viewBox = await drawing.getAttribute("viewBox");
      await navigation
        .getByRole("button", { name: "Zoom in", exact: true })
        .click();
      await expect(drawing).not.toHaveAttribute("viewBox", viewBox!);
      const zoomed = await drawing.getAttribute("viewBox");
      await navigation
        .getByRole("button", { name: "Move right", exact: true })
        .click();
      await expect(drawing).not.toHaveAttribute("viewBox", zoomed!);
    }
    await footer
      .getByRole("button", { name: "Accessibility", exact: true })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Accessibility Center", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await openViewerTools(page);
    await footer
      .getByRole("button", { name: "Guided tours", exact: true })
      .click();
    await expect(
      page.getByRole("dialog", { name: "Guided tours", exact: true }),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await openViewerTools(page);
    await footer
      .getByRole("button", { name: "Walkthrough", exact: true })
      .click();
    await expect(drawing).toBeHidden();
    await expect(frame).toHaveAttribute("data-admin-retained", "true");
    await expect(frame).toBeVisible();
    await expect(
      page.getByRole("group", { name: "Navigation and zoom", exact: true }),
    ).toHaveCount(0);
    expect(mutations).toEqual([]);
  });
}

for (const search of [
  { query: "Z81", label: "Z-81", kind: "room" },
  { query: "PARITY-8", label: "Unpublished spectrometer", kind: "equipment" },
]) {
  test(`admin global search selects unpublished ${search.kind} on another scan`, async ({
    page,
  }) => {
    const { mutations } = await adminFixture(page);
    await page
      .getByRole("button", { name: "Search spaces", exact: true })
      .click();
    await page
      .getByRole("textbox", {
        name: "Search room, space or company",
        exact: true,
      })
      .fill(search.query);
    const results = page.locator(".global-search-results");
    await expect(results).toContainText(search.label);
    await results
      .locator(
        search.kind === "room"
          ? ".global-search-space"
          : ".global-search-result:not(.global-search-space)",
      )
      .filter({ hasText: search.label })
      .click();
    await expect(page.locator(".viewer-frame > iframe")).toHaveAttribute(
      "src",
      /m=msie3zFeryv/,
    );
    await expect
      .poll(() =>
        page.evaluate(
          (id) => localStorage.getItem(`connectlabs-scan-${id}`),
          owner.id,
        ),
      )
      .toBe("scan8");
    expect(mutations).toEqual([]);
  });
}

test("Admin search fills the discovery panel with a full floor of results", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const { data, mutations } = await adminFixture(page);
  for (let index = 1; index < 75; index++)
    data.spaces.push({
      id: `additional-room-${index}`,
      building_id: "4db5f210-a003-4408-abfd-dfbf3beb94ad",
      floor_id: "level7",
      office_number: `L-${index}`,
      name: index === 5 ? "Economic Development" : `Room ${index}`,
      type: "Private office",
      category: "Offices",
      status: index === 5 ? "Occupied" : "Available",
      area_sf: index === 5 ? 124 : undefined,
      public_published: false,
    });
  await page.reload();
  await expect(page.getByTestId("matterport-connection")).toHaveText(
    "SDK connected",
  );
  await page.getByRole("button", { name: "Search spaces" }).click();
  const panel = page.locator(".admin-experience-discovery");
  const results = panel.locator(".spaces-navigator-content");
  const cards = results.locator(".spaces-navigator-list > li[data-space-id]");
  await expect(cards).toHaveCount(75);
  await expect
    .poll(async () => {
      const panelBox = await panel.boundingBox();
      const resultBox = await results.boundingBox();
      return panelBox && resultBox
        ? panelBox.y + panelBox.height - (resultBox.y + resultBox.height)
        : Infinity;
    })
    .toBeLessThan(30);
  expect(
    await results.evaluate(
      (element) => element.scrollHeight > element.clientHeight,
    ),
  ).toBe(true);
  await cards.last().scrollIntoViewIfNeeded();
  await expect(cards.last()).toBeInViewport();
  await panel
    .getByRole("button", { name: "Close Spaces", exact: true })
    .click();
  await page.getByRole("button", { name: "2D", exact: true }).click();
  const toolbar = page.locator(".blueprint-tools");
  await toolbar
    .getByRole("button", { name: "Search spaces", exact: true })
    .click();
  await expect(cards).toHaveCount(75);
  await expect(panel).toHaveCSS("opacity", "1");
  await expect
    .poll(() => results.evaluate((element) => element.scrollTop))
    .toBe(0);
  const longRoomRow = cards
    .filter({ hasText: "Economic Development" })
    .locator(".compact-space-row");
  await expect
    .poll(() =>
      longRoomRow.evaluate(
        (element) => element.scrollWidth - element.clientWidth,
      ),
    )
    .toBeLessThanOrEqual(1);
  await expect
    .poll(async () => {
      const toolbarBox = await toolbar.boundingBox();
      const panelBox = await panel.boundingBox();
      return toolbarBox && panelBox
        ? panelBox.y - (toolbarBox.y + toolbarBox.height)
        : -Infinity;
    })
    .toBeGreaterThanOrEqual(8);
  await expect
    .poll(async () => {
      const panelBox = await panel.boundingBox();
      const resultBox = await results.boundingBox();
      return panelBox && resultBox
        ? panelBox.y + panelBox.height - (resultBox.y + resultBox.height)
        : Infinity;
    })
    .toBeLessThan(30);
  expect(mutations).toEqual([]);
});

test("admin room views and language changes keep the same editable model", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { frame, mutations } = await adminFixture(page);
  await page
    .getByRole("button", { name: "Search spaces", exact: true })
    .click();
  await page
    .getByRole("button", { name: /^Go to (room|space) L-30 · Available$/ })
    .click();
  await page.getByRole("button", { name: "Close Spaces", exact: true }).click();
  await expect
    .poll(() =>
      page.evaluate(() => (window as any).__testRelativeRotations.length),
    )
    .toBeGreaterThan(0);
  const stopAnimation = page.getByRole("button", {
    name: "Stop animation",
    exact: true,
  });
  if (await stopAnimation.isVisible()) await stopAnimation.click();
  const roomViews = page.getByRole("group", {
    name: "Room views",
    exact: true,
  });
  await expect(roomViews).toBeVisible();
  await roomViews
    .getByRole("button", { name: "Room views", exact: true })
    .click();
  await roomViews
    .getByRole("button", { name: "Look left", exact: true })
    .click();
  await expect
    .poll(() =>
      page.evaluate(
        () => (window as any).__testRelativeRotations.at(-1)?.horizontal,
      ),
    )
    .toBe(-90);
  await roomViews
    .getByRole("button", { name: "Room views", exact: true })
    .click();
  await roomViews
    .getByRole("button", { name: "Saved view", exact: true })
    .click();
  const languages = page.locator(".language-selector select");
  await languages.selectOption("ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(
    page.getByRole("button", {
      name: interfaceCatalogs.ar["Replay Intro"],
      exact: true,
    }),
  ).toBeVisible();
  await expect(frame).toHaveAttribute("data-admin-retained", "true");
  await languages.selectOption("en");
  await expect(
    page.getByRole("button", { name: "Edit spaces", exact: true }),
  ).toBeVisible();
  expect(mutations).toEqual([]);
});
