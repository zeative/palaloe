# Connecting channels

Every channel sends its messages to the API, so it needs a public HTTPS address
first (`API_PUBLIC_URL`, see [Self-hosting](self-hosting.md)). Below,
`https://api.example.com` stands for it.

Put the variables in `.env` (or `apps/api/.env`) and restart the API. Settings,
Accounts then shows what is connected.

## WhatsApp

Through Meta's WhatsApp Cloud API, with a number that is not in use on the
WhatsApp app.

1. In the [Meta App Dashboard](https://developers.facebook.com/apps), create an
   app with the WhatsApp product and add your number.
2. Create a system user with a permanent token that has
   `whatsapp_business_messaging` and, to submit templates,
   `whatsapp_business_management`.
3. Set:

   ```sh
   WHATSAPP_PHONE_NUMBER_ID=       # WhatsApp > API setup
   WHATSAPP_ACCESS_TOKEN=          # the system user's token
   WHATSAPP_DISPLAY_PHONE=6281234567890
   WHATSAPP_BUSINESS_ACCOUNT_ID=   # for message templates
   META_APP_ID=                    # for templates with an image, video or file
   META_APP_SECRET=                # App settings > Basic
   META_WEBHOOK_VERIFY_TOKEN=      # any text you make up
   ```

4. Restart the API, then in the dashboard set the webhook's callback URL to
   `https://api.example.com/crm/webhooks/meta` with the same verify token, and
   subscribe to the `messages` field.

Send the number a message from your own phone: it shows up in the inbox within
a second or two.

WhatsApp lets you reply freely for 24 hours after the customer's last message.
After that, only approved templates get through, so Palaloe closes the reply box
and points to campaigns.

## Instagram

Through the Instagram API with Instagram Login, for a professional account.

1. In the same or another Meta app, add Instagram and connect the account.
2. Generate a token with `instagram_business_basic` and
   `instagram_business_manage_messages`.
3. Set:

   ```sh
   INSTAGRAM_ACCOUNT_ID=           # the professional account's ID
   INSTAGRAM_ACCESS_TOKEN=
   INSTAGRAM_USERNAME=yourshop
   META_WEBHOOK_VERIFY_TOKEN=
   META_APP_SECRET=                # or INSTAGRAM_APP_SECRET, if webhooks are
                                   # signed by the Instagram app's own secret
   ```

4. Restart, and set the same callback URL and verify token for Instagram's
   webhooks, subscribed to `messages` and
   `message_reactions`.

Instagram tokens last 60 days and Palaloe does not renew them: replace the token
before it runs out. The 24-hour rule applies here too, without templates.

## Shopee and TikTok Shop

Shops are connected from Settings, Accounts, by signing in as the seller. That
needs an app of your own on each platform first. For both, set:

```sh
SECRETS_KEY=                      # openssl rand -base64 32
WEB_URL=https://inbox.example.com
API_PUBLIC_URL=https://api.example.com
```

Shop access is stored encrypted with `SECRETS_KEY`. Keep it: with another key,
every shop has to be connected again.

| | Shopee | TikTok Shop |
|---|---|---|
| Where | [open.shopee.com](https://open.shopee.com), a "Seller In House System" app with the Chat API approved | [partner.tiktokshop.com](https://partner.tiktokshop.com), an app with the customer service scope |
| Set | `SHOPEE_PARTNER_ID`, `SHOPEE_PARTNER_KEY` | `TIKTOK_SHOP_APP_KEY`, `TIKTOK_SHOP_APP_SECRET`, `TIKTOK_SHOP_SERVICE_ID` |
| Redirect URL | `https://inbox.example.com/accounts/connect/shopee` | `https://inbox.example.com/accounts/connect/tiktok-shop` |
| Webhook | `https://api.example.com/crm/webhooks/shopee` | `https://api.example.com/crm/webhooks/tiktok-shop` |
| Replies from Palaloe | not yet | yes |
| Answers by the AI | never: Shopee's terms forbid it | yes, labelled as automatic |

The Accounts page shows both URLs, ready to copy, and names any variable that is
still missing.
