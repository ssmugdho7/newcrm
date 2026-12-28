import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "../app/globals.css";
// All the styles are one file that the browser keeps. Loading them page by page would make pages jump.
import.meta.glob("/src/components/**/*.css", { eager: true });
