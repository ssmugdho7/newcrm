export type CalendarEvent = {
  id: number; title: string; description: string | null; starts_at: string; ends_at: string | null;
  is_public: boolean; color: string | null; owner: { id: number; name: string } | null; mine: boolean; can_edit: boolean;
};

/** Colors offered for personal events; each passes contrast as a stripe next to text. */
export const eventColors: { value: string; label: string }[] = [
  { value: "#245ba0", label: "Blue" }, { value: "#1f7a4d", label: "Green" }, { value: "#b4531f", label: "Orange" },
  { value: "#9b2c5c", label: "Berry" }, { value: "#5b4bb7", label: "Purple" }, { value: "#5f6b7a", label: "Slate" },
];
