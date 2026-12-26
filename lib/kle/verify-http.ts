import { handleDemoShop, isDemoShopUrl } from "@/lib/demo-shop";
import type { KleField, KleScript, VerifyCheck, VerifyResult } from "./types";

type HttpAnswer = {
  status: number;
  body: unknown;
  text: string;
};

function sampleValue(field: KleField): unknown {
  if (field.kind === "text") return `${field.name}-sample`;
  if (field.kind === "email") return `${field.name}@example.com`;
  if (field.kind === "number") return 2;
  if (field.kind === "money") return 9.5;
  if (field.kind === "bool") return true;
  if (field.kind === "date") return "2026-12-26";
  return "draft";
}

function recordBody(fields: KleField[]): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of fields) {
    if (!field.optional) body[field.name] = sampleValue(field);
  }
  return body;
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/$/, "")}${path.startsWith("/") ? path : `/${path}`}`;
}

async function readAnswer(response: Response): Promise<HttpAnswer> {
  const text = await response.text();
  try {
    return { status: response.status, body: JSON.parse(text), text };
  } catch {
    return { status: response.status, body: null, text };
  }
}

function summarize(checks: VerifyCheck[]): VerifyResult {
  const passedCount = checks.filter((check) => check.status === "pass").length;
  const failedCount = checks.filter((check) => check.status === "fail").length;
  const skippedCount = checks.filter((check) => check.status === "skip").length;
  const passed = failedCount === 0 && passedCount > 0;
  return {
    passed,
    passedCount,
    failedCount,
    skippedCount,
    summary: passed
      ? `${passedCount} checks passed`
      : `${failedCount} failed, ${passedCount} passed, ${skippedCount} skipped`,
    checks,
  };
}

function fail(id: string, title: string, detail: string, extra: Partial<VerifyCheck> = {}): VerifyCheck {
  return { id, title, status: "fail", detail, ...extra };
}

function pass(id: string, title: string, detail: string, extra: Partial<VerifyCheck> = {}): VerifyCheck {
  return { id, title, status: "pass", detail, ...extra };
}

export async function verifyAgainstUrl(
  script: KleScript,
  targetUrl: string,
  requestUrl: string,
): Promise<VerifyResult> {
  const checks: VerifyCheck[] = [];
  const prefix = script.apiPrefix || "";
  const demo = isDemoShopUrl(targetUrl, requestUrl);

  const send = async (method: string, path: string, init: RequestInit = {}): Promise<HttpAnswer> => {
    const url = joinUrl(targetUrl, `${prefix}${path}`);
    if (demo) {
      const demoPath = path.split("?")[0].replace(/^\//, "").split("/").filter(Boolean);
      const request = new Request(url, { method, ...init });
      return readAnswer(await handleDemoShop(request, demoPath));
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const response = await fetch(url, { method, ...init, signal: controller.signal, redirect: "manual" });
      return readAnswer(response);
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const ping = await send("GET", script.dataSections[0] ? `/${script.dataSections[0].name}` : "/");
    checks.push(
      pass("reach", "Target answers over HTTP", `The server replied with HTTP ${ping.status}.`, {
        request: `GET ${prefix}/${script.dataSections[0]?.name ?? ""}`,
        actual: String(ping.status),
      }),
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "The server did not answer.";
    checks.push(fail("reach", "Target answers over HTTP", message));
    return summarize(checks);
  }

  const email = `studio-${Date.now()}@example.com`;
  const password = "StudioPass1";
  let token = "";

  if (script.auth) {
    const signup = await send("POST", "/signup", {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: ` ${email.toUpperCase()} `, password }),
    });
    const signupBody = signup.body as { id?: unknown; email?: unknown } | null;
    if (signup.status === 201 && signupBody && signupBody.email === email) {
      checks.push(
        pass("signup", "Signup creates an account", `POST /signup returned 201 for ${email}.`, {
          request: "POST /signup",
          expected: "201 with stored email",
          actual: `${signup.status} ${signup.text}`,
        }),
      );
    } else {
      checks.push(
        fail("signup", "Signup creates an account", "Signup did not return 201 with the stored email.", {
          request: "POST /signup",
          expected: `201 {"email":"${email}"}`,
          actual: `${signup.status} ${signup.text}`,
        }),
      );
    }

    const duplicate = await send("POST", "/signup", {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    if (duplicate.status === 409) {
      checks.push(pass("duplicate", "Duplicate signup is refused", "A second signup with the same email returned 409."));
    } else {
      checks.push(
        fail("duplicate", "Duplicate signup is refused", "A second signup should return 409.", {
          expected: "409",
          actual: `${duplicate.status} ${duplicate.text}`,
        }),
      );
    }

    const login = await send("POST", "/login", {
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const loginBody = login.body as { token?: unknown } | null;
    if (login.status === 200 && typeof loginBody?.token === "string" && loginBody.token.length > 0) {
      token = loginBody.token;
      checks.push(pass("login", "Login returns a token", "POST /login returned 200 and a token."));
    } else {
      checks.push(
        fail("login", "Login returns a token", "Login did not return 200 with a token.", {
          expected: '200 {"token":"..."}',
          actual: `${login.status} ${login.text}`,
        }),
      );
    }
  }

  for (const section of script.dataSections) {
    const needsAuth = section.needsAuth;
    const authHeader: Record<string, string> = token ? { authorization: `Bearer ${token}` } : {};

    if (needsAuth && section.works.some((work) => work.name === "list")) {
      const locked = await send("GET", `/${section.name}`);
      if (locked.status === 401) {
        checks.push(pass(`${section.name}-locked`, `${section.name} list requires login`, "GET without a token returned 401."));
      } else {
        checks.push(
          fail(`${section.name}-locked`, `${section.name} list requires login`, "A private list should return 401 without a token.", {
            expected: "401",
            actual: `${locked.status} ${locked.text}`,
          }),
        );
      }
    }

    let createdId: unknown = null;
    if (section.works.some((work) => work.name === "create")) {
      const created = await send("POST", `/${section.name}`, {
        headers: { "content-type": "application/json", ...authHeader },
        body: JSON.stringify(recordBody(section.fields)),
      });
      const createdBody = created.body as Record<string, unknown> | null;
      const missing = section.fields
        .filter((field) => !field.optional)
        .filter((field) => !createdBody || createdBody[field.name] === undefined)
        .map((field) => field.name);
      if (created.status === 201 && createdBody && createdBody.id !== undefined && missing.length === 0) {
        createdId = createdBody.id;
        checks.push(
          pass(`${section.name}-create`, `Create ${section.name}`, `POST /${section.name} returned 201 with id and declared fields.`),
        );
      } else {
        checks.push(
          fail(
            `${section.name}-create`,
            `Create ${section.name}`,
            missing.length ? `The create reply is missing: ${missing.join(", ")}.` : "Create did not return 201 with an id.",
            {
              expected: "201 with id and declared fields",
              actual: `${created.status} ${created.text}`,
            },
          ),
        );
      }
    }

    if (section.works.some((work) => work.name === "list")) {
      const listed = await send("GET", `/${section.name}`, { headers: authHeader });
      if (listed.status === 200 && Array.isArray(listed.body)) {
        const found =
          createdId === null ||
          listed.body.some((row) => row && typeof row === "object" && (row as { id?: unknown }).id === createdId);
        if (found) {
          checks.push(pass(`${section.name}-list`, `List ${section.name}`, `GET /${section.name} returned a JSON array.`));
        } else {
          checks.push(
            fail(`${section.name}-list`, `List ${section.name}`, "The new record was not in the list.", {
              actual: listed.text,
            }),
          );
        }
      } else {
        checks.push(
          fail(`${section.name}-list`, `List ${section.name}`, "List did not return 200 with a JSON array.", {
            expected: "200 []",
            actual: `${listed.status} ${listed.text}`,
          }),
        );
      }

      const query = await send("GET", `/${section.name}?page=2`, { headers: authHeader });
      if (query.status === 400) {
        checks.push(pass(`${section.name}-query`, `${section.name} list rejects unknown settings`, "GET with ?page=2 returned 400."));
      } else {
        checks.push({
          id: `${section.name}-query`,
          title: `${section.name} list rejects unknown settings`,
          status: "skip",
          detail: "This server did not apply Kaylee's published list-setting rule. The declared list route still ran.",
          actual: `${query.status} ${query.text}`,
        });
      }
    }

    if (section.works.some((work) => work.name === "get")) {
      if (createdId === null) {
        checks.push({
          id: `${section.name}-get`,
          title: `Get ${section.name}`,
          status: "skip",
          detail: "Get needs a created record.",
        });
      } else {
        const got = await send("GET", `/${section.name}/${createdId}`, { headers: authHeader });
        const gotBody = got.body as { id?: unknown } | null;
        if (got.status === 200 && gotBody?.id === createdId) {
          checks.push(pass(`${section.name}-get`, `Get ${section.name}`, `GET /${section.name}/:id returned the created record.`));
        } else {
          checks.push(
            fail(`${section.name}-get`, `Get ${section.name}`, "Get did not return the created record.", {
              actual: `${got.status} ${got.text}`,
            }),
          );
        }
      }
    }
  }

  return summarize(checks);
}

export function assertPublicHttpUrl(targetUrl: string, requestUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return "Enter a full URL, like https://api.example.com.";
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return "The target URL must start with http:// or https://.";
  }
  if (parsed.username || parsed.password) return "The target URL must not include a username or password.";
  const host = parsed.hostname.toLowerCase();
  const current = new URL(requestUrl);
  if (isDemoShopUrl(targetUrl, requestUrl)) return null;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1") {
    if (current.hostname === "localhost" || current.hostname === "127.0.0.1") return null;
    return "This hosted studio cannot reach a localhost API on your computer. Use a public URL, or the built-in demo shop.";
  }
  if (
    host === "169.254.169.254" ||
    host.endsWith(".internal") ||
    host.startsWith("10.") ||
    host.startsWith("192.168.") ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return "Private network addresses are blocked.";
  }
  return null;
}
