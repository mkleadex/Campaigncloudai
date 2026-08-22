// One-page public-sector briefing — CampaignCloud AI
// Design: Quiet Infrastructure, translating the product's controlled workspace
// into a concise discussion document for responsible public outreach.

#import "report-theme.typ": report-theme

#show: report-theme.with(
  title: "CampaignCloud AI",
  author: "CampaignCloud AI",
  rhythm: "report",
  running-header: false,
)

#set page(
  paper: "a4",
  margin: (top: 12mm, bottom: 12mm, x: 14mm),
  header: none,
  footer: none,
  numbering: none,
  fill: rgb("F5F9F8"),
)
#set text(font: "Noto Sans", size: 8.5pt, fill: rgb("334F5B"))
#set par(leading: 1.22em, spacing: 0.52em, first-line-indent: 0pt)

#let navy = rgb("09283D")
#let deep = rgb("102F42")
#let teal = rgb("2EE6B8")
#let green = rgb("087E64")
#let mist = rgb("E8F6F1")
#let line = rgb("D9E7E6")
#let muted = rgb("647B84")
#let white = rgb("FFFFFF")

#let eyebrow(content, dark: false) = {
  text(size: 6.7pt, weight: "bold", fill: if dark { rgb("8CEED7") } else { green }, tracking: 0.9pt)[#content]
}

#let value-card(number, title, body, tint) = block(
  fill: white,
  radius: 10pt,
  stroke: 0.65pt + line,
  inset: 11pt,
  [
    #text(size: 7.4pt, weight: "bold", fill: tint)[#number]
    #v(4pt)
    #text(size: 10pt, weight: "bold", fill: deep)[#title]
    #v(3pt)
    #text(size: 7.5pt, fill: muted)[#body]
  ],
)

#let step(number, title, body) = [
  #grid(
    columns: (18pt, 1fr),
    column-gutter: 7pt,
    align: (center, center),
    [#box(fill: teal, radius: 8pt, width: 16pt, height: 16pt)[#align(center)[#text(size: 6.5pt, weight: "bold", fill: navy)[#number]]]],
    [#text(size: 8.2pt, weight: "bold", fill: deep)[#title] #linebreak() #text(size: 7.2pt, fill: muted)[#body]],
  )
]

#grid(
  columns: (1fr, auto),
  align: (left, right),
  [
    #grid(columns: (18mm, auto), column-gutter: 6pt, align: (left, center),
      [#image("logo-symbol.png", width: 12mm)],
      [#text(size: 14pt, weight: "bold", fill: navy)[Campaign#text(fill: teal)[Cloud] AI] #linebreak() #eyebrow([PUBLIC-SECTOR COMMUNICATIONS PROPOSAL])],
    )
  ],
  [#text(size: 7.1pt, weight: "bold", fill: green)[campcloudai-xzfgzven.manus.space] #linebreak() #text(size: 6.8pt, fill: muted)[Prepared for a discovery conversation]],
)

#v(9pt)

#block(
  fill: navy,
  radius: 15pt,
  clip: true,
  inset: (x: 17pt, y: 15pt),
  [
    #grid(
      columns: (1.2fr, .8fr),
      column-gutter: 15pt,
      [
        #eyebrow([RESPONSIBLE COMMUNITY OUTREACH], dark: true)
        #v(7pt)
        #text(size: 22pt, weight: "bold", fill: white, tracking: -0.4pt)[A more accountable way to reach communities.]
        #v(6pt)
        #text(size: 9.2pt, fill: rgb("D2E3E7"))[CampaignCloud AI gives public offices and agencies a controlled workspace for planning, reviewing, scheduling, and monitoring large-scale SMS and voice communications across configured states and local governments.]
        #v(11pt)
        #box(fill: teal, radius: 7pt, inset: (x: 10pt, y: 6pt))[#text(size: 7.6pt, weight: "bold", fill: navy)[REQUEST A 30-MINUTE BRIEFING  →]]
      ],
      [#align(center)[#image("hero-network.png", width: 100%, height: 54mm, fit: "cover")]],
    )
  ],
)

#v(11pt)

#eyebrow([THE OPPORTUNITY])
#v(3pt)
#text(size: 14pt, weight: "bold", fill: deep)[One controlled platform for public-information campaigns.]
#v(4pt)
#text(size: 8pt, fill: muted)[CampaignCloud AI is designed to help teams coordinate outreach around announcements, programmes, service updates, emergency information, and community engagement—without exposing individual recipient records inside the workspace.]

#v(9pt)

#grid(
  columns: (1fr, 1fr, 1fr),
  gutter: 8pt,
  value-card("01", "Local relevance", "Configure state and local-government coverage, together with administrator-managed aggregate reach estimates.", green),
  value-card("02", "Governance by design", "Create campaign requests, review activity, and keep visible operational stages before a rollout is scheduled.", rgb("3C69BE")),
  value-card("03", "Measured delivery", "Use a clear workspace to follow balances, campaign status, and aggregate delivery records in one place.", rgb("B67A1D")),
)

#v(11pt)

#grid(
  columns: (1.16fr, .84fr),
  column-gutter: 10pt,
  [
    #block(fill: white, radius: 11pt, stroke: 0.65pt + line, inset: 12pt)[
      #eyebrow([A PROPOSED PUBLIC-SECTOR PILOT])
      #v(6pt)
      #grid(
        columns: (1fr, 1fr, 1fr),
        gutter: 8pt,
        step("1", "Scope", "Select a use case, geography, and aggregate reach."),
        step("2", "Configure", "Set controls, review steps, and approved content."),
        step("3", "Launch & learn", "Schedule, observe, and review aggregate records."),
      )
    ]
  ],
  [
    #block(fill: mist, radius: 11pt, inset: 12pt)[
      #eyebrow([WHY CONSIDER CAMPAIGNCLOUD AI])
      #v(5pt)
      #text(size: 8.2pt, weight: "bold", fill: deep)[Make outreach easier to govern, localise, and review.]
      #v(4pt)
      #text(size: 7.3pt, fill: muted)[The platform separates campaign configuration from recipient information and keeps the discussion focused on approved locations, quantities, estimated reach, and documented workflow stages.]
    ]
  ],
)

#v(10pt)

#block(fill: white, radius: 11pt, stroke: 0.65pt + line, inset: (x: 13pt, y: 10pt))[
  #grid(
    columns: (1fr, auto),
    column-gutter: 12pt,
    align: (left, center),
    [
      #text(size: 10pt, weight: "bold", fill: deep)[Let’s explore a focused, responsible pilot.]
      #v(2pt)
      #text(size: 7.3pt, fill: muted)[A first conversation can identify one public-information use case, the relevant geography, review expectations, and the right pilot scope for your office or agency.]
    ],
    [#box(fill: navy, radius: 7pt, inset: (x: 10pt, y: 7pt))[#text(size: 7.2pt, weight: "bold", fill: white)[START THE CONVERSATION  →]]],
  )
]

#v(8pt)
#align(center)[#text(size: 6.5pt, fill: muted)[CampaignCloud AI supports aggregate reach planning and operational controls. This concept proposal should be tailored to applicable communications, procurement, and data-protection requirements before implementation.]]
