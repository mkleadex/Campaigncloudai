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
  margin: (top: 18mm, bottom: 17mm, x: 23mm),
  header: none,
  footer: none,
  numbering: none,
  fill: rgb("FFFFFF"),
)
#set text(font: "Noto Sans", size: 9.5pt, fill: rgb("263F4B"))
#set par(leading: 1.3em, spacing: 0.56em, first-line-indent: 0pt)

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

#v(12pt)
#line(length: 100%, stroke: 1pt + teal)
#v(15pt)

#align(right)[#field([Date: [Day Month Year]])]

#v(11pt)

#field([Honourable [Full Name]]) \
#field([[Title / Office]]) \
#field([[Office Address]]) \
#field([[City, State]])

#v(11pt)

#text(weight: "bold", fill: navy)[Subject: Request for a Brief Meeting to Introduce CampaignCloud AI]

#v(10pt)

Dear Honourable #field([[Surname]]),

I write to introduce *CampaignCloud AI*, a controlled communications workspace designed to help public offices and agencies plan, review, schedule, and monitor large-scale SMS and voice campaigns for public-information outreach.

In practical terms, CampaignCloud AI helps an authorised team create an SMS campaign request with its sender ID, approved message, delivery location, requested quantity, schedule, and visible cost before payment. For voice campaigns, the team can submit a planned recording, delivery window, and, where required, a dedicated-number request. Each request then follows a clear operational path through payment confirmation, administrative review, scheduling, and aggregate delivery reporting.

The platform also enables administrators to configure states and local governments, maintain aggregate reach estimates, and keep campaign records in one controlled workspace. It is designed around responsible use: planning remains focused on approved locations, quantities, aggregate estimates, and workflow records rather than displaying individual recipient information. This makes it suitable for service announcements, programme awareness, community notices, and time-sensitive public updates.

#block(fill: light, radius: 7pt, inset: (x: 10pt, y: 7pt))[
  #text(size: 8.2pt, weight: "bold", fill: navy)[Indicative SMS pricing:] #text(size: 8.2pt, fill: navy)[₦100 per requested recipient for 1–5,000 messages; ₦95 for 5,001–10,000; ₦90 for 10,001–20,000; ₦85 for 20,001–50,000; and ₦80 for 50,001+. The final cost is shown before payment. Voice-campaign and dedicated-number pricing are quoted against the approved scope, recording, delivery window, and availability.]
]

I would welcome the opportunity to request a brief 30-minute meeting with you or a designated member of your communications, operations, or public-engagement team. The purpose would be to demonstrate the platform and discuss whether a small, focused pilot could support one priority public-information use case within your office or constituency.

Thank you for your consideration. I would be pleased to arrange a convenient time and provide any further information required.

#v(8pt)

Yours sincerely, \
#v(19pt)
#text(weight: "bold", fill: navy)[[Your Full Name]] \
#field([[Your title, e.g., Founder / Director]]) \
CampaignCloud AI \
#text(size: 8.5pt, fill: muted)[campcloudai-xzfgzven.manus.space · [Your email address] · [Your phone number]]
