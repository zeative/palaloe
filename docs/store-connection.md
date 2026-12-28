# Connecting your store

Palaloe keeps no catalogue and no orders. If your shop's own system serves two
read-only endpoints, then:

- the AI looks up products and stock before it names a price;
- the AI tells a customer on WhatsApp where their order is;
- the inbox shows a customer's orders beside the chat.

Then the owner opens Settings, Connections, "Your store", and pastes:

- **Address:** where the two endpoints are, such as
  `https://shop.example.com/api/palaloe`. Below, that is `{address}`.
- **Key:** a long random value you make up.

Palaloe asks for one product to see that it works.

Every request carries `Authorization: Bearer <key>`: refuse it without. Answer within 8 seconds, as JSON, without redirects. An answer that
does not fit the shapes below is treated as no answer, and the API's log names
the field.

## `GET {address}/products?query=linen%20shirt&limit=5`

The best matches for what a customer is looking for.

```json
{
  "products": [
    {
      "name": "Linen shirt",
      "description": "Relaxed fit, 100% linen",
      "category": "Shirts",
      "price": 289000,
      "currency": "IDR",
      "inStock": true,
      "options": ["Olive / M", "Olive / L", "Navy / M"],
      "url": "https://shop.example.com/p/linen-shirt"
    }
  ]
}
```

- `name`, `price`, `currency` and `inStock` are required.
- `price` is in whole units: `289000` is Rp289,000 and `12.5` is $12.50.
- `options` are what can be bought now, not everything that exists.

## `GET {address}/customer?phone=6281234567890&email=sari@example.com`

One customer and their orders. Either parameter may be missing; `phone` is in
international digits.

```json
{
  "matchedBy": ["phone"],
  "customer": { "id": "42", "name": "Sari", "email": "sari@example.com" },
  "orderCount": 3,
  "paidTotal": { "amount": 742000, "currency": "IDR" },
  "orders": [
    {
      "id": "9001",
      "orderNumber": "INV-2041",
      "status": "Shipped",
      "total": 289000,
      "currency": "IDR",
      "items": ["1× Linen shirt (Olive / M)"],
      "placedAt": "2026-12-20T10:00:00+07:00",
      "trackingNumber": "JP1234567890",
      "details": { "Courier": "J&T Express", "Arrives": "23 December" }
    }
  ]
}
```

- `orderCount` and `orders` are required. For someone you do not know, answer
  `{ "matchedBy": [], "customer": null, "orderCount": 0, "orders": [] }`.
- `orders`: newest first, at most 50.
- `status` and `details` are shown and told to the customer as you write them.
- `matchedBy` says what you found them by. The inbox shows it when `customer.name` is
  not the contact's, because anyone can type any number at checkout.

**Orders go to whoever writes from the number.** The AI only looks orders up on
WhatsApp, by the number WhatsApp itself reports, and never by an order number
alone. Return only what that person may know: no payment details, no other
people's data.

More than products and orders, such as a membership or a booking, is a
[tool of your own](custom-logic.md#tools-for-the-ai).
