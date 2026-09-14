export const notificationActionOptions = [
  { value: null, label: "No action button" },
  { value: "/dashboard", label: "Open dashboard" },
  { value: "/dashboard/new-sms", label: "Open new SMS campaign" },
  { value: "/dashboard/manual-sms", label: "Open Manual SMS" },
  { value: "/dashboard/manual-sms-history", label: "Open Manual SMS history" },
  { value: "/dashboard/new-voice", label: "Open new Voice campaign" },
  { value: "/dashboard/campaigns", label: "Open my campaigns" },
  { value: "/dashboard/wallet", label: "Open wallet" },
  { value: "/dashboard/transactions", label: "Open transactions" },
  { value: "/dashboard/how-to", label: "Open how-to videos" },
  { value: "/dashboard/contact", label: "Open Contact Us" },
] as const;

export type NotificationActionPath = Exclude<(typeof notificationActionOptions)[number]["value"], null>;

export function notificationActionLabel(path: string | null | undefined) {
  return notificationActionOptions.find((option) => option.value === path)?.label ?? "Open workspace";
}
