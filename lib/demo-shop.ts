type User = { id: number; email: string; password: string };
type Token = { token: string; userId: number };
type Order = { id: number; userId: number; item: string; quantity: number; price: number };

type Store = {
  users: User[];
  tokens: Token[];
  orders: Order[];
  nextUserId: number;
  nextOrderId: number;
};

const globalStore = globalThis as typeof globalThis & { __kayleeDemoShop?: Store };

function store(): Store {
  if (!globalStore.__kayleeDemoShop) {
    globalStore.__kayleeDemoShop = {
      users: [],
      tokens: [],
      orders: [],
      nextUserId: 1,
      nextOrderId: 1,
    };
  }
  return globalStore.__kayleeDemoShop;
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function error(status: number, message: string): Response {
  return json(status, { error: message });
}

function readToken(header: string | null): Token | null {
  if (!header) return null;
  const match = /^Bearer ([0-9a-f]{64})$/i.exec(header);
  if (!match) return null;
  return store().tokens.find((item) => item.token === match[1].toLowerCase()) ?? null;
}

async function readBody(request: Request): Promise<Record<string, unknown> | null> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("application/json")) return null;
  try {
    const value = await request.json();
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    return value as Record<string, unknown>;
  } catch {
    return null;
  }
}

function hexToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function handleDemoShop(request: Request, pathParts: string[]): Promise<Response> {
  const path = `/${pathParts.map((part) => part.split("?")[0]).join("/")}`.replace(/\/$/, "") || "/";
  const method = request.method.toUpperCase();
  const db = store();

  if (path === "/signup") {
    if (method !== "POST") return error(404, "not found");
    const body = await readBody(request);
    if (!body) return error(400, "request must be JSON");
    if (typeof body.email !== "string" || !body.email.trim()) return error(400, "email is required");
    if (typeof body.password !== "string" || !body.password) return error(400, "password is required");
    if (body.password.length < 8) return error(400, "password must be at least 8 characters");
    const email = body.email.trim().toLowerCase();
    if (!email.includes("@")) return error(400, "email must be a valid email");
    if (db.users.some((user) => user.email === email)) return error(409, "email already taken");
    const user = { id: db.nextUserId, email, password: body.password };
    db.nextUserId += 1;
    db.users.push(user);
    return json(201, { id: user.id, email: user.email });
  }

  if (path === "/login") {
    if (method !== "POST") return error(404, "not found");
    const body = await readBody(request);
    if (!body) return error(400, "request must be JSON");
    if (typeof body.email !== "string" || !body.email.trim()) return error(400, "email is required");
    if (typeof body.password !== "string" || !body.password.trim()) return error(400, "password is required");
    const email = body.email.trim().toLowerCase();
    const user = db.users.find((item) => item.email === email && item.password === body.password);
    if (!user) return error(401, "invalid email or password");
    const token = hexToken();
    db.tokens.push({ token, userId: user.id });
    return json(200, { token });
  }

  if (path === "/orders" || path.startsWith("/orders/")) {
    const session = readToken(request.headers.get("authorization"));
    if (!session) return error(401, "login required");

    if (path === "/orders" && method === "GET") {
      const url = new URL(request.url);
      const first = [...url.searchParams.keys()][0];
      if (first) return error(400, `${first} is not a setting this list takes`);
      const rows = db.orders
        .filter((order) => order.userId === session.userId)
        .sort((a, b) => a.id - b.id)
        .map(({ id, item, quantity, price }) => ({ id, item, quantity, price }));
      return json(200, rows);
    }

    if (path === "/orders" && method === "POST") {
      const body = await readBody(request);
      if (!body) return error(400, "request must be JSON");
      if (body.item === undefined || body.item === null) return error(400, "item is required");
      if (typeof body.item !== "string") return error(400, "item must be text");
      if (body.quantity === undefined || body.quantity === null) return error(400, "quantity is required");
      if (typeof body.quantity !== "number") return error(400, "quantity must be a number");
      if (!Number.isInteger(body.quantity) || body.quantity <= 0) {
        return error(400, "quantity must be a whole number greater than 0");
      }
      if (body.price === undefined || body.price === null) return error(400, "price is required");
      if (typeof body.price !== "number") return error(400, "price must be a number");
      if (body.price < 0) return error(400, "price must be 0 or more");
      const order = {
        id: db.nextOrderId,
        userId: session.userId,
        item: body.item,
        quantity: body.quantity,
        price: body.price,
      };
      db.nextOrderId += 1;
      db.orders.push(order);
      return json(201, { id: order.id, item: order.item, quantity: order.quantity, price: order.price });
    }

    const idMatch = /^\/orders\/(\d+)$/.exec(path);
    if (idMatch && method === "GET") {
      const order = db.orders.find((item) => item.id === Number(idMatch[1]) && item.userId === session.userId);
      if (!order) return error(404, "not found");
      return json(200, { id: order.id, item: order.item, quantity: order.quantity, price: order.price });
    }
  }

  return error(404, "not found");
}

export function isDemoShopUrl(targetUrl: string, requestUrl: string): boolean {
  try {
    const target = new URL(targetUrl);
    const current = new URL(requestUrl);
    const path = target.pathname.replace(/\/$/, "");
    return target.origin === current.origin && path.endsWith("/api/demo/shop");
  } catch {
    return false;
  }
}
