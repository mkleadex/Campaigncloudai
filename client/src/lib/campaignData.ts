/**
 * Quiet Infrastructure design system: all prototype information models use
 * aggregate campaign data only; never add recipient-level information here.
 */

export type CampaignKind = "SMS" | "Voice";

export const PRICING_TIERS = [
  { min: 1, max: 5000, rate: 100 },
  { min: 5001, max: 10000, rate: 95 },
  { min: 10001, max: 20000, rate: 90 },
  { min: 20001, max: 50000, rate: 85 },
  { min: 50001, max: 1000000, rate: 80 },
] as const;

export const LOCATIONS = {
  Lagos: ["Ikeja", "Surulere", "Eti-Osa", "Alimosho"],
  "Federal Capital Territory": ["Abuja Municipal", "Bwari", "Gwagwalada"],
  Rivers: ["Port Harcourt", "Obio-Akpor", "Eleme"],
  Kano: ["Kano Municipal", "Nassarawa", "Tarauni"],
  Oyo: ["Ibadan North", "Ibadan South West", "Ogbomoso North"],
  Anambra: ["Awka South", "Onitsha North", "Nnewi North"],
} as const;

export const DEMO_REACH: Record<string, number> = {
  "Lagos:Ikeja": 10000,
  "Lagos:Surulere": 8500,
  "Lagos:Eti-Osa": 6200,
  "Lagos:Alimosho": 12500,
  "Federal Capital Territory:Abuja Municipal": 9200,
  "Federal Capital Territory:Bwari": 5600,
  "Federal Capital Territory:Gwagwalada": 4100,
  "Rivers:Port Harcourt": 9800,
  "Rivers:Obio-Akpor": 7200,
  "Rivers:Eleme": 3900,
  "Kano:Kano Municipal": 11000,
  "Kano:Nassarawa": 6700,
  "Kano:Tarauni": 5200,
  "Oyo:Ibadan North": 7000,
  "Oyo:Ibadan South West": 5400,
  "Oyo:Ogbomoso North": 3300,
  "Anambra:Awka South": 4800,
  "Anambra:Onitsha North": 6800,
  "Anambra:Nnewi North": 4500,
};

export const CAMPAIGNS = [
  {
    id: "CC-24-08072",
    type: "SMS" as CampaignKind,
    location: "Ikeja, Lagos",
    quantity: 7000,
    amount: 665000,
    date: "28 Aug 2026",
    status: "Under review",
    tone: "review",
  },
  {
    id: "CC-24-08065",
    type: "Voice" as CampaignKind,
    location: "Abuja Municipal, FCT",
    quantity: 2500,
    amount: 345000,
    date: "25 Aug 2026",
    status: "Scheduled",
    tone: "scheduled",
  },
  {
    id: "CC-24-08041",
    type: "SMS" as CampaignKind,
    location: "Port Harcourt, Rivers",
    quantity: 5000,
    amount: 500000,
    date: "19 Aug 2026",
    status: "Completed",
    tone: "complete",
  },
];

export const formatNaira = (amount: number) =>
  new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(amount);

export const formatNumber = (amount: number) =>
  new Intl.NumberFormat("en-NG").format(amount);

export function rateForQuantity(quantity: number) {
  return PRICING_TIERS.find(
    (tier) => quantity >= tier.min && quantity <= tier.max,
  )?.rate ?? 0;
}
