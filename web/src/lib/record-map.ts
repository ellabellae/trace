// The record map: the deviation in the centre and one node per source system
// around it. Built from the records Trace gathered and the gaps it noticed.
import { SOURCES, type Evidence, type Line, type SourceKey } from "./gather";
import type { Deviation, Site } from "./site/types";

export type MapNodeKey = "sap" | "labware" | "maximo" | "hr";

export type MapRecord = { recordNumber: string; title: string; why: string; lines: Line[]; href: string };
export type MapWarning = { recordNumber: string; kind: string; what: string; href: string };

export type MapNode = {
  key: MapNodeKey;
  title: string; // what the node holds
  system: string; // the source system
  records: MapRecord[];
  warnings: MapWarning[];
  highlight: string | null; // why the deviation concerns this node
};

export const NODE_TITLE: Record<MapNodeKey, string> = {
  sap: "Batch record",
  labware: "Lab results",
  maximo: "Equipment and maintenance",
  hr: "Training records",
};

export function recordMap(site: Site, deviation: Deviation, evidence: Evidence): MapNode[] {
  const href = (source: SourceKey, id: string) => `/records/${source}/${encodeURIComponent(id)}?from=${deviation.id}`;
  const failedLab = site.lab_results.some((r) => r.batch_id === deviation.batch_id && !r.passed);
  // Where the deviation was detected or what it concerns: a failed lab result
  // points at the lab, a deviation with no batch at the equipment, and
  // anything else at the batch record step it was raised at.
  const concerns: MapNodeKey = !deviation.batch_id ? "maximo" : failedLab ? "labware" : "sap";
  const why: Record<MapNodeKey, string> = {
    sap: evidence.step ? `Raised at the ${evidence.step.name.toLowerCase()} step of this batch` : "Raised against this batch",
    labware: "A lab result on this batch failed",
    maximo: "Raised against this equipment",
    hr: "",
  };
  return (Object.keys(NODE_TITLE) as MapNodeKey[]).map((key) => ({
    key,
    title: NODE_TITLE[key],
    system: SOURCES[key].name,
    records: evidence.records.filter((r) => r.source === key).map((r) => ({ ...r, href: href(key, r.recordNumber) })),
    warnings: evidence.gaps.filter((g) => g.source === key).map((g) => ({ recordNumber: g.recordNumber, kind: g.kind, what: g.what, href: href(key, g.recordNumber) })),
    highlight: key === concerns ? why[key] : null,
  }));
}
