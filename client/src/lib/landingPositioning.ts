export const organizationUseCases = [
  {
    title: "Political & public outreach",
    eyebrow: "Campaign teams and public institutions",
    description: "Coordinate announcements, awareness messages, town-hall reminders, and community information through a measured campaign workflow.",
  },
  {
    title: "NGOs & community organizations",
    eyebrow: "Outreach with a clear record",
    description: "Keep beneficiaries, members, and programme participants informed about events, reminders, public information, and community updates.",
  },
  {
    title: "Schools & healthcare teams",
    eyebrow: "Important updates, made clear",
    description: "Plan parent, student, appointment, health-awareness, and institutional communication with a visible schedule and delivery record.",
  },
  {
    title: "Businesses & member organizations",
    eyebrow: "Customer and service communication",
    description: "Manage customer updates, promotions, event reminders, service notices, and member communication without losing campaign context.",
  },
] as const;

export const landingPositioning = {
  description: "CampaignCloud AI is a mass communication platform for planning bulk SMS, recorded voice, and managed communication campaigns.",
  supportedAudiences: ["Political", "NGO", "Public sector", "Education", "Healthcare", "Business"] as const,
} as const;
