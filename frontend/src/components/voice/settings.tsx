"use client";

/** Voice commands, part 19: how fast, how loud and with which voice it speaks, and which language it listens to. */
import { useEffect, useState } from "react";
import type { Conversation, View } from "./conversation";
import { canSpeak, SPEEDS } from "./mouth";
import { Pick, Segments, Sheet, Slider, Switch } from "./stage";
import styles from "./stage.module.css";
import { text, type TextKey } from "./text";

/** "Microsoft Ava Online (Natural) - English (United States)" is a long name for Ava. */
const short = (name: string) =>
  name
    .replace(/^(microsoft|google)\s+/i, "")
    .replace(/\s+online\s*\(natural\)/i, "")
    .replace(/\s+-\s+.*$/, "");

export function Settings({ talk, view }: { talk: Conversation; view: View }) {
  const { lang } = view;
  const tell = (key: TextKey) => text(lang, key);
  // Chrome brings its voices a moment later.
  const [voices, setVoices] = useState(() => talk.mouth.voices(lang));
  const [voice, setVoice] = useState(() => talk.mouth.chosen(lang) ?? "");
  useEffect(() => {
    if (!canSpeak()) return;
    const look = () => {
      setVoices(talk.mouth.voices(lang));
      setVoice(talk.mouth.chosen(lang) ?? "");
    };
    const timer = window.setTimeout(look, 0);
    speechSynthesis.addEventListener?.("voiceschanged", look);
    return () => {
      window.clearTimeout(timer);
      speechSynthesis.removeEventListener?.("voiceschanged", look);
    };
  }, [talk, lang]);

  return (
    <Sheet title={tell("settings")} close={tell("closeCard")} onClose={() => talk.show(null)}>
      <div className={styles.settings}>
        {canSpeak() ? (
          <>
            <Segments label={tell("speed")} options={SPEEDS.map((value) => ({ value, label: `${value}×` }))} value={view.speed} onPick={(speed) => talk.setSpeed(speed)} />
            <Slider label={tell("volume")} value={Math.round(view.volume * 100)} onChange={(volume) => talk.setVolume(volume / 100)} />
            {voices.length > 1 ? (
              <Pick
                label={tell("voice")}
                options={[
                  { value: "", label: tell("bestVoice") },
                  ...voices.map((v) => ({ value: v.voiceURI, label: `${short(v.name)} · ${v.lang.replace("_", "-")}${v.localService ? "" : ` · ${tell("online")}`}` })),
                ]}
                value={voice}
                onPick={(uri) => {
                  setVoice(uri);
                  talk.setVoice(uri || null);
                }}
              />
            ) : null}
          </>
        ) : null}
        <Segments
          label={tell("iSpeak")}
          options={[
            { value: "auto", label: tell("both") },
            { value: "en", label: "English" },
            { value: "es", label: "Español" },
          ]}
          value={view.choice}
          onPick={(choice) => talk.setLanguage(choice as View["choice"])}
        />
        {canSpeak() ? <Switch label={tell("aloud")} on={!view.quiet} onChange={(on) => talk.sound(on)} /> : null}
        <button type="button" className={styles.all} onClick={() => talk.show("examples")}>
          {tell("examples")}
        </button>
        <div className={styles.note}>{tell("settingsHint")}</div>
      </div>
    </Sheet>
  );
}
