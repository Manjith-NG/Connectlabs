import { useId } from "react";
import { ChevronDown } from "lucide-react";
import { t, useTranslation } from "../i18n";
import {
  visitorSearchStatuses,
  visitorSpaceTypes,
  type VisitorSearchSelection,
  type VisitorSearchStatus,
  type VisitorSpaceType,
} from "../lib/visitor-search";
import "./VisitorSpaceSearch.css";

const spaceTypes = {
  all: "All spaces",
  labs: "Labs",
  equipment: "Equipment spaces",
  offices: "Offices",
  shared: "Shared spaces",
  amenities: "Amenities",
  support: "Support / circulation",
} satisfies Record<VisitorSpaceType, string>;

const statuses = {
  all: "All statuses",
  Available: "Available",
  Occupied: "Occupied",
  Reserved: "Reserved",
  Common: "Common",
  Unknown: "Not specified",
} satisfies Record<VisitorSearchStatus, string>;

const resultSummaries = {
  all: {
    all: "All spaces",
    Available: "Available spaces",
    Occupied: "Occupied spaces",
    Reserved: "Reserved spaces",
  },
  labs: {
    all: "All labs",
    Available: "Available labs",
    Occupied: "Occupied labs",
    Reserved: "Reserved labs",
  },
  equipment: {
    all: "All equipment spaces",
    Available: "Available equipment spaces",
    Occupied: "Occupied equipment spaces",
    Reserved: "Reserved equipment spaces",
  },
  offices: {
    all: "All offices",
    Available: "Available offices",
    Occupied: "Occupied offices",
    Reserved: "Reserved offices",
  },
  shared: {
    all: "All shared spaces",
    Available: "Available shared spaces",
    Occupied: "Occupied shared spaces",
    Reserved: "Reserved shared spaces",
  },
} satisfies Record<
  Exclude<VisitorSpaceType, "amenities" | "support">,
  Record<Exclude<VisitorSearchStatus, "Common" | "Unknown">, string>
>;

export function visitorSearchSummary({ type, status }: VisitorSearchSelection) {
  if (type === "support" || status === "Common" || status === "Unknown")
    return `${t(spaceTypes[type])}${status === "all" ? "" : ` · ${t(statuses[status])}`}`;
  return t(type === "amenities" ? "Amenities" : resultSummaries[type][status]);
}

export function VisitorSpaceSearch({
  selection,
  onTypeChange,
  onStatusChange,
}: {
  selection: VisitorSearchSelection;
  onTypeChange: (type: VisitorSpaceType) => void;
  onStatusChange: (status: VisitorSearchStatus) => void;
}) {
  useTranslation();
  const typeLabelId = useId();
  const statusLabelId = useId();
  return (
    <div
      className="visitor-space-search"
      role="group"
      aria-label={t("Search spaces")}
    >
      <div className="visitor-space-search-bar">
        <label className="visitor-space-search-field">
          <span id={typeLabelId}>{t("Space type")}</span>
          <strong aria-hidden="true">{t(spaceTypes[selection.type])}</strong>
          <ChevronDown size={14} aria-hidden="true" />
          <select
            aria-labelledby={typeLabelId}
            value={selection.type}
            onChange={(event) =>
              onTypeChange(event.target.value as VisitorSpaceType)
            }
          >
            {visitorSpaceTypes.map((type) => (
              <option key={type} value={type}>
                {t(spaceTypes[type])}
              </option>
            ))}
          </select>
        </label>
        {selection.type !== "amenities" && (
          <label className="visitor-space-search-field">
            <span id={statusLabelId}>{t("Occupancy status")}</span>
            <strong aria-hidden="true">{t(statuses[selection.status])}</strong>
            <ChevronDown size={14} aria-hidden="true" />
            <select
              aria-labelledby={statusLabelId}
              value={selection.status}
              onChange={(event) =>
                onStatusChange(event.target.value as VisitorSearchStatus)
              }
            >
              {visitorSearchStatuses.map((status) => (
                <option key={status} value={status}>
                  {t(statuses[status])}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
    </div>
  );
}
