import { checkKle, readSpecCard } from "../lib/kle/check";
import { STARTERS } from "../lib/kle/starters";

const shop = STARTERS.find((item) => item.id === "shop");
if (!shop) throw new Error("shop starter missing");

const shopCheck = checkKle(shop.source);
if (!shopCheck.ok) {
  console.error(shopCheck.report);
  process.exit(1);
}

const card = readSpecCard(shop.source);
const expected = `App: shop (python, flask, postgres) api
Auth: Bearer token (email/password signup + login; scope: own)
Routes: POST /signup, POST /login; POST, GET on /orders
Fields: orders: item (text), quantity (number), price (money)`;

if (card.card?.text !== expected) {
  console.error("Spec Card mismatch");
  console.error(card.card?.text);
  process.exit(1);
}

const incomplete = STARTERS.find((item) => item.id === "incomplete-shop");
if (!incomplete) throw new Error("incomplete starter missing");
const incompleteCheck = checkKle(incomplete.source);
if (incompleteCheck.ok) {
  console.error("incomplete starter should fail");
  process.exit(1);
}

console.log("complete");
console.log(card.card.text);
console.log("---");
console.log(incompleteCheck.report);
