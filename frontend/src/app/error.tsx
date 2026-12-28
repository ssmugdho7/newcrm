"use client";

import { ErrorScreen } from "@/components/error-screen";

/** For pages outside the workspace and the portal, or when one of those could not start. Nobody's language is known here. */
export default function RootError({ error }: { error: Error }) {
  return <main className="error-page" id="main-content"><ErrorScreen error={error} home="/">
    <p lang="es">Esta página no se cargó. Vuelva a cargarla. Si estaba guardando algo, búsquelo antes de escribirlo otra vez: puede que ya esté guardado.</p>
  </ErrorScreen></main>;
}
