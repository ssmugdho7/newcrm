import { fileUnavailable, proxyFile } from "@/lib/file-proxy";
import { recordId } from "@/lib/purchasing";

const recordTypes = ["agreement", "sales-document", "expense", "lead", "task", "note"];

export async function GET(_: Request, { params }: { params: Promise<{ type: string; id: string; file: string }> }) {
  const route = await params;
  const record = recordId(route.id), id = recordId(route.file);
  return recordTypes.includes(route.type) && record !== null && id !== null ? proxyFile(`/records/${route.type}/${record}/files/${id}`, true) : fileUnavailable();
}
