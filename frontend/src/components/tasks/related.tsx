import Link from "@/platform/link";
import { relatedKinds, type Task } from "@/lib/delivery";
import { useT } from "#use-t";

/** "Project: Kitchen on Pine St": the record a task is about, as the legacy list shows it under the name. */
export function RelatedLink({ about }: { about: NonNullable<Task["about"]> }) {
  const t = useT();
  const kind = relatedKinds[about.kind];
  return <><span className="muted">{t(kind.label)}: </span><Link href={`${kind.href}/${about.id}`}>{about.name}</Link></>;
}
