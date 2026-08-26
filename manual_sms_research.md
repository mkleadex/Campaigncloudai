# HollaTags Manual SMS Integration Notes

## Sources reviewed

- https://docs.hollatags.com/
- https://docs.hollatags.com/sms/send

## Confirmed HTTP send contract

HollaTags documents a form-encoded `POST` request to `https://sms.hollatags.com/api/send`. Required parameters are `user`, `pass`, `from`, `to`, and `msg`. The recipient list uses comma-separated international-format telephone numbers without a leading plus sign, with a documented maximum of 500 destinations per API call. Alphanumeric sender IDs are limited to 11 characters; numeric sender IDs are limited to 16 characters. Message content is limited to 905 characters.

The provider supports a `callback_url` for delivery notifications, `enable_msg_id` for per-destination provider message identifiers, and `message_uuid` as an idempotency reference that expires after 30 days. The Manual SMS service should generate a unique message UUID for each provider batch, retain message identifiers and provider response text in a server-side audit trail, and never expose the provider username or password to the browser.

## Remaining documentation review

## Delivery, credit, and response handling

HollaTags documents a form-encoded `POST` request to `https://sms.hollatags.com/api/report/` for message-status lookup, using `user`, `pass`, and a provider `msgid`. Its `POST https://sms.hollatags.com/api/credit/` endpoint returns available provider credit using the same account credentials.

For asynchronous delivery reports, HollaTags can call the configured `callback_url` with `message_id`, final `status`, `status_code`, `done_date`, `operator`, message `length`, `page`, and provider-reported `cost`. The callback URL may contain an internal campaign reference in its path; query-string parameters are ignored. The documentation shows no callback authentication mechanism, so the CampaignCloud endpoint must use an unguessable per-campaign callback token and validate the message identifier before accepting a status update.

The HTTP API returns plain-text bodies with HTTP 200 even for failures. The integration must parse `sent`, `error_param`, `error_credit`, `error_billing`, `error_gw`, `error_user`, and `error_limit` explicitly rather than relying on HTTP status. Provider message IDs are returned per recipient when `enable_msg_id` is enabled, and should be stored for delivery reporting. HollaTags documents API-side batches of no more than 500 recipients, so the server must split a campaign into idempotent 500-recipient provider batches.

## Integration decision

The server will use the HollaTags HTTP API rather than SMPP. Required server-only credentials are the HollaTags account `user` and `pass`. The customer experience must make recipients explicitly user-supplied, show consent guidance, normalize Nigerian/international numbers, avoid showing recipient lists to administrators by default, and never send a batch before customer confirmation and wallet-funding checks are complete.
