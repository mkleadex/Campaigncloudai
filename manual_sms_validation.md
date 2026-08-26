# Manual SMS Validation Notes

## 26 August 2026

The Manual SMS Campaign page was rendered in a controlled standard-user workspace. It exposes a separate direct-recipient workflow, user-entered sender ID, international-number guidance, consent attestation, wallet estimate, provider-delivery caveat, and an empty history state. With no administrator price active, the page correctly showed **Awaiting administrator pricing** and disabled sending.

The dedicated administrator Manual SMS Controls page was rendered in a short-lived administrator test workspace. Saving a temporary **₦4** per-recipient rate with status **inactive** succeeded and displayed the pause confirmation. The setting was then removed, so Manual SMS remains inactive until the designated production administrator sets the business price and activates the service.

No SMS was submitted, no raw recipient list was retained, and no provider send request was made. The controlled workspace and its records were removed. A separate leftover temporary operations administrator was also removed; only the designated production administrator remains.

The Manual SMS regression suite additionally validates provider response parsing, provider business-error handling, raw-number redaction from retained provider responses, and the condition that marks a fully submitted campaign as completed only after every accepted message reports `DELIVRD`.

## Approved live provider acceptance — 26 August 2026

The user authorised one immediate, one-recipient HollaTags submission. A controlled workspace was funded with **₦20**, the administrator control was set to **active at ₦20 per 160-character page**, and the customer form showed one recipient, **one page**, and a **₦20** estimate before submission.

HollaTags accepted the request. The resulting campaign is **submitted** with one accepted recipient, one page, a ₦20 retained charge, and a zero post-send test-wallet balance. The provider returned a message identifier, so the application retained one masked delivery-report row. Database checks confirmed the stored provider response contains neither the approved destination nor its distinguishing suffix; the delivery row contains only a masked identifier. The separate aggregate automated-campaign workflow was not changed.

At the time of validation, the stored provider report status was `SUBMITTED`, not `DELIVRD`; the provider report lookup returned no newer result. The live SMS is therefore recorded as **accepted for submission**, not claimed as delivered. The callback transition is also covered by a database-backed controlled `DELIVRD` regression, which proves that an accepted campaign becomes `completed` only after every accepted provider message is reported delivered, while retaining the masked recipient only.

The Manual SMS regression suite now includes a database-backed, fetch-stubbed `error_credit` case. It verifies that the full page-priced reservation is refunded, the user-facing campaign status is `failed` with the provider detail, the batch audit remains safe, and no raw recipient or delivery-report row is retained. The suite passed with **9 tests**.

The failure regression runs through the authenticated customer submission procedure and then checks both page data contracts. The customer overview receives the failed history entry, safe provider detail, and its own message. The administrator dashboard receives the failed aggregate row with counts, price, and status detail only; it has no recipient number and no `message` key. The controlled live-test account, its session, wallet, transaction, campaign, provider batch, and masked delivery report were then removed. The production Manual SMS setting remains **active at ₦20 per 160-character page**, attributed to the designated administrator, who remains the only administrator account.

The customer-feedback formatter is now separately unit-tested and used by the Manual SMS page’s submission path before its toast is shown. For a provider credit failure, the customer sees: `Manual SMS processed with status: failed. error_credit`. Client-side test discovery is included in the normal Vitest configuration; the focused feedback and Manual SMS suite passed **11 tests across 2 files**.

## Delivery tracking, CSV reporting, and wallet summary validation — 26 August 2026

Manual SMS now retains only a masked per-provider-message tracking record. HollaTags callbacks continue to update these records immediately. The new status-report check calls only the provider report endpoint with an already stored provider message ID; it does not submit any SMS. Pending records are additionally reconciled by a project-owned five-minute job after publication.

The customer Manual SMS history exposes batch metadata, a masked recipient, provider status, network, and update time. The CSV download was exercised from the browser. Its columns include campaign, pricing, batch, masked-recipient, and delivery fields; the downloaded controlled report contained the masked identifier only and no raw recipient number.

The delivery refresh action was exercised against a controlled pending record. When the provider had no newer result, the status remained `SUBMITTED`, the poll timestamp refreshed, and the customer saw: `The provider did not return a newer delivery status. Your last known status is still shown.` The unit-tested success wording is: `Delivery status refreshed for 1 message.` A controlled delivered record renders `DELIVRD` and completes the campaign.

The administrator wallet-and-funding view was browser-validated with a controlled funding row and search. It calculates balances and funding/spend from **all** confirmed ledger rows, with no historical transaction cap, and returns the data through an administrator-only procedure. It does not expose Manual SMS recipient data.

The project-owned five-minute reconciliation job was activated after the production callback route was published. Its first recorded live run completed successfully with HTTP 200 in 3.4 seconds. It checked six stored provider message IDs, updated six delivery records, and recomputed resulting campaign states without submitting any SMS. The response contains only aggregate counts and campaign IDs; no recipient number is present. The job remains active for five-minute checks, while immediate callbacks and customer-initiated refresh continue as status-update paths.
