/** Messages between parts of the staff workspace that don't share a parent. */
/** Opens the help chat with a question (`detail`). */
export const askHelpEvent = "crm:ask-help";
/** The help chat's answer to that question (`detail`, "" when it has none). */
export const helpAnswerEvent = "crm:help-answer";
/** Changes the theme (`detail`: "light" or "dark"), as the button in the top bar does. */
export const setThemeEvent = "crm:set-theme";
