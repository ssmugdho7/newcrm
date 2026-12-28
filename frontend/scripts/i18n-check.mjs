// Lists English text the screens show through t(…) that has no Spanish in src/lib/i18n-es.ts or
// src/lib/i18n-es-staff.ts, and fails if any is missing. It finds:
//   - texts written in t("…"), including both sides of t(one ? "…" : "…"), and in translatedTitle("…");
//   - labels kept in constants and shown with t(labels[key]), t(option.label) and the like;
//   - names, hints and descriptions kept in constants that only reach t(…) through props or another file;
//   - the messages server actions return (src/lib/*-actions.ts), which forms show with t(state.message).
// Labels that come from the API can't be found this way: they live in src/lib/i18n-es-api.ts and a backend test checks them.
// Run: npm run i18n:check   (add -- --list for the missing texts alone, or -- --unused for unused Spanish)
import ts from "typescript";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const config = ts.getParsedCommandLineOfConfigFile(`${root}tsconfig.json`, { noEmit: true, incremental: false }, { ...ts.sys, onUnRecoverableConfigFileDiagnostic(problem) { throw new Error(ts.flattenDiagnosticMessageText(problem.messageText, "\n")); } });
const program = ts.createProgram(config.fileNames, config.options);
const checker = program.getTypeChecker();
const sources = program.getSourceFiles().filter((file) => file.fileName.startsWith(`${root}src/`));
const dictionaries = ["src/lib/i18n-es.ts", "src/lib/i18n-es-staff.ts", "src/lib/i18n-es-api.ts"].map((name) => program.getSourceFile(root + name));

const known = new Map();
const twice = [];
for (const file of dictionaries) {
  (function visit(node) {
    if (ts.isPropertyAssignment(node) && ts.isStringLiteral(node.name)) {
      if (known.has(node.name.text)) twice.push(node.name.text);
      known.set(node.name.text, node.initializer.text ?? "");
    }
    ts.forEachChild(node, visit);
  })(file);
}

const used = new Map();
const words = (text) => /\p{L}/u.test(text) && !/^https?:|^[a-z\d]+([_/-][a-z\d]+)+$/.test(text);
const add = (text, node) => { if (words(text) && !used.has(text)) used.set(text, node.getSourceFile().fileName.slice(root.length + 4)); };
const isLiteral = (node) => ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node);

function bare(node) {
  while (node && (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression(node))) node = node.expression;
  return node;
}

/** The array or object a callback parameter comes from: `labels` in labels.map((label) => …) and Object.entries(labels).map(…). */
function listOf(parameter) {
  const call = parameter.parent.parent;
  if (!ts.isCallExpression(call) || !ts.isPropertyAccessExpression(call.expression) || parameter.parent.parameters[0] !== parameter) return undefined;
  return call.expression.expression;
}

/** Every text an expression can stand for, as far as constants in the code tell. */
function texts(expression, property, found = new Set(), depth = 0) {
  const node = bare(expression);
  if (!node || depth > 14) return found;
  const next = (child, name = property) => texts(child, name, found, depth + 1);
  if (isLiteral(node)) { if (!property) found.add(node.text); return found; }
  if (ts.isConditionalExpression(node)) { next(node.whenTrue); next(node.whenFalse); return found; }
  if (ts.isBinaryExpression(node)) { next(node.left); next(node.right); return found; }
  if (ts.isObjectLiteralExpression(node)) {
    const own = node.properties.filter((item) => ts.isPropertyAssignment(item));
    const match = property ? own.filter((item) => item.name.text === property) : own;
    for (const item of match) next(item.initializer, undefined);
    if (property && !match.length) for (const item of own) if (!isLiteral(bare(item.initializer))) next(item.initializer);
    for (const item of node.properties) if (ts.isSpreadAssignment(item)) next(item.expression);
    return found;
  }
  if (ts.isArrayLiteralExpression(node) && property?.startsWith("#")) { // [["name", "Label"], …].map(([name, label]) => …)
    for (const item of node.elements) if (ts.isArrayLiteralExpression(bare(item))) { const cell = bare(item).elements[Number(property.slice(1))]; if (cell) next(cell, undefined); }
    return found;
  }
  if (ts.isArrayLiteralExpression(node)) { for (const item of node.elements) next(ts.isSpreadElement(item) ? item.expression : item); return found; }
  if (ts.isPropertyAccessExpression(node)) return next(node.expression, node.name.text);
  if (ts.isElementAccessExpression(node)) return next(node.expression);
  if (ts.isCallExpression(node)) {
    const callee = bare(node.expression);
    if (ts.isPropertyAccessExpression(callee)) return callee.expression.getText() === "Object" && node.arguments[0] ? next(node.arguments[0]) : next(callee.expression);
    const symbol = checker.getSymbolAtLocation(callee);
    const target = symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
    const made = target?.valueDeclaration;
    const body = made && (ts.isVariableDeclaration(made) && made.initializer ? bare(made.initializer) : made);
    if (body && (ts.isArrowFunction(body) || ts.isFunctionDeclaration(body)) && body.body) {
      if (!ts.isBlock(body.body)) next(body.body);
      else (function returns(child) { if (ts.isReturnStatement(child) && child.expression) next(child.expression); if (!ts.isFunctionLike(child)) ts.forEachChild(child, returns); })(body.body);
    }
    return found;
  }
  if (!ts.isIdentifier(node)) return found;
  const symbol = checker.getSymbolAtLocation(node);
  const declared = (symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol)?.valueDeclaration;
  if (!declared) return found;
  if (ts.isVariableDeclaration(declared)) return declared.initializer ? next(declared.initializer) : found;
  if (ts.isParameter(declared)) { const list = listOf(declared); return list ? next(list) : found; }
  if (ts.isBindingElement(declared)) {
    let holder = declared.parent.parent;
    while (ts.isBindingElement(holder)) holder = holder.parent.parent;
    const list = ts.isParameter(holder) ? listOf(holder) : undefined;
    const position = ts.isObjectBindingPattern(declared.parent) || !list || /^Object\./.test(list.getText()) ? undefined : `#${declared.parent.elements.indexOf(declared)}`;
    const name = ts.isObjectBindingPattern(declared.parent) ? (declared.propertyName ?? declared.name).getText() : position;
    if (ts.isVariableDeclaration(holder)) return holder.initializer ? next(holder.initializer, name) : found;
    return list ? next(list, name) : found;
  }
  return found;
}

// Pages for people who are signed out, or who aren't users (vendors, applicants, website visitors), stay in English.
const englishOnly = /\/(sign-in-form|sign-in-page|signup-form|application-form|booking-form|vendor-application|vendor-portal|confirm-receipt|password-forms|public-[\w-]+)\.tsx$|\/src\/app\/(?!admin\/\(workspace\)|portal\/)|\/lib\/(appearance|media-proxy|pdf-proxy)\.ts$/;
// The voice answers in the language that was spoken, not the reader's, so these files hold both languages side by side.
// So does the page for an address that doesn't exist: nobody knows yet who reads it.
const bothLanguages = /\/components\/voice\/(text|catalog|answers|reach|talk|exact)\.ts$|\/platform\/router\.tsx$/;
const shownKeys = new Set(["label", "title", "name", "description", "hint", "help", "off", "empty", "heading", "summary", "blurb"]);

/** A name or sentence kept in a constant: { label: "Chime" }, ["brand_name", "Brand name"] or { off: "Not connected" }. */
function isShownConstant(node) {
  if (!/^\p{Lu}.*\p{Ll}/u.test(node.text) || /^[A-Z][a-z]+\/[A-Z]|^[A-Z][\w]*(-[A-Z]\w*)+$/.test(node.text)) return false;
  let holder = node.parent;
  const inList = ts.isArrayLiteralExpression(holder);
  if (!inList && !(ts.isPropertyAssignment(holder) && shownKeys.has(holder.name.text))) return false;
  while (holder && !ts.isFunctionLike(holder) && !ts.isVariableStatement(holder)) holder = holder.parent;
  return Boolean(holder && ts.isVariableStatement(holder));
}

// Attributes people see or hear, on elements and on our own components.
const shownAttributes = /^(placeholder|aria-label|aria-description|title|alt|label|submitLabel|description|heading|lede|hint|summary|empty|note)$/;
const properNames = /^(Smart Choice|Contractors USA|Smart Choice Contractors USA|Google|Telegram|Twilio|Square|Plaid|CSV|PDF|English|Esc|Ctrl K|Español|SmartChoice)$/;
const notWords = /^\S*[.?/{@_]\S*$|^[A-Z]+$/; // addresses, {blanks} and codes such as INBOX
const bareTexts = [];

/** English shown without t(…), which would stay English for everybody: <h2>Notes</h2>, title="Notes", {open ? "Hide" : "Show"}. */
function findBare(node, file) {
  const flag = (raw) => {
    const text = raw.replace(/&\w+;/g, " ").replace(/\s+/g, " ").trim();
    if (/\p{L}{2}/u.test(text) && !properNames.test(text) && !notWords.test(text)) bareTexts.push(`${JSON.stringify(text.slice(0, 90))}  (${file.fileName.slice(root.length + 4)}:${file.getLineAndCharacterOfPosition(node.getStart(file)).line + 1})`);
  };
  const shown = (value) => {
    const inner = bare(value);
    if (!inner) return;
    if (isLiteral(inner)) flag(inner.text);
    else if (ts.isConditionalExpression(inner)) { shown(inner.whenTrue); shown(inner.whenFalse); }
    else if (ts.isBinaryExpression(inner)) { if (inner.operatorToken.kind !== ts.SyntaxKind.AmpersandAmpersandToken) shown(inner.left); shown(inner.right); }
    else if (ts.isTemplateExpression(inner)) { flag([inner.head, ...inner.templateSpans.map((span) => span.literal)].map((part) => part.text).join(" ")); for (const span of inner.templateSpans) shown(span.expression); }
  };
  if (ts.isJsxText(node)) flag(node.text);
  else if (ts.isJsxExpression(node) && !ts.isJsxAttribute(node.parent)) shown(node.expression);
  else if (ts.isJsxAttribute(node) && node.initializer && shownAttributes.test(node.name.getText(file))) shown(ts.isJsxExpression(node.initializer) ? node.initializer.expression : node.initializer);
  else if (ts.isBindingElement(node) && node.initializer && shownAttributes.test(node.name.getText(file))) shown(node.initializer);
}

for (const file of sources) {
  if (dictionaries.includes(file)) continue;
  const screen = file.fileName.endsWith(".tsx") && !englishOnly.test(file.fileName) && !bothLanguages.test(file.fileName);
  const action = /actions\.ts$|\/app\/help-chat\/route\.ts$/.test(file.fileName);
  (function visit(node) {
    if (ts.isCallExpression(node) && node.arguments[0]) {
      const callee = node.expression.getText(file);
      if (callee === "t" || callee === "say" || callee === "(await getT())" || callee === "translatedTitle") for (const text of texts(node.arguments[0])) add(text, node);
    }
    // Sentences in server actions (and the Help chat's route) are messages for the screen that called them.
    if (action && isLiteral(node) && (/^\p{Lu}.* .*[.?!]$/u.test(node.text) || (/^\p{Lu}/u.test(node.text) && ts.isPropertyAssignment(node.parent) && node.parent.name.getText(file) === "message"))) add(node.text, node);
    if (isLiteral(node) && !englishOnly.test(file.fileName) && !bothLanguages.test(file.fileName) && isShownConstant(node)) add(node.text, node);
    if (screen) findBare(node, file);
    ts.forEachChild(node, visit);
  })(file);
}

const missing = [...used].filter(([text]) => !known.has(text));
// A translation must keep every {placeholder} of its English text.
const holders = (text) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join();
const broken = [...known].filter(([text, spanish]) => !spanish.trim() || holders(text) !== holders(spanish)).map(([text]) => text);

if (process.argv.includes("--list")) { for (const [text, path] of missing) console.log(JSON.stringify([text, path])); process.exit(0); }
if (process.argv.includes("--unused")) { for (const text of known.keys()) if (!used.has(text)) console.log(text); process.exit(0); }
const report = (title, list) => { if (list.length) { console.error(`${list.length} ${title}`); for (const line of list) console.error(`  ${line}`); } };
report("English text(s) have no Spanish in src/lib/i18n-es-staff.ts (or i18n-es.ts for the customer portal):", missing.map(([text, path]) => `${JSON.stringify(text)}  (${path})`));
report("Spanish text(s) lost or changed a {placeholder}:", broken);
report("English text(s) are in the dictionary twice:", twice);
report("text(s) are shown without t(…), so they stay English for everybody:", bareTexts);
if (missing.length || bareTexts.length || broken.length || twice.length) process.exit(1);
console.log(`Spanish covers all ${used.size} texts on the screens.`);
