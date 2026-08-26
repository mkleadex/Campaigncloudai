# Operational validation notes

## Pricing controls — 26 August 2026

The administrator pricing register was checked in the browser. A deliberately overlapping 5,000–6,000 active tier was rejected with the expected conflict message. The existing 5,000–19,999 community tier was temporarily changed from **₦95** to **₦90**, saved successfully, and immediately propagated to the SMS campaign builder: a 7,000-recipient estimate displayed **₦90 per recipient** and **₦630,000**. The tier was then restored and persisted at its intended default of **₦95**. Existing campaign records were not changed during this validation.

## Notifications, lifecycle, and dedicated numbers — 26 August 2026

A controlled specific-recipient notification was sent through the administrator interface, appeared with an unread badge in the recipient inbox, and cleared correctly when read. The database-backed operational regression suite also verified wallet adjustment, delivery of a specific notification, block/unblock enforcement, tier-based campaign totals, approval/completion lifecycle changes, and dedicated-number assignment.

For the Voice flow, a temporary administrator inventory number was assigned to a controlled workspace. The Voice builder displayed the assigned number and retained the base **₦665,000** total for 7,000 recipients, explicitly showing no request fee. Switching to “Request a new dedicated campaign number” changed the estimate to **₦760,000**, exactly adding **₦95,000**. All temporary test accounts, messages, sessions, wallets, and inventory records were removed; the designated administrator is the only remaining administrator account.

Payment status intentionally remains governed by funded-wallet processing and server-verified provider callbacks. The administrator console controls review and delivery lifecycle states, which prevents a manual interface action from bypassing payment verification safeguards.

## Customer campaign lifecycle — 26 August 2026

A temporary SMS campaign for 7,000 recipients was created as an unpaid request and then marked paid only inside its isolated test record. The administrator interface changed its review status to **Approved** and delivery status to **Completed**. The customer Campaigns page then displayed **Paid**, **Review: approved**, and **Delivery: completed** for the same request. The campaign, the two generated status notifications, the temporary account, session, and wallet were deleted afterward.

## In-product funding and administrator-route controls — 26 August 2026

A standard controlled workspace was redirected safely from both `/admin` and `/admin/finance`. During that test, the finance-audit page initially exposed a conditional-hook error; the access guard was corrected so every hook runs before the non-administrator return. The route was then re-tested and redirected cleanly to the dashboard.

The controlled workspace was temporarily elevated only to generate a one-time **₦700,000** coupon through the administrator Funding tab, then restored to standard-user access. The customer redeemed that coupon in Wallet, which created a confirmed funding record and credited **₦700,000**. A **₦665,000** SMS campaign was created and paid from that wallet through the product UI, moving it to paid and pending review. Administrator controls then set it to **Approved** and **Completed**; the standard-user Campaigns page reflected both statuses and the remaining wallet balance. No external checkout, provider transfer, or outbound campaign delivery was invoked. All test coupon, wallet transactions, campaign, notices, session, and account records were deleted afterward.

The Wallet and campaign screens expose explicit preparing, verified-return, cancellation/error, and payment-control feedback without treating a browser return as proof of payment. The final pricing regression suite covers effective discounted rates, million-recipient totals, string-safe self-exclusion on edits, contiguous replacement ranges, inactive-tier handling, active overlap rejection, and protection against removing or deactivating the last active tier.

## Cancelled checkout and tier mutations — 26 August 2026

Checkout feedback now reads the browser query string directly. A controlled standard-user browser visit to both `/dashboard/wallet?payment=cancelled` and `/dashboard/campaigns?payment=cancelled` displayed a clear cancellation message and left the wallet at **₦0** with no campaign payment or transaction created. The temporary account was deleted afterward.

The database-backed administrator regression now deactivates and restores an active pricing tier through the real mutation, creates and deletes an isolated inactive tier through the real deletion mutation, and combines this with direct coverage of the last-active-tier guard. The focused pricing and operations suites passed after these additions.

The same regression temporarily reduces the active register to one protected tier, calls both `updatePricingTier` (deactivation) and `deletePricingTier` (deletion), and asserts that each real administrator mutation rejects with the final-active-tier protection message. The test confirms that the sole active tier remains after both rejections, then restores every original tier state.

The expanded database-backed operational regression now has a **15-second** explicit test budget. The complete suite passed with **15 tests in 6 files**, and the production build completed successfully after all final checkout-feedback and pricing-safeguard changes.

## Boldd dynamic-transfer webhook diagnosis — 26 August 2026

The provider’s successful dynamic-transfer notification placed the CampaignCloud customer reference in `TrackingID`/`TrackingRef`, with `paid_through` at the top level. The earlier parser accepted only nested paylink fields, so it recorded the legitimate notification as ignored before server-side verification. The repair accepts the documented nested form and this observed top-level transfer form, still requires a locally-created intent and an exact server-side NGN verification, and retains the provider-confirmed reference after processing so duplicate deliveries remain idempotent. The full suite and production build passed after adding the associated regression cases.

With the user’s explicit approval, the single historical **₦100** pending payment was replayed through the published webhook route using its provider-issued references. Boldd verification confirmed the exact NGN amount and matching reference; the local wallet transaction was changed to **confirmed**, its verified provider reference was retained, the wallet balance increased by exactly **₦100**, and the finance audit recorded one **processed** event. No unrelated transaction or wallet record was changed.
