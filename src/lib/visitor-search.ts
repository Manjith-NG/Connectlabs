import { publishedOccupancyStatus } from "./occupancy";
import { AMENITIES_FILTER, discoveryCategory } from "./space-discovery";
import type { Row } from "./types";

export const visitorSpaceTypes = [
  "all",
  "labs",
  "equipment",
  "offices",
  "shared",
  "amenities",
] as const;

export const visitorSearchStatuses = [
  "all",
  "Available",
  "Occupied",
  "Reserved",
] as const;

export type VisitorSpaceType = (typeof visitorSpaceTypes)[number] | "support";
export type VisitorSearchStatus =
  (typeof visitorSearchStatuses)[number] | "Common" | "Unknown";
export type VisitorSearchSelection = {
  type: VisitorSpaceType;
  status: VisitorSearchStatus;
};

export const allVisitorSpaces: VisitorSearchSelection = {
  type: "all",
  status: "all",
};

const visitorTypeByCategory = new Map<string, VisitorSpaceType>([
  ["Lab", "labs"],
  ["Equipment", "equipment"],
  ["Equipment rooms", "equipment"],
  ["Office", "offices"],
  ["Shared Work Space", "shared"],
  [AMENITIES_FILTER, "amenities"],
]);

function visitorSpaceType(space: Row) {
  if (discoveryCategory(space) === "Support / Circulation")
    return /^(?:private\s+)?office$/i.test(String(space.type || ""))
      ? "offices"
      : "support";
  return visitorTypeByCategory.get(discoveryCategory(space));
}

export function distinctVisitorSpaces(spaces: Row[]) {
  return [...new Map(spaces.map((space) => [space.id, space])).values()];
}

export function filterVisitorSpaces(
  spaces: Row[],
  { type, status }: VisitorSearchSelection,
) {
  return spaces.filter(
    (space) =>
      (type === "all" || visitorSpaceType(space) === type) &&
      (type === "amenities" ||
        status === "all" ||
        publishedOccupancyStatus(space.published_status) === status),
  );
}
