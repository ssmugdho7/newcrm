"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Copy, Download, Eye, File as FileIcon, FileText, Folder, FolderInput, FolderPlus, Globe, Lock, MoreHorizontal, Pencil, Trash2, Upload, Users } from "lucide-react";
import { DeletePrompt } from "@/components/delete-dialog";
import { Button } from "@/components/ui";
import { formatBytes, mediaFileHref, mediaMaxBytes, mediaVisibilities, type MediaFile, type MediaFolder, type MediaListing, type MediaVisibility } from "@/lib/media";
import {
  createMediaFolder, deleteMediaFile, deleteMediaFolder, moveMediaFile, refreshMedia, renameMediaFile, updateMediaFolder, uploadMediaFile, type MediaState,
} from "@/lib/media-actions";
import { useT } from "@/components/i18n-provider";
import { intlLocale, type T } from "@/lib/i18n";

type Item = { type: "folder"; folder: MediaFolder } | { type: "file"; file: MediaFile };
type Dialog = { kind: "new-folder" } | { kind: "rename"; item: Item } | { kind: "move"; file: MediaFile } | { kind: "delete"; item: Item } | { kind: "share"; folder: MediaFolder };
type Menu = { item: Item; x: number; y: number };

const visibilityIcons: Record<MediaVisibility, typeof Lock> = { private: Lock, team: Users, public: Globe };
const day = (iso: string | null, t: T) => iso ? new Intl.DateTimeFormat(intlLocale(t.locale), { month: "short", day: "numeric", year: "numeric" }).format(new Date(iso)) : "";

export function VisibilityPill({ visibility }: { visibility: MediaVisibility }) {
  const t = useT();
  const Icon = visibilityIcons[visibility];
  return <span className={`pill media-visibility ${visibility}`}><Icon size={13} aria-hidden="true" />{t(mediaVisibilities[visibility].label)}</span>;
}

/** A small modal form, rendered at the end of the page so it never nests inside another form. */
function FormDialog({ title, children, onClose, action, submit, state, pending }: {
  title: string; children: ReactNode; onClose: () => void; action: (form: FormData) => void; submit: string; state: MediaState; pending: boolean;
}) {
  const t = useT();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => { if (dialog.current && !dialog.current.open) dialog.current.showModal(); }, []);
  useEffect(() => { if (state.saved) dialog.current?.close(); }, [state.saved, state.stamp]);
  return createPortal(<dialog ref={dialog} className="media-dialog panel" aria-labelledby={titleId} onClose={onClose} onCancel={(event) => { if (pending) event.preventDefault(); }}>
    <h2 id={titleId}>{title}</h2>
    <form action={action} className="form-stack">
      {children}
      {state.message && !state.saved && <p className="notice error" role="alert">{t(state.message)}</p>}
      <div className="form-actions">
        <Button type="button" disabled={pending} onClick={() => dialog.current?.close()}>{t("Cancel")}</Button>
        <Button variant="primary" disabled={pending}>{pending ? t("Saving…") : submit}</Button>
      </div>
    </form>
  </dialog>, document.body);
}

function NewFolderDialog({ parent, onClose }: { parent: MediaFolder | null; onClose: () => void }) {
  const t = useT();
  const [state, action, pending] = useActionState(createMediaFolder.bind(null, parent?.id ?? null), {});
  return <FormDialog title={parent ? t("New folder in {name}", { name: parent.name }) : t("New folder")} onClose={onClose} action={action} submit={t("Add folder")} state={state} pending={pending}>
    <label className="field">{t("Name")}<input name="name" required maxLength={120} autoFocus autoComplete="off" /></label>
    {parent ? <p className="field-hint">{t("It follows {name}:", { name: parent.name })} <VisibilityPill visibility={parent.visibility} /></p>
      : <VisibilityChoice value="team" />}
  </FormDialog>;
}

function VisibilityChoice({ value }: { value: MediaVisibility }) {
  const t = useT();
  return <fieldset className="choice-list">
    <legend>{t("Who can see it")}</legend>
    {(Object.keys(mediaVisibilities) as MediaVisibility[]).map((key) => <label key={key} className="checkbox-row media-choice">
      <input type="radio" name="visibility" value={key} defaultChecked={key === value} required />
      <span><strong>{t(mediaVisibilities[key].label)}</strong><small>{t(mediaVisibilities[key].hint)}</small></span>
    </label>)}
  </fieldset>;
}

function ShareDialog({ folder, onClose }: { folder: MediaFolder; onClose: () => void }) {
  const t = useT();
  const [state, action, pending] = useActionState(updateMediaFolder.bind(null, folder.id), {});
  return <FormDialog title={t("Who can see {name}", { name: folder.name })} onClose={onClose} action={action} submit={t("Save")} state={state} pending={pending}>
    <VisibilityChoice value={folder.visibility} />
    <p className="field-hint">{t("Folders inside it follow. Turning off public links stops the old links from working.")}</p>
  </FormDialog>;
}

function RenameDialog({ item, onClose }: { item: Item; onClose: () => void }) {
  const t = useT();
  const isFile = item.type === "file";
  const [state, action, pending] = useActionState(isFile ? renameMediaFile.bind(null, item.file.id) : updateMediaFolder.bind(null, item.folder.id), {});
  const name = isFile ? item.file.name : item.folder.name;
  return <FormDialog title={t("Rename {name}", { name })} onClose={onClose} action={action} submit={t("Rename")} state={state} pending={pending}>
    <label className="field">{t("New name")}<input name="name" required maxLength={isFile ? 180 : 120} defaultValue={name} autoFocus autoComplete="off"
      onFocus={(event) => { const dot = isFile ? event.currentTarget.value.lastIndexOf(".") : -1; event.currentTarget.setSelectionRange(0, dot > 0 ? dot : event.currentTarget.value.length); }} /></label>
    {isFile && <p className="field-hint">{t("The file keeps its type")} ({name.split(".").pop()}).</p>}
  </FormDialog>;
}

function MoveDialog({ file, folders, onClose }: { file: MediaFile; folders: { id: number; path: string }[]; onClose: () => void }) {
  const t = useT();
  const [state, action, pending] = useActionState(moveMediaFile.bind(null, file.id), {});
  return <FormDialog title={t("Move {name}", { name: file.name })} onClose={onClose} action={action} submit={t("Move")} state={state} pending={pending}>
    <label className="field">{t("To")}<select name="folder_id" defaultValue={file.folder_id ?? ""} autoFocus>
      <option value="">{t("My files (only me)")}</option>
      {folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.path}</option>)}
    </select></label>
  </FormDialog>;
}

function DeleteItem({ item, onClose }: { item: Item; onClose: () => void }) {
  const t = useT();
  const action = item.type === "file" ? deleteMediaFile.bind(null, item.file.id) : deleteMediaFolder.bind(null, item.folder.id);
  const description = item.type === "file"
    ? item.file.public_path ? t("{name} moves to Trash, where an administrator can restore it. Its public link stops working.", { name: item.file.name }) : t("{name} moves to Trash, where an administrator can restore it.", { name: item.file.name })
    : t("{name} is deleted. Only an empty folder can be deleted, so move or delete what is in it first.", { name: item.folder.name });
  return createPortal(<DeletePrompt title={item.type === "file" ? t("Delete this file?") : t("Delete this folder?")} description={description} action={action} onClose={onClose} />, document.body);
}

/** The right-click menu, also opened by each item's "More actions" button and the keyboard. */
function ItemMenu({ menu, onClose, onPick }: { menu: Menu; onClose: () => void; onPick: (choice: string) => void }) {
  const t = useT();
  const list = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState({ left: menu.x, top: menu.y });
  useEffect(() => {
    const element = list.current;
    if (!element) return;
    const box = element.getBoundingClientRect();
    setPosition({ left: Math.max(8, Math.min(menu.x, window.innerWidth - box.width - 8)), top: Math.max(8, Math.min(menu.y, window.innerHeight - box.height - 8)) });
    element.querySelector<HTMLButtonElement>("[role=menuitem]")?.focus();
    const away = (event: Event) => { if (!element.contains(event.target as Node)) onClose(); };
    document.addEventListener("pointerdown", away);
    window.addEventListener("resize", onClose);
    window.addEventListener("scroll", onClose, true);
    return () => { document.removeEventListener("pointerdown", away); window.removeEventListener("resize", onClose); window.removeEventListener("scroll", onClose, true); };
  }, [menu, onClose]);

  const { item } = menu;
  const entries: [string, string, typeof Eye, boolean][] = item.type === "file"
    ? [
      ["open", item.file.previewable ? t("Open") : t("Download"), item.file.previewable ? Eye : Download, true],
      ["download", t("Download"), Download, item.file.previewable],
      ["copy", item.file.public_path ? t("Copy public link") : t("Copy link"), Copy, true],
      ["rename", t("Rename…"), Pencil, item.file.can_change],
      ["move", t("Move to…"), FolderInput, item.file.can_change],
      ["delete", t("Delete…"), Trash2, item.file.can_change],
    ]
    : [
      ["open", t("Open"), Folder, true],
      ["copy", t("Copy link"), Copy, true],
      ["rename", t("Rename…"), Pencil, item.folder.can_manage],
      ["share", t("Who can see it…"), Users, item.folder.can_manage && item.folder.top_level],
      ["delete", t("Delete…"), Trash2, item.folder.can_manage],
    ];
  const keys = (event: React.KeyboardEvent) => {
    const items = [...(list.current?.querySelectorAll<HTMLButtonElement>("[role=menuitem]") ?? [])];
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === "Escape" || event.key === "Tab") { event.preventDefault(); onClose(); }
    if (event.key === "ArrowDown") { event.preventDefault(); items[(at + 1) % items.length]?.focus(); }
    if (event.key === "ArrowUp") { event.preventDefault(); items[(at - 1 + items.length) % items.length]?.focus(); }
    if (event.key === "Home") { event.preventDefault(); items[0]?.focus(); }
    if (event.key === "End") { event.preventDefault(); items[items.length - 1]?.focus(); }
  };
  return createPortal(<div ref={list} className="media-menu panel" role="menu" aria-label={t("Actions for {detail}", { detail: item.type === "file" ? item.file.name : item.folder.name })}
    style={{ left: position.left, top: position.top }} onKeyDown={keys}>
    {entries.filter(([, , , shown]) => shown).map(([key, label, Icon]) => <button key={key} type="button" role="menuitem" tabIndex={-1}
      className={key === "delete" ? "danger-text" : undefined} onClick={() => onPick(key)}><Icon size={15} aria-hidden="true" />{label}</button>)}
  </div>, document.body);
}

function Tile({ item, href, onMenu }: { item: Item; href: string; onMenu: (item: Item, x: number, y: number) => void }) {
  const t = useT();
  const name = item.type === "file" ? item.file.name : item.folder.name;
  const openMenu = (event: React.MouseEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    onMenu(item, box.left, box.bottom + 4);
  };
  let preview: ReactNode;
  if (item.type === "folder") preview = <Folder size={34} aria-hidden="true" />;
  // eslint-disable-next-line @next/next/no-img-element -- streamed from the API through this site, sized by CSS
  else if (item.file.kind === "image" && item.file.previewable) preview = <img src={mediaFileHref(item.file.id, true)} alt="" loading="lazy" />;
  else preview = item.file.kind === "pdf" ? <FileText size={32} aria-hidden="true" /> : <FileIcon size={32} aria-hidden="true" />;
  return <li className={`media-tile ${item.type}`} onContextMenu={(event) => { event.preventDefault(); onMenu(item, event.clientX, event.clientY); }}>
    <Link href={href} className="media-tile-link" prefetch={false} {...(item.type === "file" && !item.file.previewable ? { download: item.file.name } : {})}
      {...(item.type === "file" && item.file.previewable ? { target: "_blank", rel: "noopener" } : {})}>
      <span className="media-preview">{preview}</span>
      <span className="media-name">{name}</span>
      <small>{item.type === "file"
        ? <>{formatBytes(item.file.size)} · {day(item.file.created_at, t)}{item.file.folder && item.file.folder.length > 0 && <> · {item.file.folder.map((part) => part.name).join(" / ")}</>}</>
        : <VisibilityPill visibility={item.folder.visibility} />}</small>
    </Link>
    <button type="button" className="media-more" aria-label={t("More actions for {name}", { name })} aria-haspopup="menu" onClick={openMenu}><MoreHorizontal size={17} aria-hidden="true" /></button>
  </li>;
}

export function MediaLibrary({ listing, query }: { listing: MediaListing; query: string }) {
  const t = useT();
  const router = useRouter();
  const { folder, folders, files } = listing.data;
  const allFolders = listing.meta?.folders ?? [];
  const types = listing.meta?.upload_types ?? [];
  const [menu, setMenu] = useState<Menu | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  const folderHref = (id: number) => `/admin/media?folder=${id}`;
  const fileHref = (file: MediaFile) => mediaFileHref(file.id, file.previewable);
  const canAdd = query === "";

  async function upload(list: FileList | File[]) {
    const chosen = [...list];
    if (!chosen.length || uploading) return;
    setUploading(true);
    const problems: string[] = [];
    let added = 0;
    for (const [index, file] of chosen.entries()) {
      setStatus({ text: t("Uploading {index} of {count}: {name}", { index: index + 1, count: chosen.length, name: file.name }) });
      if (file.size > mediaMaxBytes) { problems.push(`${file.name} is over 10 MB.`); continue; }
      const form = new FormData();
      form.set("file", file);
      const result = await uploadMediaFile(folder?.id ?? null, form);
      if (result.saved) added++; else problems.push(result.message ?? `${file.name} could not be uploaded.`);
    }
    await refreshMedia();
    router.refresh();
    setUploading(false);
    setStatus(problems.length
      ? { text: `${added ? `${added} uploaded. ` : ""}${problems.join(" ")}`, error: true }
      : { text: added === 1 ? t("1 file uploaded.") : t("{added} files uploaded.", { added }) });
    if (picker.current) picker.current.value = "";
  }

  async function copy(path: string) {
    try {
      await navigator.clipboard.writeText(new URL(path, window.location.origin).toString());
      setStatus({ text: t("Link copied.") });
    } catch {
      setStatus({ text: t("Copy this link: {link}", { link: String(new URL(path, window.location.origin)) }), error: true });
    }
  }

  function pick(choice: string) {
    if (!menu) return;
    const { item } = menu;
    setMenu(null);
    if (choice === "open") {
      if (item.type === "folder") router.push(folderHref(item.folder.id));
      else if (item.file.previewable) window.open(fileHref(item.file), "_blank", "noopener");
      else window.location.assign(mediaFileHref(item.file.id));
    }
    if (choice === "download" && item.type === "file") window.location.assign(mediaFileHref(item.file.id));
    if (choice === "copy") void copy(item.type === "folder" ? folderHref(item.folder.id) : item.file.public_path ?? fileHref(item.file));
    if (choice === "rename") setDialog({ kind: "rename", item });
    if (choice === "move" && item.type === "file") setDialog({ kind: "move", file: item.file });
    if (choice === "share" && item.type === "folder") setDialog({ kind: "share", folder: item.folder });
    if (choice === "delete") setDialog({ kind: "delete", item });
  }

  const items: Item[] = [...folders.map((entry) => ({ type: "folder" as const, folder: entry })), ...files.map((entry) => ({ type: "file" as const, file: entry }))];
  const closeDialog = () => setDialog(null);
  const where = folder ? folder.name : t("My files");

  return <section aria-label={t("Media library")} className={`media-library${dragging ? " dragging" : ""}`}
    onDragOver={(event) => { if (canAdd && event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } }}
    onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
    onDrop={(event) => { if (!canAdd) return; event.preventDefault(); setDragging(false); void upload(event.dataTransfer.files); }}>
    <div className="media-toolbar">
      <form className="media-search" role="search" action="/admin/media">
        <label className="visually-hidden" htmlFor="media-q">{t("Search files by name")}</label>
        <input id="media-q" name="q" type="search" defaultValue={query} placeholder={t("Search files by name")} maxLength={100} />
        <Button size="compact">{t("Search")}</Button>
        {query && <Link className="button secondary compact" href="/admin/media">{t("Clear")}</Link>}
      </form>
      {canAdd && <div className="media-actions">
        <Button type="button" onClick={() => setDialog({ kind: "new-folder" })}><FolderPlus size={16} aria-hidden="true" />{t("New folder")}</Button>
        <Button type="button" variant="primary" disabled={uploading} onClick={() => picker.current?.click()}><Upload size={16} aria-hidden="true" />{uploading ? t("Uploading…") : t("Upload files")}</Button>
        <input ref={picker} type="file" name="file" multiple hidden accept={types.map((type) => `.${type}`).join(",")} onChange={(event) => event.currentTarget.files && void upload(event.currentTarget.files)} />
      </div>}
    </div>
    {folder?.top_level && folder.can_manage && <p className="media-folder-note"><VisibilityPill visibility={folder.visibility} />
      <Button type="button" size="compact" onClick={() => setDialog({ kind: "share", folder })}>{t("Change who can see it")}</Button></p>}
    {folder && !folder.top_level && <p className="media-folder-note"><VisibilityPill visibility={folder.visibility} /> <span className="muted">{t("Follows its top folder.")}</span></p>}
    <p className="sr-status" role="status" aria-live="polite">{status && !status.error ? status.text : ""}</p>
    {status?.error && <p className="notice error" role="alert">{status.text}</p>}
    {status && !status.error && <p className="notice success" aria-hidden="true">{status.text}</p>}
    {items.length ? <ul className="media-grid">{items.map((item) => <Tile key={`${item.type}-${item.type === "file" ? item.file.id : item.folder.id}`} item={item}
      href={item.type === "folder" ? folderHref(item.folder.id) : fileHref(item.file)} onMenu={(target, x, y) => setMenu({ item: target, x, y })} />)}</ul>
      : <div className="empty-state media-empty"><Folder size={28} aria-hidden="true" />
        <h3>{query ? t("No files match") : t("{where} is empty", { where })}</h3>
        <p>{query ? t("Try another part of the name.") : folder ? t("Drop files here, or use Upload files.") : t("Add a folder to share files with the team, or upload files only you can see.")}</p></div>}
    {canAdd && <p className="field-hint">{t("Drop files anywhere here, or right-click a file or folder for more. Up to 10 MB each: {types}.", { types: types.join(", ") })}</p>}
    {menu && <ItemMenu menu={menu} onClose={() => setMenu(null)} onPick={pick} />}
    {dialog?.kind === "new-folder" && <NewFolderDialog parent={folder} onClose={closeDialog} />}
    {dialog?.kind === "rename" && <RenameDialog item={dialog.item} onClose={closeDialog} />}
    {dialog?.kind === "move" && <MoveDialog file={dialog.file} folders={allFolders} onClose={closeDialog} />}
    {dialog?.kind === "share" && <ShareDialog folder={dialog.folder} onClose={closeDialog} />}
    {dialog?.kind === "delete" && <DeleteItem item={dialog.item} onClose={closeDialog} />}
  </section>;
}
