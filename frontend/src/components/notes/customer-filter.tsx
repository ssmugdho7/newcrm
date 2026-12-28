"use client";

import { useState } from "react";
import { PartyPicker } from "@/components/agreements/party-picker";
import { useT } from "@/components/i18n-provider";
import type { Party } from "@/lib/agreement-actions";
import { findNoteRecords } from "@/lib/note-actions";

const find = (query: string) => findNoteRecords("customer", query);

/** Notes on one customer, and on their projects, papers and tickets. */
export function CustomerFilter({ start }: { start: { id: number; name: string } | null }) {
  const t = useT();
  const [customer, setCustomer] = useState<Party | null>(start && { type: "customer", ...start });
  return <PartyPicker kind="contract" optional value={customer} onChange={setCustomer} find={find} words={{ label: t("Customer"), placeholder: t("Search customers by name…"), name: "customer" }} />;
}
