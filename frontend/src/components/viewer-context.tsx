"use client";

import { createContext, useContext, type ReactNode } from "react";
import { can, type Permission, type User } from "@/lib/crm";

type Viewer = Pick<User, "role" | "permissions">;
const ViewerContext = createContext<Viewer | null>(null);

/** Who is signed in, for the parts of a form that only some people get. The API checks every change itself. */
export function ViewerProvider({ viewer, children }: { viewer: Viewer; children: ReactNode }) {
  return <ViewerContext.Provider value={viewer}>{children}</ViewerContext.Provider>;
}

/** Whether they may do this. "admin" takes an administrator. Outside the workspace nobody may. */
export function useMay(right: Permission | "admin"): boolean {
  const viewer = useContext(ViewerContext);
  return viewer !== null && (right === "admin" ? viewer.role === "admin" : can(viewer, right));
}
