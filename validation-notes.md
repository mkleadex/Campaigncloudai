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
