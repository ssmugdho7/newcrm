export type TimeOffStatus = "pending" | "approved" | "declined" | "cancelled";
export type TimeOff = {
  id: number; leave_type: string; subject: string; starts_at: string; ends_at: string; reason: string | null; status: TimeOffStatus;
  user: { id: number; name: string }; reviewer: { id: number; name: string } | null; reviewed_at: string | null; review_note: string | null;
  recipients: { id: number; name: string }[]; can_decide: boolean; can_cancel: boolean;
};
export type TimeOffList = { data: TimeOff[]; meta: { can_approve: boolean; types: Record<string, string> } };
export const timeOffStatus: Record<TimeOffStatus, { label: string; tone: string }> = {
  pending: { label: "Waiting for approval", tone: "pill-review" },
  approved: { label: "Approved", tone: "pill-completed" },
  declined: { label: "Declined", tone: "pill-lost" },
  cancelled: { label: "Cancelled", tone: "pill-void" },
};
