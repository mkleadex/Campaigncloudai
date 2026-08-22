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
#set text(font: "Noto Sans", size: 10pt, fill: rgb("263F4B"))
#set par(leading: 1.35em, spacing: 0.68em, first-line-indent: 0pt)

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

Public communication increasingly requires more than sending a message. It requires clear operational controls, local relevance, appropriate review steps, and a reliable way to understand campaign activity. CampaignCloud AI brings these steps into one workspace, allowing authorised teams to configure states and local governments, work with administrator-managed aggregate reach estimates, and follow documented campaign stages from request through review and delivery.

The platform is designed around responsible use. It keeps the planning conversation focused on approved locations, quantities, aggregate estimates, and workflow records rather than displaying individual recipient information within the workspace. This makes it suitable for considering public-information initiatives such as service announcements, programme awareness, community notices, and time-sensitive updates.

I would welcome the opportunity to request a brief 30-minute meeting with you or a designated member of your communications, operations, or public-engagement team. The purpose would be to demonstrate the platform and discuss whether a small, focused pilot could support one priority public-information use case within your office or constituency.

Thank you for your consideration. I would be pleased to arrange a convenient time and provide any further information required.

#v(8pt)

Yours sincerely, \
#v(19pt)
#text(weight: "bold", fill: navy)[[Your Full Name]] \
#field([[Your title, e.g., Founder / Director]]) \
CampaignCloud AI \
#text(size: 8.5pt, fill: muted)[campcloudai-xzfgzven.manus.space · [Your email address] · [Your phone number]]
