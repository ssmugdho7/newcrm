import { useEffect, useEffectEvent, type RefObject } from "react";

/** A form empties itself after an action, behind React's back. This runs right after, to put back what was chosen. */
export function useAfterReset(field: RefObject<HTMLSelectElement | HTMLFieldSetElement | null>, restore: () => void) {
  const put = useEffectEvent(restore);
  useEffect(() => {
    const form = field.current?.form;
    if (!form) return;
    let timer: ReturnType<typeof setTimeout>;
    const onReset = () => { timer = setTimeout(() => put()); };
    form.addEventListener("reset", onReset);
    return () => { clearTimeout(timer); form.removeEventListener("reset", onReset); };
  }, [field]);
}
