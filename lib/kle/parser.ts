import type { CheckIssue, FieldKind, KleField, KleScript, KleSection, KleWork } from "./types";

const HEADER_KEYS = ["mode", "app", "name", "model", "version"] as const;
const FIELD_KINDS = new Set<FieldKind>(["text", "number", "money", "date", "bool", "email", "state"]);
const APP_TYPES = ["api", "web", "mobile", "cli", "desktop", "worker", "library", "fullstack", "bot", "data"];
const MODEL_MAP: Record<string, string[]> = {
  claude: ["opus-4.5", "haiku-5.5", "sonnet-5.5"],
};
const NAME_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const BACKEND_ONLY =
  'Pages were removed and Kaylee is backend-only, so build an API app with app: "api".';

function issue(line: number, message: string): CheckIssue {
  return { line, message: line > 0 ? `line ${line}: ${message}` : message };
}

function stripComment(raw: string): string {
  let inQuotes = false;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch === '"') inQuotes = !inQuotes;
    if (!inQuotes && ch === "/" && raw[i + 1] === "/") {
      return raw.slice(0, i).replace(/\s+$/, "");
    }
  }
  return raw.replace(/\s+$/, "");
}

function unquote(value: string): string | null {
  const match = /^"([^"]*)"$/.exec(value.trim());
  return match ? match[1] : null;
}

function parseCall(text: string): { object: string; name: string; args: string[] } | null {
  const match = /^(kaylee|conductor|chair|piece)\.([a-z_][a-z0-9_]*)\((.*)\)$/.exec(text);
  if (!match) return null;
  const inside = match[3].trim();
  if (!inside) return { object: match[1], name: match[2], args: [] };
  const args: string[] = [];
  let current = "";
  let inQuotes = false;
  for (const ch of inside) {
    if (ch === '"') {
      inQuotes = !inQuotes;
      current += ch;
      continue;
    }
    if (ch === "," && !inQuotes) {
      args.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) args.push(current.trim());
  return { object: match[1], name: match[2], args };
}

function emptySection(name: string, startLine: number): KleSection {
  return {
    name,
    startLine,
    stopLine: null,
    instra: null,
    open: false,
    needsAuth: false,
    scope: null,
    method: null,
    fields: [],
    works: [],
  };
}

export function parseAndCheck(source: string): { issues: CheckIssue[]; script: KleScript | null } {
  const issues: CheckIssue[] = [];
  if (source.charCodeAt(0) === 0xfeff) {
    issues.push(issue(1, "the file starts with a byte-order mark. Remove it."));
  }

  const text = source.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = text.split("\n");
  const header: Record<string, string> = {};
  const headerLines: Record<string, number> = {};
  const sections: KleSection[] = [];
  let current: KleSection | null = null;
  let sawStart = false;
  let sawStop = false;
  let headerDone = false;
  let apiPrefix = "";

  const push = (line: number, message: string) => issues.push(issue(line, message));

  for (let i = 0; i < lines.length; i += 1) {
    const lineno = i + 1;
    const raw = lines[i];
    if (raw.includes("\t")) {
      push(lineno, "tabs are refused. Indent with four spaces.");
      continue;
    }
    if (raw.trim() === "") {
      if (raw.length > 0) {
        push(lineno, "this blank line has spaces or tabs on it. A blank line is completely empty: remove them.");
      }
      continue;
    }
    if (/^\s*\/\//.test(raw)) {
      const trimmed = raw.trim();
      if (trimmed.startsWith("///") || (trimmed.startsWith("//") && trimmed !== "//" && !trimmed.startsWith("// "))) {
        push(lineno, "write it as // note");
      }
      continue;
    }

    const code = stripComment(raw);
    if (!code) continue;

    if (!headerDone) {
      const headerMatch = /^([a-z][a-z0-9 ]*): (.+)$/.exec(code);
      if (headerMatch && HEADER_KEYS.includes(headerMatch[1] as (typeof HEADER_KEYS)[number])) {
        const key = headerMatch[1];
        const value = headerMatch[2];
        if (header[key]) {
          push(lineno, `${key}: is already set.`);
        }
        header[key] = value;
        headerLines[key] = lineno;
        continue;
      }
      if (headerMatch && headerMatch[1] === "api prefix") {
        const prefix = unquote(headerMatch[2]);
        if (prefix === null) {
          push(lineno, 'api prefix must be in quotes, like api prefix: "/api/v1".');
        } else {
          apiPrefix = prefix.replace(/\/$/, "");
        }
        continue;
      }
      if (headerMatch && headerMatch[1] === "title") {
        continue;
      }
      headerDone = true;
    }

    if (code === "kaylee.start") {
      if (sawStart) push(lineno, "kaylee.start is already open.");
      sawStart = true;
      continue;
    }
    if (code === "kaylee.stop") {
      if (current) push(lineno, `conductor.${current.name}(stop) is missing.`);
      sawStop = true;
      continue;
    }

    const call = parseCall(code.startsWith("    ") ? code.slice(4) : code);
    if (!call) {
      if (/^(mode|app|name|model|version)\s*:/.test(code) && !/^(mode|app|name|model|version): /.test(code)) {
        push(lineno, `write it as ${code.split(":")[0]}: ${code.split(":").slice(1).join(":").trim()}`);
      } else {
        push(lineno, `this line is not a Kaylee form the checker accepts: ${code}`);
      }
      continue;
    }

    if (call.object === "conductor" && (call.args[0] === "start" || call.args[0] === "stop")) {
      if (code.startsWith(" ")) {
        push(lineno, `conductor.${call.name}(${call.args[0]}) starts in the first column.`);
      }
      if (call.args[0] === "start") {
        if (current) push(lineno, `conductor.${current.name}(stop) is missing.`);
        current = emptySection(call.name, lineno);
        sections.push(current);
      } else if (!current || current.name !== call.name) {
        push(lineno, `conductor.${call.name}(stop) has no matching start.`);
      } else {
        current.stopLine = lineno;
        current = null;
      }
      continue;
    }

    if (call.object === "chair") {
      if (!code.startsWith("    ") || code.startsWith("     ")) {
        push(lineno, "a chair line goes exactly four spaces in.");
      }
      if (!current) {
        push(lineno, "a chair line belongs inside a conductor section.");
        continue;
      }
      applyChair(current, call, lineno, push);
      continue;
    }

    if (call.object === "piece") {
      push(lineno, "this studio checks one .kle file at a time. Paste a complete script, not a split piece.");
      continue;
    }

    push(lineno, `this line is not a Kaylee form the checker accepts: ${code}`);
  }

  for (const key of HEADER_KEYS) {
    if (!header[key]) {
      const messages: Record<string, string> = {
        mode: "Missing mode: start the file with mode: new or mode: update.",
        app: `Missing app: add app: and one of these types in quotes: ${APP_TYPES.join(", ")}.`,
        name: "Missing name: add name: and the project name in quotes.",
        model: "Missing model: add model: and the AI model in quotes.",
        version: "Missing version: add version: and the model version in quotes.",
      };
      push(0, messages[key]);
    }
  }

  if (header.mode && header.mode !== "new" && header.mode !== "update") {
    push(headerLines.mode ?? 0, "mode is new or update.");
  }

  const app = header.app ? unquote(header.app) : null;
  if (header.app && app === null) {
    push(headerLines.app ?? 0, 'app must be in quotes, like app: "api".');
  } else if (app && !APP_TYPES.includes(app)) {
    push(headerLines.app ?? 0, `Unknown app type '${app}'. Choose one of: ${APP_TYPES.join(", ")}.`);
  } else if (app && app !== "api") {
    push(headerLines.app ?? 0, BACKEND_ONLY);
  }

  const name = header.name ? unquote(header.name) : null;
  if (header.name && name === null) {
    push(headerLines.name ?? 0, 'name must be in quotes, like name: "shop".');
  } else if (name && (!NAME_RE.test(name) || name.length > 63)) {
    push(
      headerLines.name ?? 0,
      "name starts with a lowercase letter and uses only lowercase letters, digits and single hyphens.",
    );
  }

  const model = header.model ? unquote(header.model) : null;
  const version = header.version ? unquote(header.version) : null;
  if (header.model && model === null) push(headerLines.model ?? 0, 'model must be in quotes, like model: "claude".');
  if (header.version && version === null) {
    push(headerLines.version ?? 0, 'version must be in quotes, like version: "opus-4.5".');
  }
  if (model && version) {
    const allowed = MODEL_MAP[model];
    if (!allowed) {
      push(headerLines.model ?? 0, `Unknown model '${model}'. Choose one of: ${Object.keys(MODEL_MAP).join(", ")}.`);
    } else if (!allowed.includes(version)) {
      push(
        headerLines.version ?? 0,
        `Unknown version '${version}' for model '${model}'. Choose one of: ${allowed.join(", ")}.`,
      );
    }
  }

  if (!sawStart) push(0, "Missing kaylee.start: open the script with kaylee.start.");
  if (!sawStop) push(0, "Missing kaylee.stop: close the script with kaylee.stop.");
  if (current) push(current.startLine, `Missing conductor.${current.name}(stop).`);

  const auth = sections.find((section) => section.name === "auth") ?? null;
  const dataSections = sections.filter((section) => section.name !== "auth");

  if (dataSections.length === 0) {
    push(0, "Missing a data section: add conductor.<name>(start) with fields and routes.");
  }

  for (const section of sections) {
    if (!section.stopLine) push(section.startLine, `Missing conductor.${section.name}(stop).`);
    if (!section.instra) {
      push(section.startLine, `Missing chair.instra: conductor.${section.name} needs the stack, like chair.instra("python", "flask", "postgres").`);
    }
    if (section.name === "auth") {
      if (!section.open) push(section.startLine, "Missing chair.open(auth): signup and login stay reachable without a token.");
      if (!section.method) push(section.startLine, "Missing chair.method(basic).");
      if (!section.fields.some((field) => field.name === "email" && field.kind === "email")) {
        push(section.startLine, 'Missing chair.field("email", email).');
      }
      if (!section.fields.some((field) => field.name === "password" && field.kind === "text")) {
        push(section.startLine, 'Missing chair.field("password", text).');
      }
      if (!section.works.some((work) => work.name === "signup")) {
        push(section.startLine, 'Missing chair.auth("signup").');
      }
      const login = section.works.find((work) => work.name === "login");
      if (!login) {
        push(section.startLine, 'Missing chair.auth("login", token).');
      } else if (!login.words.includes("token") && !login.args.includes("token")) {
        push(login.lineno, 'login must return a token: chair.auth("login", token).');
      }
    } else {
      if (!section.open && !section.needsAuth) {
        push(section.startLine, `Missing access: add chair.needs(auth) or chair.open(${section.name}).`);
      }
      if (section.needsAuth && !section.scope) {
        push(section.startLine, "Missing chair.scope(own) or chair.scope(all).");
      }
      if (section.needsAuth && !auth) {
        push(section.startLine, "chair.needs(auth) needs a conductor.auth section.");
      }
      if (section.fields.length === 0) {
        push(section.startLine, `Missing fields: add chair.field(...) in conductor.${section.name}.`);
      }
      const routeWorks = section.works.filter((work) =>
        ["create", "list", "get", "edit", "patch", "delete"].includes(work.name),
      );
      if (routeWorks.length === 0) {
        push(section.startLine, `Missing routes: add chair.${section.name}("create") and chair.${section.name}("list").`);
      }
    }
  }

  const unique = dedupe(issues);
  if (unique.length > 0) return { issues: unique, script: null };

  const script: KleScript = {
    header: {
      mode: header.mode,
      app: app ?? "",
      name: name ?? "",
      model: model ?? "",
      version: version ?? "",
    },
    headerLines,
    apiPrefix,
    sections,
    auth,
    dataSections,
  };
  return { issues: [], script };
}

function applyChair(
  section: KleSection,
  call: { name: string; args: string[] },
  lineno: number,
  push: (line: number, message: string) => void,
) {
  if (call.name === "instra") {
    const parts = call.args.map((arg) => unquote(arg));
    if (parts.some((part) => part === null) || parts.length !== 3) {
      push(lineno, 'write it as chair.instra("python", "flask", "postgres")');
      return;
    }
    section.instra = parts as string[];
    return;
  }
  if (call.name === "open") {
    section.open = true;
    return;
  }
  if (call.name === "needs") {
    if (call.args[0] !== "auth") push(lineno, "write it as chair.needs(auth)");
    else section.needsAuth = true;
    return;
  }
  if (call.name === "scope") {
    if (call.args[0] !== "own" && call.args[0] !== "all") push(lineno, "write it as chair.scope(own) or chair.scope(all)");
    else section.scope = call.args[0];
    return;
  }
  if (call.name === "method") {
    if (call.args[0] !== "basic" && call.args[0] !== "oauth") push(lineno, "write it as chair.method(basic)");
    else section.method = call.args[0];
    return;
  }
  if (call.name === "field") {
    const fieldName = unquote(call.args[0] ?? "");
    const kind = call.args[1] as FieldKind;
    if (!fieldName || !FIELD_KINDS.has(kind)) {
      push(lineno, 'write it as chair.field("title", text)');
      return;
    }
    const field: KleField = {
      name: fieldName,
      kind,
      optional: call.args.includes("optional"),
      unique: call.args.includes("unique"),
      lineno,
    };
    section.fields.push(field);
    return;
  }

  const workName = unquote(call.args[0] ?? "") ?? call.args[0] ?? call.name;
  const work: KleWork = {
    name: workName,
    words: call.args.filter((arg) => !arg.startsWith('"')),
    args: call.args,
    lineno,
  };
  section.works.push(work);
}

function dedupe(issues: CheckIssue[]): CheckIssue[] {
  const seen = new Set<string>();
  const out: CheckIssue[] = [];
  for (const item of issues) {
    if (seen.has(item.message)) continue;
    seen.add(item.message);
    out.push(item);
  }
  return out;
}
