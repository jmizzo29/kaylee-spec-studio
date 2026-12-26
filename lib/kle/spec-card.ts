import type { KleScript, KleSection, SpecCard } from "./types";

const CARD_ROUTES: Array<[string, string, string]> = [
  ["create", "POST", ""],
  ["list", "GET", ""],
  ["get", "GET", "/:id"],
  ["edit", "PUT", "/:id"],
  ["patch", "PATCH", "/:id"],
  ["delete", "DELETE", "/:id"],
];

function cardStack(script: KleScript): string {
  for (const section of script.sections) {
    if (section.instra) return section.instra.join(", ");
  }
  return "";
}

function cardAuth(script: KleScript): string {
  const auth = script.auth;
  if (!auth) {
    return script.dataSections.every((section) => section.open) || script.dataSections.length === 0
      ? "PUBLIC (no login)"
      : "no auth section";
  }
  const ways: string[] = [];
  if (auth.works.some((work) => work.name === "signup")) ways.push("signup");
  if (auth.works.some((work) => work.name === "login")) ways.push("login");
  let how = ways.length ? `email/password ${ways.join(" + ")}` : "email/password";
  if (auth.works.some((work) => work.name === "logout")) how += " + logout";
  const parts = [how];
  const scopes = [...new Set(script.dataSections.filter((section) => section.needsAuth && section.scope).map((section) => section.scope as string))];
  if (scopes.length === 1) parts.push(`scope: ${scopes[0]}`);
  if (scopes.length > 1) parts.push(`scope: ${scopes.sort().join("/")}`);
  const open = script.dataSections.filter((section) => section.open).map((section) => section.name);
  if (open.length) parts.push(`open sections: ${open.join(", ")}`);
  return `Bearer token (${parts.join("; ")})`;
}

function cardSectionRoutes(section: KleSection, prefix: string): string | null {
  const base = `${prefix}/${section.name}`;
  const items: string[] = [];
  for (const [name, method, tail] of CARD_ROUTES) {
    if (!section.works.some((work) => work.name === name)) continue;
    items.push(method + (tail ? ` ${tail}` : ""));
  }
  if (!items.length) return null;
  return `${items.join(", ")} on ${base}`;
}

function cardRoutes(script: KleScript): string {
  const prefix = script.apiPrefix || "";
  const groups: string[] = [];
  if (script.auth) {
    const authRoutes: string[] = [];
    for (const name of ["signup", "login", "logout"]) {
      if (script.auth.works.some((work) => work.name === name)) {
        authRoutes.push(`POST ${prefix}/${name}`);
      }
    }
    if (authRoutes.length) groups.push(authRoutes.join(", "));
  }
  for (const section of script.dataSections) {
    const group = cardSectionRoutes(section, prefix);
    if (group) groups.push(group);
  }
  return groups.length ? groups.join("; ") : "none";
}

function cardFields(script: KleScript): string {
  const out: string[] = [];
  for (const section of script.dataSections) {
    const bits = section.fields.map((field) => {
      const marks: string[] = [field.kind];
      if (field.optional) marks.push("optional");
      if (field.unique) marks.push("unique");
      return `${field.name} (${marks.join(", ")})`;
    });
    if (bits.length) out.push(`${section.name}: ${bits.join(", ")}`);
  }
  return out.length ? out.join("; ") : "none";
}

export function specCardFromScript(script: KleScript): SpecCard {
  const stack = cardStack(script);
  const app = `App: ${script.header.name}${stack ? ` (${stack})` : ""} ${script.header.app || "api"}`;
  const auth = `Auth: ${cardAuth(script)}`;
  const routes = `Routes: ${cardRoutes(script)}`;
  const fields = `Fields: ${cardFields(script)}`;
  return {
    app,
    auth,
    routes,
    fields,
    text: [app, auth, routes, fields].join("\n"),
  };
}

export function specCardLines(card: SpecCard): string[] {
  return [card.app, card.auth, card.routes, card.fields];
}
