// Formal introduction letter — CampaignCloud AI
// Replace all bracketed fields before printing or sending.

#import "report-theme.typ": report-theme

#show: report-theme.with(
  title: "CampaignCloud AI — Introduction Letter",
  author: "CampaignCloud AI",
  rhythm: "report",
  running-header: false,
)

#set page(
  paper: "a4",
  margin: (top: 15mm, bottom: 14mm, x: 23mm),
  header: none,
  footer: none,
  numbering: none,
  fill: rgb("FFFFFF"),
)
#set text(font: "Noto Sans", size: 9.3pt, fill: rgb("263F4B"))
#set par(leading: 1.25em, spacing: 0.48em, first-line-indent: 0pt)

#let navy = rgb("09283D")
#let teal = rgb("18CDA5")
#let muted = rgb("6B8088")
#let light = rgb("EEF7F5")
#let placeholder = rgb("4F746F")

#let label(content) = text(size: 7pt, weight: "bold", fill: teal, tracking: 0.8pt)[#content]
#let field(content) = text(fill: placeholder, style: "italic")[#content]

#grid(
  columns: (1fr, auto),
  align: (left, right),
  [
    #text(size: 17pt, weight: "bold", fill: navy)[Campaign#text(fill: teal)[Cloud] AI]
    #v(2pt)
    #label([RESPONSIBLE PUBLIC-INFORMATION OUTREACH])
  ],
  [
    #text(size: 8pt, weight: "bold", fill: navy)[campcloudai-xzfgzven.manus.space]
    #v(2pt)
    #text(size: 7.5pt, fill: muted)[[Your business address] · [Your phone number]]
  ],
)

#v(10pt)
#line(length: 100%, stroke: 1pt + teal)
#v(12pt)

#align(right)[#field([Date: [Day Month Year]])]

#v(8pt)

The Office of the Honourable Public Officeholder \
#field([[Public Office / Constituency]]) \
#field([[Office Address]]) \
#field([[City, State]])

#v(8pt)

#text(weight: "bold", fill: navy)[Subject: Request for a Brief Meeting: Direct Community Information Outreach with CampaignCloud AI]

#v(7pt)

Dear Sir/Madam,

I write to introduce *CampaignCloud AI*, a controlled communications workspace created to solve a practical outreach problem: it is often difficult for an officeholder or public team to get an important message to the right community quickly, estimate the likely reach and cost, and manage the process without assembling or sharing residents’ phone-contact details.

CampaignCloud AI provides the solution through location-based, aggregate campaign planning. Your authorised team simply selects a state, local government, and configured area. The platform then displays an administrator-managed aggregate estimate of the number of phones that can be reached in that area, together with the cost for the chosen quantity. Your team does not need to upload, view, or provide personal community contact details.

Once the location and quantity are chosen, the team provides an approved sender ID, the SMS message or voice recording, and the preferred delivery schedule. After payment confirmation and administrative review, the campaign can be scheduled for delivery to the selected community. This gives your office a practical way to communicate service announcements, programme updates, emergency notices, and community information directly to people’s phones, while retaining transparent cost, local control, and aggregate reporting.

#block(fill: light, radius: 7pt, inset: (x: 10pt, y: 7pt))[
  #text(size: 7.9pt, weight: "bold", fill: navy)[Indicative SMS pricing:] #text(size: 7.9pt, fill: navy)[₦100 per requested recipient for 1–5,000 messages; ₦95 for 5,001–10,000; ₦90 for 10,001–20,000; ₦85 for 20,001–50,000; and ₦80 for 50,001+. The final cost is shown before payment. Voice-campaign and dedicated-number pricing are quoted against the approved scope, recording, delivery window, and availability.]
]

I would welcome the opportunity to request a brief 30-minute meeting with a designated member of your communications, operations, or public-engagement team. The purpose would be to demonstrate the platform and discuss whether a small, focused pilot could support one priority public-information use case within the office or constituency.

Thank you for your consideration. I would be pleased to arrange a convenient time and provide any further information required.

#v(5pt)

Yours sincerely, \
#v(15pt)
#text(weight: "bold", fill: navy)[[Your Full Name]] \
#field([[Your title, e.g., Founder / Director]]) \
CampaignCloud AI \
#text(size: 8.5pt, fill: muted)[campcloudai-xzfgzven.manus.space · [Your email address] · [Your phone number]]
