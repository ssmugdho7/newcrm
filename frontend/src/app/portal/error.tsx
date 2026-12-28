"use client";

import { ErrorScreen } from "@/components/error-screen";

/** One page failed. The menu around it stays. */
export default function PortalError({ error }: { error: Error }) {
  return <ErrorScreen error={error} home="/portal" />;
}
