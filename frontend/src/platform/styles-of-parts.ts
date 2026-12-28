// All the styles are one file that the browser keeps. Loading them page by page would make pages jump.
// Many of these belong to pages, which are built apart from this. Using what comes back keeps Vite from leaving those out.
const parts = import.meta.glob("/src/**/*.module.css", { eager: true, import: "default" });
if (!Object.values(parts).every(Boolean)) throw new Error("Styles are missing");
