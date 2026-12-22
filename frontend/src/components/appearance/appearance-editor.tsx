"use client";

import { useActionState, useEffect, useState, startTransition, type FormEvent } from "react";
import { RotateCcw, Save } from "lucide-react";
import { Button, Panel } from "@/components/ui";
import { BrandText } from "@/components/brand-text";
import { DeleteDialog } from "@/components/delete-dialog";
import { FileField } from "@/components/file-field";
import {
  appearanceColorFields, appearanceColorPattern, appearanceDefaults, appearanceImageMaxBytes, appearanceImageTypes,
  themeStyle, type Appearance, type AppearanceSlot,
} from "@/lib/appearance";
import { removeAppearanceImage, saveAppearance } from "@/lib/appearance-actions";
import { AppearanceImage } from "./appearance-image";
import styles from "./appearance-editor.module.css";
import { useT } from "@/components/i18n-provider";

type ImagePreview = { url: string; previous: string | null };
const slots = [
  { id: "background", name: "Background image", hint: "Behind the sign-in introduction and overview banners. Use a wide image." },
  { id: "foreground", name: "Foreground image", hint: "Displayed on the sign-in page. Use a logo or a small illustration." },
] as const;
const logoSlots = [
  { id: "logo", name: "Logo", hint: "Shown at the top of the workspace and portal instead of the brand name. A wide PNG with a clear background works best." },
  { id: "logo_dark", name: "Logo for dark mode", hint: "Used when someone has dark mode on. Leave it empty to use the logo above." },
  { id: "contract_logo", name: "Contract logo", hint: "Printed at the top of contracts and proposals, on screen and when printed. Leave it empty to use the logo." },
  { id: "favicon", name: "Browser icon", hint: "The small icon on browser tabs and bookmarks. A square PNG, at least 32 × 32 pixels." },
] as const;
const copyFields = [
  ["brand_name", "Brand name", 48],
  ["brand_tagline", "Tagline (optional)", 48],
  ["staff_headline", "Staff sign-in headline", 110],
  ["customer_headline", "Customer sign-in headline", 110],
  ["foreground_alt", "Foreground image alt text", 120],
  ["powered_by", "Powered by (optional, under the sign-in form)", 48],
  ["powered_by_url", "Powered by link (https://…)", 200],
] as const;
const optionalCopy: string[] = ["foreground_alt", "brand_tagline", "powered_by", "powered_by_url"];

export function AppearanceEditor({ appearance }: { appearance: Appearance }) {
  const t = useT();
  const [formState, dispatch, busy] = useActionState(saveAppearance, {});
  const [draft, setDraft] = useState(appearance);
  const [staffPreview, setStaffPreview] = useState(true);
  const [background, setBackground] = useState<ImagePreview | null>(null);
  const [foreground, setForeground] = useState<ImagePreview | null>(null);
  const [logoPreview, setLogoPreview] = useState<Partial<Record<AppearanceSlot, string>>>({});

  useEffect(() => () => { if (background) URL.revokeObjectURL(background.url); }, [background]);
  useEffect(() => () => { if (foreground) URL.revokeObjectURL(foreground.url); }, [foreground]);
  useEffect(() => () => { Object.values(logoPreview).forEach((url) => url && URL.revokeObjectURL(url)); }, [logoPreview]);

  function previewFile(slot: AppearanceSlot, file?: File) {
    if (slot !== "background" && slot !== "foreground") {
      setLogoPreview((previous) => ({ ...previous, [slot]: file && URL.createObjectURL(file) }));
      return;
    }
    const preview = file ? { url: URL.createObjectURL(file), previous: appearance[`${slot}_image`] } : null;
    if (slot === "background") setBackground(preview);
    else setForeground(preview);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    // The Remove dialog of a picture is not part of this form, but React still passes its submit up to here.
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    startTransition(() => dispatch(data));
  }

  function errorText(key: string) {
    const text = formState.fields?.[key]?.[0];
    return text ? <small id={`${key}_error`} className="field-error">{t(text)}</small> : null;
  }

  const imageField = (id: AppearanceSlot, name: string, hint: string) => <FileField name={`${id}_file`} label={t(name)} hint={t(hint)} error={errorText(`${id}_file`)}
    accept={appearanceImageTypes.join(",")} maxBytes={appearanceImageMaxBytes} disabled={busy} onFiles={([file]) => previewFile(id, file)} />;

  /** The picture visitors see now. Taking it off works at once, without publishing the rest. */
  const publishedImage = (id: AppearanceSlot, name: string) => appearance[`${id}_image`] && <div className="saved-picture wide" data-published={id}>
    <span className={`file-thumb ${id === "logo_dark" ? styles.onDark : ""}`} aria-hidden="true">
      {/* eslint-disable-next-line @next/next/no-img-element -- a thumbnail of the published image */}
      <img src={appearance[`${id}_image`] ?? ""} alt="" /></span>
    <span className="file-name"><strong>{t("In use now")}</strong><small>{t("A new file replaces it when you publish.")}</small></span>
    <DeleteDialog
      label={t("Remove")}
      title={t("Remove {name}?", { name: t(name).toLowerCase() })}
      description={id === "background" || id === "foreground" ? t("The image will be removed from sign-in and the default appearance will return.") : t("The image will be removed and the default will return.")}
      action={removeAppearanceImage.bind(null, id)}
      submitLabel={t("Remove image")}
      quiet
    /></div>;

  const preview = {
    ...draft,
    background_image: background?.previous === appearance.background_image ? background.url : appearance.background_image,
    foreground_image: foreground?.previous === appearance.foreground_image ? foreground.url : appearance.foreground_image,
  };
  for (const [key] of appearanceColorFields) {
    if (!appearanceColorPattern.test(preview[key])) preview[key] = appearanceDefaults[key];
  }

  return <div className={styles.studio}>
    <form id="appearance-editor" action={dispatch} onSubmit={submit} className={styles.editor} aria-busy={busy}>
      <Panel className={styles.block}>
        <h2>{t("Colors")}</h2>
        <p className={styles.description}>{t("Set the colors shared by pages, panels, links, and primary buttons.")}</p>
        <div className={styles.colors}>
          {appearanceColorFields.map(([key, label]) => <div className="field" key={key}>
            <label htmlFor={key}>{t(label)}</label>
            <div className={styles.colorPair}>
              <input type="color" aria-label={t("Choose {label}", { label: t(label).toLowerCase() })} value={preview[key]}
                onChange={(event) => setDraft({ ...draft, [key]: event.currentTarget.value })} />
              <input id={key} name={key} value={draft[key]} pattern="#[0-9a-fA-F]{6}" maxLength={7} required
                spellCheck={false} autoComplete="off" aria-invalid={Boolean(formState.fields?.[key])}
                aria-describedby={formState.fields?.[key] ? `${key}_error` : undefined}
                onChange={(event) => setDraft({ ...draft, [key]: event.currentTarget.value })} />
            </div>
            {errorText(key)}
          </div>)}
        </div>
      </Panel>

      <Panel className={styles.block}>
        <h2>{t("Brand and welcome text")}</h2>
        <div className={styles.stack}>
          {copyFields.map(([key, label, max]) => <label className="field" key={key}>{t(label)}
            <input type="text" name={key} value={draft[key]} maxLength={max} required={!optionalCopy.includes(key)}
              aria-invalid={Boolean(formState.fields?.[key])} aria-describedby={formState.fields?.[key] ? `${key}_error` : undefined}
              onChange={(event) => setDraft({ ...draft, [key]: event.currentTarget.value })} />
            {errorText(key)}
          </label>)}
        </div>
        <fieldset className="segmented-choice">
          <legend>{t("Brand name and tagline")}</legend>
          {([["two_lines", t("Two lines")], ["one_line", t("One line")]] as const).map(([value, label]) => <label key={value} className={draft.brand_layout === value ? "selected" : undefined}>
            <input type="radio" name="brand_layout" value={value} checked={draft.brand_layout === value} onChange={() => setDraft({ ...draft, brand_layout: value })} />{t(label)}</label>)}
        </fieldset>
        <p className="field-hint">{t("Two lines puts the tagline under the name; one line shows them side by side, like “{brand_name} {brand_tagline}”. A logo, when set, replaces both.", { brand_name: t(draft.brand_name), brand_tagline: t(draft.brand_tagline) })}</p>
      </Panel>

      <Panel className={styles.block}>
        <h2>{t("Logos and browser icon")}</h2>
        <p className={styles.description}>{t("Use JPEG, PNG, or WebP files up to 1.5 MB each. Logos are visible to visitors.")}</p>
        <div className={styles.stack}>
          {logoSlots.map(({ id, name, hint }) => <div className={styles.slot} key={`${id}-${appearance[`${id}_image`]}`}>
            {imageField(id, name, hint)}
            {logoPreview[id] && <span className={`${styles.logoPreview} ${id === "logo_dark" ? styles.onDark : ""}`}>
              {/* eslint-disable-next-line @next/next/no-img-element -- a local preview of the chosen file */}
              <img src={logoPreview[id]} alt="" />
            </span>}
            {publishedImage(id, name)}
          </div>)}
        </div>
      </Panel>

      <Panel className={styles.block}>
        <h2>{t("Sign-in images")}</h2>
        <p className={styles.description}>{t("Use JPEG, PNG, or WebP files up to 1.5 MB each. Published images are visible to visitors.")}</p>
        <div className={styles.stack}>
          {slots.map(({ id, name, hint }) => <div className={styles.slot} key={`${id}-${appearance[`${id}_image`]}`}>{imageField(id, name, hint)}{publishedImage(id, name)}</div>)}
        </div>
      </Panel>

      <div className={styles.formFooter}>
        {formState.message && <p className={`notice ${formState.saved ? "success" : "error"}`} role={formState.saved ? "status" : "alert"}>{t(formState.message)}</p>}
        <div className="form-actions">
          <Button variant="secondary" type="button" onClick={() => setDraft({ ...appearance, ...appearanceDefaults })} disabled={busy}>
            <RotateCcw size={16} /> {t("Load defaults")}
          </Button>
          <Button variant="primary" type="submit" disabled={busy}>
            <Save size={16} /> {busy ? t("Publishing…") : t("Publish appearance")}
          </Button>
        </div>
      </div>
    </form>

    <div className={styles.previewColumn}>
      <Panel className={styles.block}>
        <div className={styles.previewHeading}>
          <h2>{t("Live preview")}</h2>
          <div className={styles.switch} role="group" aria-label={t("Preview workspace")}>
            <Button size="compact" variant={staffPreview ? "primary" : "secondary"} type="button"
              aria-pressed={staffPreview} onClick={() => setStaffPreview(true)}>{t("Staff")}</Button>
            <Button size="compact" variant={staffPreview ? "secondary" : "primary"} type="button"
              aria-pressed={!staffPreview} onClick={() => setStaffPreview(false)}>{t("Customer")}</Button>
          </div>
        </div>
        <div className={`theme-scope ${styles.preview}`} style={themeStyle(preview)}>
          <div className={`${styles.cover} ${preview.background_image ? styles.withImage : ""}`}>
            <span className={`brand ${styles.previewBrand}${preview.brand_layout === "one_line" ? " one-line" : ""}`}><BrandText name={preview.brand_name} tagline={preview.brand_tagline} oneLine={preview.brand_layout === "one_line"} /></span>
            {preview.foreground_image && <div className={styles.art}>
              <AppearanceImage src={preview.foreground_image} alt={preview.foreground_alt} />
            </div>}
            <p className={styles.headline}>{staffPreview ? t(preview.staff_headline) : t(preview.customer_headline)}</p>
          </div>
          <div className={styles.previewBody}>
            <div className={styles.previewCard}>
              <h3>{staffPreview ? t("Staff sign-in") : t("Customer sign-in")}</h3>
              <span className={styles.previewButton}>{t("Sign in")}</span>
            </div>
          </div>
        </div>
        <p className={styles.description}>{t("Changes go live when you publish.")}</p>
      </Panel>
    </div>
  </div>;
}
