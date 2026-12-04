"use client";

import { Button, Panel } from "@/components/ui";

export default function ErrorPage({ reset }: { reset: () => void }) {
  return <main className="error-page" id="main-content"><Panel className="empty-state">
    <h1>Workspace unavailable</h1><p>We couldn’t complete that request right now.</p>
    <Button variant="primary" onClick={reset}>Try again</Button>
  </Panel></main>;
}
