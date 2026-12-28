import Link from "@/platform/link";
import { GroupForm, PersonPicker } from "@/components/chat/forms";
import { crmApi, getT, requireUser, translatedTitle } from "@/lib/api";
import type { ChatIndex } from "@/lib/chat";

export const generateMetadata = translatedTitle("New conversation");

export default async function NewChat() {
  const t = await getT();
  await requireUser("staff");
  const { people } = await crmApi<ChatIndex>("/chat/rooms");
  return <>
    <Link href="/admin/chat" className="back-link">{t("Team chat")}</Link>
    <div className="page-heading"><div><h1>{t("New conversation")}</h1><p>{t("Only the people in a conversation can read it.")}</p></div></div>
    <div className="chat-new"><PersonPicker people={people} /><GroupForm people={people} /></div>
  </>;
}
