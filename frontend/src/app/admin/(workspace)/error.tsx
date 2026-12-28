"use client";

import { ErrorScreen } from "@/components/error-screen";

/** One page failed. The menu around it stays. */
export default function WorkspaceError({ error }: { error: Error }) {
  return <ErrorScreen error={error} home="/admin" />;
}
