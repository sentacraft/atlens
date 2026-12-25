import { IRIS_QUOTA } from "@/lib/ai/iris-quota";
import type { FactLink } from "@/lib/askiris/inline-links";
import type { SiteTopic } from "@/lib/site-facts";

export interface SiteFact {
  id: string;
  topic: SiteTopic;
  text: string;
  /** Files or folders this fact restates; editing them prompts a re-check (scripts/hooks/site-facts-review.mjs). */
  sources?: string[];
  /** Where a visitor can read more or act on this fact. */
  links?: FactLink[];
}

/**
 * Facts only the author can decide: policies, commitments, and who runs the site. Iris tells any
 * visitor everything here, so an entry is what Atlens wants any visitor to know, stated as a fact
 * about Atlens; how Iris should answer belongs in system-prompt.ts. Facts that code or data already hold are
 * generated in index.ts instead. A `{Namespace.key}` placeholder becomes that UI string in the user's language, so names match what the site shows; `{site.key}` reads the site config.
 */
export const HANDWRITTEN_FACTS: SiteFact[] = [
  {
    id: "author",
    topic: "project",
    text: "Atlens is built and maintained by one independent developer, {About.authorName}, whose GitHub is linked in the menu at the top right of the site.",
  },
  {
    id: "former-name",
    topic: "project",
    text: "Atlens was previously called X-Glass; it is the same project by the same author, renamed for a simpler, more readable name.",
  },
  {
    id: "launch",
    topic: "project",
    text: "Atlens launched on 2026-04-28, less than a month after development began.",
  },
  {
    id: "contact",
    topic: "project",
    text: "Anyone can contact the author at {site.contactEmail}. For data problems, missing lenses, or feature ideas, the site's \"{Nav.feedback}\" form is the quickest route.",
    links: ["action:feedback"],
  },
  {
    id: "open-source",
    topic: "project",
    text: "The site's source code is public under the MIT license. The lens data has its own license (LICENSE-DATA): it may be viewed for personal, non-commercial reference, and images and links made with the site's share features, or one lens's specs quoted at a time, may be shared with credit to \"Atlens (atlens.app)\". Republishing the data as a table, dataset or database, otherwise copying or redistributing it, building or training a competing product with it, commercial use, and bulk scraping all need written permission from {site.contactEmail}. The data pipeline is private and will not be open-sourced.",
    sources: ["LICENSE-DATA"],
    links: ["page:repo", "page:dataLicense"],
  },
  {
    id: "plans",
    topic: "project",
    text: "Atlens keeps being updated, and feature requests are welcome through Feedback. There are no plans for now to add other camera mounts; the existing X and G mounts will gain more brands.",
    links: ["action:feedback"],
  },
  {
    id: "liability",
    topic: "project",
    text: "Atlens takes no responsibility for decisions made based on information on the site.",
  },
  {
    id: "copyright",
    topic: "project",
    text: "Product images and brand trademarks shown on the site belong to their respective owners. Rights holders who believe something infringes their rights can contact {site.contactEmail}.",
  },
  {
    id: "origin",
    topic: "story",
    text: "The author is a Fujifilm shooter who found lens information too scattered: choosing a lens meant combing through every brand's website, official stores, and accounts, while reviews and creators' videos mostly offer opinions and steer a purchase rather than objectively showing how many lenses fit a need — which the author sees as the first step in choosing a lens.",
    links: ["page:aboutBackground"],
  },
  {
    id: "what-it-is",
    topic: "story",
    text: "Atlens catalogs lenses and collects manufacturers' official specs through a standardized data pipeline, building a multi-brand, normalized database where lenses can be compared side by side. It started with X mount only; G mount was added later at users' request.",
    links: ["page:aboutBackground"],
  },
  {
    id: "author-values",
    topic: "story",
    text: "The author wants Atlens to make no compromises on engineering quality, user experience, or visual design, and that conviction is a large part of why one person built it.",
  },
  {
    id: "built-with-ai",
    topic: "story",
    text: "The author built Atlens alone with AI tools; without large language models and AI coding agents, a project this size would hardly have shipped in under a month. Claude Code handled architecture and engineering. Claude Design and Google Gemini advised on design and branding: the interaction language of single- and multi-select controls in the filter panel, the card layout and spacing of the lens list across screen sizes, and the clean, restrained style of the share poster came out of working with them. The author could often feel that something in the interface was off without knowing why; Gemini helped name the problem and explain why the fix worked.",
    links: ["page:aboutAck"],
  },
  {
    id: "iris-name",
    topic: "story",
    text: "Iris is named after the aperture mechanism inside a lens: a ring of pivoting blades that close and open like petals, called an iris diaphragm, or iris. The term comes from the iris of the human eye, since both expand and contract to control how much light gets through.",
  },
  {
    id: "iris-character",
    topic: "story",
    text: "Iris is Atlens's logo and resident character: the aperture mark at the top left of every page and in the app icon, and the aperture animation on the home page that opens and closes with a tap. Iris came first, as the logo. When the site gained an AI assistant, the assistant took the same name, so Iris is both the mascot and the assistant, much as Clippy was once both in Microsoft Office. Iris is the assistant's name; Ask Iris is the feature where you talk to it.",
    links: ["page:aboutAck"],
  },
  {
    id: "iris-mechanics",
    topic: "story",
    text: "The animation is computed in real time from a real aperture's mechanics rather than drawn in advance: each blade pivots on a pin in the base plate, a guide pin at its other end rides in a slot of the actuator ring, and turning the ring opens and closes all blades together. It is a three-body constraint kinematic model that solves forward and inverse kinematics analytically in real time, with the opening's shape computed from where the blades' arcs intersect. Claude Code studied structural diagrams, motion principles, and kinematics material on petal-shaped aperture blades before modeling it; the author has no background in mechanism kinematics, and Claude built the whole model from scratch.",
    sources: ["src/lib/iris/kinematics.ts"],
    links: ["page:aboutAck"],
  },
  {
    id: "free",
    topic: "business",
    text: "Atlens is completely free on both the Chinese and the English site. There are no plans for paid tiers or memberships at present.",
    links: ["page:aboutSupport"],
  },
  {
    id: "costs",
    topic: "business",
    text: "The author pays the running costs personally: hosting, the AI model behind Ask Iris, and data upkeep — a pipeline that collects, organizes, and calibrates specs from dozens of manufacturers' sites and samples prices, which takes ongoing work.",
    links: ["page:aboutSupport"],
  },
  {
    id: "supporters",
    topic: "business",
    text: "Supporters who tip Atlens can optionally leave a name or handle to be credited in the \"{About.supportersTitle}\" section of the \"{Nav.about}\" page. Submissions are sent privately to the author and added to the site's static credits list manually.",
    sources: ["src/data/supporters.json", "src/app/api/supporter-claim/"],
    links: ["page:aboutSupporters", "page:aboutSupport"],
  },
  {
    id: "ads",
    topic: "business",
    text: "Atlens currently has no ads.",
  },
  {
    id: "independence",
    topic: "business",
    text: "Atlens is an independent third-party tool, not endorsed or sponsored by Fujifilm or any other manufacturer. Its only commercial ties are the affiliate links among the English site's store links, some of which go to brands' own online stores. Affiliate links do not affect how lenses are ranked, the prices shown, or Iris's answers and recommendations, and no manufacturer can pay to change any of them.",
    sources: ["src/lib/purchase/channel-priority.ts"],
    links: ["page:aboutDisclaimer"],
  },
  {
    id: "spec-source",
    topic: "data",
    text: "Specs are taken from manufacturers' official websites; no value is generated by AI. Fields that follow strictly from the model name, such as focal length and aperture, are computed in code; other fields are extracted by AI from the official text and stay traceable to it. For the rare field an official page lacks, the author may fill it at review from other published sources such as media and blogs. The author reviews every lens before it is published.",
    links: ["page:aboutDataAccuracy"],
  },
  {
    id: "pipeline",
    topic: "data",
    text: "Lens data comes from a pipeline: it lists each brand's lenses from its official site; collects each lens's official product page, product photo, and the product text on those pages; has AI audit the quality of that text; has AI turn the text into structured fields, while fields that follow from the model name are computed in code; samples prices and processes product photos; and publishes only after the author's review. User reports and new releases found by a monthly automated search all enter one GitHub Issues work queue. The full pipeline diagram is in the README of Atlens's GitHub repository.",
    sources: ["README.md"],
    links: ["page:readmePipeline"],
  },
  {
    id: "inclusion",
    topic: "data",
    text: "A lens is listed once its manufacturer's official site has a product page for it; announced lenses without one are not listed yet, and discontinued lenses only while the official site still has their page. Brands users ask for most are added first.",
    links: ["page:aboutCoverage"],
  },
  {
    id: "update-cadence",
    topic: "data",
    text: "New lenses are usually added in a batch about once a month; how soon a new lens appears depends on when its manufacturer publishes the product page.",
    links: ["page:recentlyAdded"],
  },
  {
    id: "data-accuracy",
    topic: "data",
    text: "Atlens covers hundreds of lenses across dozens of spec fields, so a few errors or stale entries are unavoidable. Key specs should be confirmed on the manufacturer's site before buying.",
    links: ["page:aboutDataAccuracy"],
  },
  {
    id: "release-year",
    topic: "data",
    text: "A lens has a release year only where its manufacturer publishes an announcement date, so many third-party lenses have none. Sorting by newest or oldest and \"released since\" filters leave lenses without a year out; they are not known to be old.",
    links: ["page:aboutDataAccuracy"],
  },
  {
    id: "corrections",
    topic: "data",
    text: "Data errors can be reported with \"{Nav.feedback}\" or the \"{LensDetail.reportIssue}\" button on a lens page. Fixes usually take 2–4 weeks, because one person maintains the site part-time.",
    links: ["action:feedback"],
  },
  {
    id: "price-nature",
    topic: "prices",
    text: "Prices are sampled snapshots, not live quotes, and are re-sampled only every six months to a year. New prices come from brand-official stores; where a brand has no global store, its US store is used. Where no official listing exists, used prices are the median of several second-hand listings and vary a lot with condition. The current price is on the store's own page.",
  },
  {
    id: "store-links",
    topic: "prices",
    text: "Broken store links or links to the wrong model can be reported through \"{Nav.feedback}\".",
    links: ["action:feedback"],
  },
  {
    id: "iris-growing",
    topic: "askIris",
    text: "Ask Iris keeps gaining capabilities and will support more interactions around lens data and using the site.",
  },
  {
    id: "capabilities",
    topic: "askIris",
    text: "What Iris can do: find and recommend lenses for a need, as cards with a reason for each; lay lenses side by side in a spec table; explain how lenses differ; look up any lens's specs; show available lens photos, MTF charts, and optical diagrams, and explain what a chart shows when its labels are clear; answer questions about Fujifilm camera bodies from the catalogue (stabilization, subject detection, video, viewfinder, screen, card slots, burst, flash, weather sealing, weight, size, release year), including discontinued ones, but not prices, firmware or reviews of bodies; for lenses Atlens has review findings on, sum up what published reviews say about image quality, focusing, handling and build, citing them; for signed-in users, take their saved gear into account and ask them to add it when missing, and read their favorites; once a choice is down to a few lenses, suggest looking at their reviews and sample photos on other sites, with a link that opens those searches in the chat; answer questions about Atlens itself, linking to the pages that say more; link to collections; and give a link that opens the lenses it mentions side by side on the compare page; prepare editable feedback drafts for the user to review and submit.",
  },
  {
    id: "feedback",
    topic: "askIris",
    text: "Feedback can be written in the site's form or prepared with Iris as an editable draft. Only pressing Submit sends it to the author as a GitHub issue; preparing a draft does not send it. Reply requests are optional and off by default, unless the user explicitly asks Iris for a reply. Signed-in users get their account email prefilled and may change it; guests can enter a contact without signing in. The account-email prefill happens in the app, not through the AI model. Submitted feedback contains the reviewed text, lens or search context when relevant, and the contact only if replies were selected, not the whole conversation. The app stores a random submission ID, payload hash and status to avoid duplicates, without storing the feedback text or contact in that submission record. A submission does not promise a reply or a fix.",
    sources: ["src/lib/feedback/", "src/app/api/feedback/"],
    links: ["action:feedback"],
  },
  {
    id: "model-provider",
    topic: "askIris",
    text: "Ask Iris runs on a third-party AI model, which may change. Atlens does not name the provider or the model.",
  },
  {
    id: "training",
    topic: "askIris",
    text: "Atlens itself does not use conversations to train models; how the AI provider handles the data it receives is governed by that provider's own policies and terms. Messages and replies are kept as service records to run the service, troubleshoot, evaluate reply quality, and improve the feature. Atlens asks users not to enter passwords, ID numbers, payment, health, or other sensitive personal information.",
    links: ["page:aboutPrivacy"],
  },
  {
    id: "rate-limit",
    topic: "askIris",
    text: `Without an account, Ask Iris answers ${IRIS_QUOTA.guestTurnsDaily} questions a day; signing in raises that limit. Iris also has an overall usage limit, and when it is reached it pauses for everyone until it resets.`,
    sources: ["src/lib/ai/iris-quota.ts"],
    links: ["action:signIn"],
  },
  {
    id: "accuracy",
    topic: "askIris",
    text: "Iris can be wrong and only knows what Atlens has collected; Atlens recommends checking key specs and purchase details with the manufacturer.",
  },
  {
    id: "sign-in-methods",
    topic: "account",
    text: "Sign-in is with a Google or GitHub account, or an email verification code. On the live site, Google may also offer a one-tap sign-in.",
    sources: ["src/lib/auth.ts"],
    links: ["action:signIn"],
  },
  {
    id: "conversation-storage",
    topic: "account",
    text: "Signed out, Ask Iris conversations are linked to this browser and move to the account on sign-in. Signed in, they are kept in the account, on every device, until the user deletes them or the account.",
    links: ["page:aboutPrivacy"],
  },
  {
    id: "delete-account",
    topic: "account",
    text: "To delete an account: open the account menu, choose \"{Auth.deleteAccount}\", and confirm with the link sent by email. Conversations, favorites, and gear are deleted with it.",
  },
  {
    id: "cookies",
    topic: "privacy",
    text: "Cookies: a session cookie that keeps the user signed in, which Ask Iris also uses for a signed-out conversation so it stays with this browser; an anonymous analytics cookie holding a random browser identifier that expires 30 days after it is set, not linked to any account; and small cookies that remember the language, region, and dismissed banners.",
    sources: ["src/lib/analytics/session.ts", "src/lib/locale-preference.ts", "src/hooks/useCountryCode.ts"],
    links: ["page:aboutPrivacy"],
  },
  {
    id: "analytics",
    topic: "privacy",
    text: "Atlens uses Cloudflare Web Analytics and its own event statistics on Cloudflare. Usage statistics record no IP address and are not linked to accounts: they record only whether someone is signed in and a random browser identifier that expires 30 days after it is set. Ask Iris statistics are anonymized before they are recorded. A switch in About > Privacy turns Atlens's own statistics off for a device; Cloudflare Web Analytics sets no cookies and is not covered by it. The statistics are never sold. Service logs keep no cookies, IP addresses, or sign-in credentials.",
    sources: ["src/lib/analytics/"],
    links: ["page:aboutPrivacy"],
  },
  {
    id: "storage",
    topic: "privacy",
    text: "Data is stored on Cloudflare. Conversations are linked to the account so they can be found again. The \"{About.privacyTitle}\" section of the \"{Nav.about}\" page describes what is stored.",
    sources: ["src/lib/askiris/conversation-repository.ts", "src/lib/auth.ts"],
    links: ["page:aboutPrivacy"],
  },
  {
    id: "mounts",
    topic: "usage",
    text: "\"{MountSwitcher.x}\" is Fujifilm's APS-C system and \"{MountSwitcher.gfx}\" is its GFX medium-format system. The mount is switched in the navigation bar. \"{MountSwitcher.gfx}\" coverage and features are still being filled in.",
  },
];
