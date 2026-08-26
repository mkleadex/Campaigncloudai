# Boldd payment verification notes

CampaignCloud AI uses Boldd's documented server-side flow. Boldd's authentication guide states that requests use a backend-only Bearer secret key and names `https://api.oneappgo.com/v1` as the API base URL. Source: <https://docs.1app.online/getting-started/authentication.md>.

For checkout creation, `POST /business/initiatetrans` accepts a merchant-created unique reference and returns a hosted `authorization_url`; the payment result must not be trusted from the browser redirect alone. Source: <https://docs.1app.online/api-reference/payments-collections/initialize-payment.md>.

For confirmations, CampaignCloud sends the received reference to `POST /business/verifytrans` with its server-only key. A payment is applied only when the provider reports `status: true`, response code `01`, the expected reference, NGN currency, and the exact expected amount. Source: <https://docs.1app.online/api-reference/payments-collections/verify-payment.md>.

Boldd publishes `transactions` webhook events for payment-link collections. Webhook callbacks are recorded as audit events, but always verified server-side before they credit a wallet or mark a campaign paid. Source: <https://docs.1app.online/getting-started/webhooks-and-notifications/webhook-notifications.md>.
