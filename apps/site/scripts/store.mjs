/**
 * A made-up shop behind the two endpoints of docs/store-connection.md, so a
 * screenshot can show orders beside a chat:
 *
 *   node apps/site/scripts/store.mjs        listens on 127.0.0.1:58020
 *
 * Start the API with STORE_API_URL=http://127.0.0.1:58020 and
 * STORE_API_KEY=sample-store.
 */
import { createServer } from "node:http";

const PORT = Number(process.env.PORT ?? 58020);
const KEY = process.env.STORE_API_KEY ?? "sample-store";
const day = 24 * 60 * 60_000;
const ago = (days) => new Date(Date.now() - days * day).toISOString();

const products = [
  {
    name: "Linen shirt",
    category: "Shirts",
    price: 289000,
    currency: "IDR",
    inStock: true,
    options: ["Olive / M", "Olive / L", "Navy / M"],
  },
];
const orders = [
  {
    id: "9002",
    orderNumber: "INV-2412",
    status: "Delivered",
    total: 289000,
    currency: "IDR",
    items: ["1× Linen shirt (Navy / M)"],
    placedAt: ago(3),
    trackingNumber: "JP1234567890",
    details: { Courier: "J&T Express" },
  },
  {
    id: "8713",
    orderNumber: "INV-2288",
    status: "Completed",
    total: 453000,
    currency: "IDR",
    items: ["1× Linen dress (Sand / S)", "1× Tote bag"],
    placedAt: ago(34),
  },
];

createServer((request, response) => {
  const send = (status, body) =>
    response
      .writeHead(status, { "content-type": "application/json" })
      .end(JSON.stringify(body));
  if (request.headers.authorization !== `Bearer ${KEY}`) return send(401, {});
  const { pathname, searchParams } = new URL(request.url, "http://localhost");
  if (pathname === "/products") return send(200, { products });
  if (pathname !== "/customer") return send(404, {});
  // Sari, of the sample shop.
  if (searchParams.get("phone") !== "12025550101")
    return send(200, {
      matchedBy: [],
      customer: null,
      orderCount: 0,
      orders: [],
    });
  send(200, {
    matchedBy: ["phone"],
    customer: { id: "42", name: "Sari Wulandari", email: null },
    orderCount: orders.length,
    paidTotal: { amount: 742000, currency: "IDR" },
    orders,
  });
}).listen(PORT, "127.0.0.1", () =>
  console.log(`Sample store on http://127.0.0.1:${PORT}`),
);
