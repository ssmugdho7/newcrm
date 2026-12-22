"use client";

import { createContext, useContext } from "react";
import { defaultUploadTypes, uploadAccept, uploadHint, type UploadTypes } from "@/lib/upload-types";
import { useT } from "./i18n-provider";

const UploadTypesContext = createContext<UploadTypes>(defaultUploadTypes);

/** The workspace and portal layouts pass the allowed upload types down to every file picker. */
export function UploadTypesProvider({ value, children }: { value: UploadTypes; children: React.ReactNode }) {
  return <UploadTypesContext.Provider value={value}>{children}</UploadTypesContext.Provider>;
}

/** `accept` and the size limit for a file input, with a matching hint, such as "PDF, PNG or ZIP, up to 10 MB." */
export function useUploadTypes(extra: string[] = []) {
  const upload = useContext(UploadTypesContext);
  const t = useT();
  return { accept: uploadAccept(upload.types, extra), hint: uploadHint(upload, extra, t), maxBytes: upload.max_kb * 1024 };
}
