import type { CSSProperties } from "react";
import { projectPhases, type ProjectStatusOption } from "@/lib/project-list";
import type { ProjectStatus } from "@/lib/delivery";
import { useT } from "#use-t";

/** The company's own status in its own color, or the phase of a project nobody gave one. */
export function ProjectStatusPill({ status, phase }: { status: Pick<ProjectStatusOption, "name" | "color"> | null; phase: ProjectStatus }) {
  const t = useT();
  if (!status) return <span className={`pill pill-${phase}`}>{t(projectPhases[phase])}</span>;
  return <span className="pill status-pill" style={{ "--status": status.color } as CSSProperties}>{t(status.name)}</span>;
}

/** How far along, as a bar and a number. */
export function ProgressBar({ percent, label }: { percent: number; label: string }) {
  return <span className="progress-line"><span className="progress-track" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}><span style={{ width: `${percent}%` }} /></span><span className="tabular">{percent}%</span></span>;
}
