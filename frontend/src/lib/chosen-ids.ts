/** The ids ticked in a list of checkboxes, such as the people picked in StaffCheckboxes. */
export function chosenIds(data: FormData, name: string): number[] {
  return data.getAll(name).filter((value): value is string => typeof value === "string" && /^\d{1,15}$/.test(value)).map(Number);
}
