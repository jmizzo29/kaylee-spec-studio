export type Starter = {
  id: string;
  title: string;
  blurb: string;
  source: string;
};

export const STARTERS: Starter[] = [
  {
    id: "shop",
    title: "Shop orders",
    blurb: "Email login and a private orders list. The canonical Kaylee starter.",
    source: `mode: new
app: "api"
name: "shop"
model: "claude"
version: "opus-4.5"

kaylee.start
conductor.auth(start)
    chair.instra("python", "flask", "postgres")
    chair.open(auth)
    chair.method(basic)
    chair.field("email", email)
    chair.field("password", text)
    chair.auth("signup")
    chair.auth("login", token)
conductor.auth(stop)

conductor.orders(start)
    chair.instra("python", "flask", "postgres")
    chair.needs(auth)
    chair.scope(own)
    chair.field("item", text)
    chair.field("quantity", number)
    chair.field("price", money)
    chair.orders("create")
    chair.orders("list")
conductor.orders(stop)
kaylee.stop
`,
  },
  {
    id: "orders-api",
    title: "Orders API",
    blurb: "Customers place orders with quantity, amount, and a contact email.",
    source: `mode: new
app: "api"
name: "orders-api"
model: "claude"
version: "haiku-5.5"

kaylee.start
conductor.auth(start)
    chair.instra("python", "flask", "postgres")
    chair.open(auth)
    chair.method(basic)
    chair.field("email", email)
    chair.field("password", text)
    chair.auth("signup")
    chair.auth("login", token)
conductor.auth(stop)

conductor.orders(start)
    chair.instra("python", "flask", "postgres")
    chair.needs(auth)
    chair.scope(own)
    chair.field("customer", text)
    chair.field("amount", money)
    chair.field("quantity", number)
    chair.field("contact_email", email)
    chair.orders("create")
    chair.orders("list")
conductor.orders(stop)
kaylee.stop
`,
  },
  {
    id: "contacts",
    title: "Contacts book",
    blurb: "A signed-in contacts list with name, phone, age, and balance.",
    source: `mode: new
app: "api"
name: "contacts"
model: "claude"
version: "opus-4.5"

kaylee.start
conductor.auth(start)
    chair.instra("python", "flask", "postgres")
    chair.open(auth)
    chair.method(basic)
    chair.field("email", email)
    chair.field("password", text)
    chair.auth("signup")
    chair.auth("login", token)
conductor.auth(stop)

conductor.contacts(start)
    chair.instra("node", "express", "postgres")
    chair.needs(auth)
    chair.scope(own)
    chair.field("name", text)
    chair.field("phone", text)
    chair.field("age", number)
    chair.field("balance", money)
    chair.contacts("create")
    chair.contacts("list")
    chair.contacts("get")
conductor.contacts(stop)
kaylee.stop
`,
  },
  {
    id: "incomplete-shop",
    title: "Incomplete shop",
    blurb: "A draft with missing pieces, so the checker can name what is still open.",
    source: `mode: new
app: "api"
name: "shop"
model: "claude"
version: "opus-4.5"

kaylee.start
conductor.auth(start)
    chair.instra("python", "flask", "postgres")
    chair.open(auth)
    chair.method(basic)
    chair.field("email", email)
    chair.auth("signup")
conductor.auth(stop)

conductor.orders(start)
    chair.needs(auth)
    chair.field("item", text)
    chair.orders("create")
conductor.orders(stop)
kaylee.stop
`,
  },
];

export function starterById(id: string): Starter | undefined {
  return STARTERS.find((starter) => starter.id === id);
}
