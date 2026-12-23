// All the words on the site. Facts and quotes come from Alican's current portfolio.

export type Picture = { file: string; alt: string; note?: string }
export type Block = { title: string; text?: string; points?: string[]; pictures?: Picture[]; compare?: boolean }
export type Project = {
  id: string
  /** Folder of pictures in public/work. */
  folder: string
  name: string
  client: string
  headline: string
  short: string
  facts: string[]
  meta: [string, string][]
  intro: string
  cover: Picture
  blocks: Block[]
  links?: { label: string; href: string }[]
}

export const PROJECTS: Project[] = [
  {
    id: 'pge',
    folder: 'pge-mobile-app',
    name: 'PGE mobile app',
    client: 'Portland General Electric',
    headline: 'Power, in your pocket',
    short:
      'I was one of two designers behind PGE’s new iOS and Android apps: billing, energy use and outages, built on one design system.',
    facts: ['iOS and Android', '200+ screens', 'Shipped'],
    meta: [
      ['Client', 'Portland General Electric'],
      ['Platform', 'iOS, Android'],
      ['Team', '2 UX, 3 product owners, 5 developers'],
      ['Tools', 'Figma, Lottie, Jira, MS Teams'],
    ],
    intro:
      'One of two designers who contributed to the design and launch of PGE’s iOS and Android apps, creating reusable UI components, animations and design system documentation to keep both platforms consistent.',
    cover: { file: '01-hero', alt: 'PGE app screens for billing, bill history, programs, outages and help' },
    links: [
      { label: 'App Store', href: 'https://apps.apple.com/us/app/portland-general-electric/id1475828837' },
      { label: 'Google Play', href: 'https://play.google.com/store/apps/details?id=com.portlandgeneral.csapp&hl=en_CA' },
    ],
    blocks: [
      {
        title: 'The brief',
        points: [
          'Modernize PGE’s native iOS and Android apps.',
          'Establish a scalable mobile design system and reusable pattern library.',
        ],
      },
      {
        title: 'My role',
        points: [
          'Owned key UX/UI deliverables from first design to launch: login, dashboard, outages and outage map, payment plan, billing and energy use.',
          'Led research and stakeholder interviews to uncover customer needs and define requirements.',
          'Drove PGE’s first mobile Figma design system, with components, variables, animations and documentation.',
          'Applied WCAG 2.2 Level AA accessibility principles.',
        ],
      },
      {
        title: 'A calm way in',
        text: 'The entry experience sets a calm first impression with a mountain illustration that reflects PGE’s Pacific Northwest service area. Sign-in supports email, quick login and Face ID.',
        pictures: [{ file: '03-login-and-intercept-screens', alt: 'Site maintenance, sign-in, welcome and contact review screens' }],
      },
      {
        title: 'One home screen for what matters',
        text: 'The dashboard brings together the current bill, energy use and quick actions. During an outage, a status card shows the estimated restoration time and crew progress.',
        pictures: [{ file: '04-dashboard', alt: 'Dashboard screens with current bill, energy use and account switching' }],
      },
      {
        title: 'When the power goes out',
        text: 'A simple power line illustration communicates service status at a glance. The map shows nearby outages, their cause and the estimated restoration time, with Report Outage always in reach.',
        pictures: [
          { file: '05-outage-single-and-multi-account-corrected', alt: 'Outage screens for single and multi-account customers' },
          { file: '06-outage-map-and-information', alt: 'Outage map, outage detail cards and information panels' },
        ],
      },
      {
        title: 'Bills in plain language',
        text: 'Bill Compare translates changes in charges into plain language, tying them to factors such as weather and usage. Energy Use shows cost by day or month, with peak periods marked by color.',
        pictures: [
          { file: '09-billing-and-pay-bill', alt: 'Billing tabs and pay bill screens' },
          { file: '10-energy-use', alt: 'Energy use charts and home energy analysis' },
        ],
      },
      {
        title: 'Dark mode',
        text: 'A low-light theme that reduces glare while keeping the same layouts and components. Colors were adapted to meet WCAG 2.2 Level AA contrast.',
        pictures: [{ file: '12-dark-mode', alt: 'App screens in dark mode' }],
      },
      {
        title: 'The system behind it',
        text: 'Reusable, documented building blocks keep every screen consistent and speed up design and development.',
        pictures: [
          { file: '17-components-action-cards', alt: 'Action card components and usage notes' },
          { file: '11-all-screens-overview', alt: 'Overview of all app screens with prototype links in Figma' },
        ],
      },
      {
        title: 'Impact',
        points: [
          'A successful launch that received positive feedback from testing users and stakeholders.',
          'A reusable mobile design foundation that streamlines future design and development.',
        ],
      },
    ],
  },
  {
    id: 'shop-map',
    folder: 'shop-map',
    name: 'Shop Map',
    client: 'Norfolk Southern',
    headline: 'From whiteboard to live map',
    short:
      'Locomotive shops ran on hand-drawn whiteboards. As UX lead, I designed 24 shop layouts and brought them into one interactive map.',
    facts: ['UX lead', '24 shop layouts', 'Enterprise web app'],
    meta: [
      ['Client', 'Norfolk Southern'],
      ['Platform', 'Web app'],
      ['Team', '1 UX manager, 1 UX lead, 7 developers, 1 OCM, 2 QA, 1 product owner, 1 scrum master'],
      ['Tools', 'Adobe XD, Figma, Illustrator, SAP, Angular, Jira'],
    ],
    intro:
      'A first-of-its-kind digital experience within Norfolk Southern’s SP&E application, designed to modernize how locomotive shop teams visualize and manage daily operations.',
    cover: { file: '01-hero', alt: 'Shop Map screens on a desktop' },
    blocks: [
      {
        title: 'Two versions of the truth',
        text: 'Crews tracked locomotives on wall-sized, hand-drawn whiteboards. The digital tool, Shop Grid, showed the same shop as rows and columns of cells. Neither matched the other, and only the whiteboard looked like the real place.',
        compare: true,
        pictures: [
          { file: '04-whiteboard-map', alt: 'Hand-drawn whiteboard map on a shop wall', note: 'The whiteboard' },
          { file: '03-legacy-shop-grid', alt: 'Legacy Shop Grid with areas, tracks and spots marked', note: 'The legacy Shop Grid' },
        ],
      },
      {
        title: 'Drawing the real shop',
        text: 'Chattanooga was the pilot. After several iterations its physical layout became a structured digital map: buildings, track geometry, individual locomotive spots and operational zones. Every spot is a real, selectable object tied to its value in SAP.',
        pictures: [{ file: '07-chattanooga-map', alt: 'Digital track map of the Chattanooga shop' }],
      },
      {
        title: 'A locomotive in one small card',
        text: 'Each card shows the unit number, maintenance status by color, direction and service code. Linked cards form a consist, with the lead unit marked.',
        pictures: [{ file: '09-locomotive-and-consist-cards', alt: 'Locomotive card and consist card with numbered parts' }],
      },
      {
        title: 'The whole shop on one screen',
        text: 'The map, the queue and the shop’s capacity sit together. Map View jumps straight to an area, so nobody has to pan and zoom to find it.',
        pictures: [
          { file: '10-shop-map-main-view', alt: 'Full Shop Map with locomotives in place and a queue below' },
          { file: '11-queue-capacity-and-map-view', alt: 'Queue, shop capacity and map view menus' },
        ],
      },
      {
        title: 'Move it like you would on the board',
        text: 'Drag a locomotive to a free spot and the map and queue update. Adding, removing and building consists follow the same pattern: pick a spot, act, confirm.',
        pictures: [
          { file: '15-move-locomotive', alt: 'Dragging a locomotive to another spot' },
          { file: '12-add-locomotive', alt: 'Adding a locomotive in five numbered steps' },
          { file: '17-assign-consist', alt: 'Assigning locomotives to a consist' },
          { file: '22-track-maintenance', alt: 'Setting track spots out of service' },
        ],
      },
    ],
  },
  {
    id: 'spe',
    folder: 'spe-locomotive-app',
    name: 'SP&E locomotive app',
    client: 'Norfolk Southern',
    headline: 'Every locomotive, inside out',
    short:
      'Shop teams were working in an outdated system. I led UX on the desktop app that replaces it, from check-in to repair to work history.',
    facts: ['UX lead, desktop', 'Enterprise web app', 'Tested on site'],
    meta: [
      ['Client', 'Norfolk Southern'],
      ['Platform', 'Enterprise desktop web app'],
      ['Team', '2 UX, 7 developers, 1 OCM, 2 QA, 1 product owner, 1 scrum master'],
      ['Tools', 'Adobe XD, Figma, Illustrator, SAP, Angular, Jira'],
    ],
    intro:
      'SP&E is a modern desktop application for locomotive maintenance and management. It helps shop managers and craft teams run their shops efficiently and accurately.',
    cover: { file: '01-hero', alt: 'SP&E screens on a desktop' },
    blocks: [
      {
        title: 'The challenge',
        text: 'The existing experience made it difficult to navigate information, understand locomotive status and manage maintenance. It also failed to match how people pictured their own shop.',
        pictures: [{ file: '04-legacy-dashboard', alt: 'Legacy text menu for work orders', note: 'Where it started' }],
      },
      {
        title: 'A clearer starting point',
        text: 'For shop managers, the number of units matters most, so numbers became the top-level information. Navigation, cards and pages follow the order people actually work in.',
        pictures: [{ file: '06-dashboard-redesign', alt: 'Redesigned dashboard with unit counts and a work center chart' }],
      },
      {
        title: 'Point at the problem',
        text: 'To verify a repair, users select the area on a drawing of the locomotive, then the component. Equipment details and maintenance records stay in the same view.',
        pictures: [{ file: '07-verify-repair-location', alt: 'Choosing a repair area on a locomotive drawing' }],
      },
      {
        title: 'Look up, not search',
        text: 'Shop personnel say “look up”, so the interface does too. They work on one locomotive at a time, and the page is built around that.',
        compare: true,
        pictures: [
          { file: '09-lookup-details-before', alt: 'Legacy outstanding work orders screen', note: 'Before' },
          { file: '10-lookup-details-after', alt: 'Redesigned locomotive details and outstanding work orders', note: 'After' },
        ],
      },
      {
        title: 'History without the endless scroll',
        text: 'Long scrolls were one of the main pain points. Work history now opens one row at a time, and related details sit in tabs.',
        compare: true,
        pictures: [
          { file: '15-work-history-before', alt: 'Legacy work history report', note: 'Before' },
          { file: '16-work-history-after', alt: 'Redesigned work history with servicing work orders', note: 'After' },
        ],
      },
      {
        title: 'Checking in a train',
        text: 'Teams can check in one locomotive or several, each with its own reason code, and see at once that it worked.',
        pictures: [
          { file: '21-inbound-units-selected', alt: 'Check-in window with units and reason codes selected' },
          { file: '22-inbound-success', alt: 'Check-in success message' },
        ],
      },
      {
        title: 'Tested where the work happens',
        text: 'I took part in on-site research and validation sessions at locomotive shops in Birmingham and at Norfolk Southern’s headquarters in Atlanta.',
        pictures: [{ file: '23-on-site-testing', alt: 'A shop employee in a hard hat trying the application at a desk' }],
      },
    ],
  },
  {
    id: 'chat',
    folder: 'ai-chat-booking',
    name: 'AI chat booking',
    client: 'HCLTech, internal proof of concept',
    headline: 'Book a stay by talking',
    short:
      'A proof of concept that lets guests find a resort, pick a room and confirm the booking in one conversation with an AI assistant.',
    facts: ['AI-assisted UX', 'Proof of concept', 'Web app'],
    meta: [
      ['Client', 'HCLTech, internal proof of concept'],
      ['Platform', 'Web app'],
      ['Team', '1 senior UX designer, 1 UX designer'],
      ['Tools', 'Figma'],
    ],
    intro:
      'I helped design a proof of concept exploring how an AI-powered chatbot could help people search for resorts, personalize their stay and complete a booking, while keeping the platform’s brand and familiar booking flow.',
    cover: { file: '02-start', alt: 'Home page with the chat assistant' },
    blocks: [
      {
        title: 'The challenge',
        points: [
          'Show how AI chat could support booking decisions without disrupting the established experience or visual identity.',
          'Do it on a tight timeline, with limited room for research and iteration.',
        ],
      },
      {
        title: 'My role',
        text: 'I contributed from research through high-fidelity prototyping: studying competing booking sites and AI chatbot patterns, joining whiteboard sessions, and turning the findings into flows and Figma designs.',
      },
      {
        title: 'The chat leads, the page follows',
        text: 'The conversation stays on the left. On the right, the familiar booking pages respond to each answer.',
        pictures: [
          { file: '03-select-resort', alt: 'Chat beside a filtered resort list' },
          { file: '04-view-resort', alt: 'Resort details with photos' },
          { file: '05-select-dates', alt: 'Calendar with nightly prices' },
          { file: '07-select-room', alt: 'Room options' },
        ],
      },
      {
        title: 'A clear ending',
        text: 'The selected options come together in one summary, followed by a confirmation.',
        pictures: [
          { file: '09-complete-booking', alt: 'Booking summary and cancellation policy' },
          { file: '10-booking-confirmed', alt: 'Booking confirmation' },
        ],
      },
      {
        title: 'Result',
        text: 'The designs received positive UX feedback from the Sales team and the North America XD VP.',
      },
    ],
  },
  {
    id: 'apollo',
    folder: 'apollo-music-store',
    name: 'Apollo Music Store',
    client: 'Steve’s Music Store, proof of concept',
    headline: 'Tuned for musicians',
    short:
      'A solo proof of concept for an iOS instrument shop, shaped by 78 survey responses, five interviews and two rounds of testing.',
    facts: ['iOS', 'Research to prototype', 'Solo project'],
    meta: [
      ['Client', 'Steve’s Music Store (proof of concept for an RFP)'],
      ['Platform', 'iOS'],
      ['Team', 'Free solo'],
      ['Tools', 'Adobe XD, Photoshop, After Effects'],
    ],
    intro:
      'A native iOS shopping app concept for Steve’s Music Store. I led the UX process from research and competitive analysis through prototyping and usability testing.',
    cover: { file: '01-hero', alt: 'Six Apollo app screens' },
    links: [{ label: 'Watch the demo video', href: 'https://www.youtube.com/watch?v=FbO9Egki03c' }],
    blocks: [
      {
        title: 'What the competition missed',
        text: 'Of the competitors I studied, only Long & McQuade had an app. It mimicked the mobile website, and people found its navigation and filters painful to use.',
        pictures: [{ file: '06-competitor-app-screens', alt: 'Four Long & McQuade app screens' }],
      },
      {
        title: 'What musicians care about',
        text: 'I interviewed five people and collected 78 survey responses in two surveys. In the second, with 33 people, more than half said instrument details matter most when buying online.',
        pictures: [
          {
            file: '09-survey-most-important-factor',
            alt: 'Pie chart: instrument details 54.5%, cost 24.2%, professional look 12.1%, shipping 6.1%, easy checkout 3.0%',
          },
        ],
      },
      {
        title: 'Meet Taylor',
        text: 'A persona and journey map kept the design honest: what does she expect, and where does she get stuck?',
        pictures: [
          { file: '11-persona-corrected', alt: 'Persona of Taylor Hammett, a lead vocalist aged 27' },
          { file: '12-journey-map-corrected', alt: 'Taylor’s journey from considering to double checking' },
        ],
      },
      {
        title: 'From task flow to test',
        text: 'Five participants tried six tasks on a mid-fidelity prototype while thinking aloud. Three findings led to three changes.',
        pictures: [
          { file: '13-task-flow', alt: 'Task flow from home screen to placing an order' },
          { file: '14-usability-test-findings', alt: 'Three usability findings with before and after screens' },
        ],
      },
      {
        title: 'Finding its voice',
        text: 'Modern, simple, creative, friendly and familiar: these words shaped the mood board, palette, typography and logo.',
        pictures: [{ file: '15-mood-board', alt: 'Black, white and red mood board' }],
      },
      {
        title: 'Did it work?',
        text: 'Three participants compared the finished design with other apps. They found it familiar, easy to navigate and clean.',
      },
    ],
  },
]

// Word for word. Each one is a complete, unbroken part of the published quote.
export const QUOTES = [
  // Word for word, as Alican sent them.
  // key: the words shown large. marks: more words worth skimming to. Both exactly as in the text.
  {
    text: '...Alican is an excellent UX practitioner who consistently demonstrates a strong foundation in user experience principles and a genuine commitment to supporting his clients’ digital experience efforts. I was particularly impressed by Alican’s willingness to learn and grow, as well as his positive attitude and dedication to our team’s goals. His contributions helped ensure our clients’ projects met both user needs and business objectives...',
    key: 'excellent UX practitioner',
    marks: ['willingness to learn and grow', 'met both user needs and business objectives'],
    name: 'Scott Miller',
    role: 'Associate Vice President, XD North America @HCLTech USA',
  },
  {
    text: '...Beyond being a great teammate, he became someone I could always rely on the onshore team whether it was handling work, brainstorming ideas, or simply bringing positive energy to the team every single day. What makes him truly special is not just his skills or dedication, but the kind of person he is. He is the one who is always supportive, kind-hearted, approachable, and always willing to help others without hesitation....',
    key: 'great teammate',
    marks: ['positive energy', 'always willing to help others'],
    name: 'Ramu Yadav',
    role: 'Lead Consultant, Design System Architect @HCLTech India',
  },
  {
    text: '...Alican is creative, reliable, and easy to work with. He communicates clearly, takes feedback positively, and always focuses on delivering designs that meet both user needs and business goals. His ability to combine aesthetics with practical UX thinking makes him a valuable designer for any product or team...',
    key: 'easy to work with',
    marks: ['communicates clearly', 'combine aesthetics with practical UX thinking'],
    name: 'Faisal Ali',
    role: 'Senior UX/UI Designer @HCLTech USA',
  },
  {
    text: 'Alican has great communication skills. He keeps the team informed at all times. He is quick on his feet, learns new techniques quickly and concisely executes them. Overall, it was a pleasure to work with him on the same project. He is a great team player to have on any design team.',
    key: 'quick on his feet',
    marks: ['great communication skills', 'great team player'],
    name: 'Emre C. Aydin',
    role: 'Frontend Developer @Bam Digital',
  },
  {
    text: 'My experience working with Alican at Contraverse has been absolutely incredible. He’s easily in the top 1% of graduates from George Brown College, and his quality of work is outstanding. Not only does he go above and beyond, but his overall mindset and attitude toward his work is excellent. He’ll always make extra effort to push through to make sure his work meets a high standard. Any one who gets to work with Alican is very lucky.',
    key: 'top 1%',
    marks: ['quality of work is outstanding', 'above and beyond'],
    name: 'Josh Gonsalves',
    role: 'Co-Founder & CEO @Contraverse',
  },
  {
    text: 'I worked with Alican on a recent design research project, he is a very good researcher and has a very good understanding of user experience. He works hard and delivers on-time!',
    key: 'delivers on-time!',
    marks: ['very good researcher', 'very good understanding of user experience'],
    name: 'Nastaran Dadashi',
    role: 'Professor & Research Coordinator @George Brown College',
  },
]

/** From "I Worked For" on Alican's Webflow site. The logos are white copies in public/work/clients. */
export const CLIENT_LOGOS = [
  { name: 'HCLTech', logo: 'hcltech', url: 'https://www.hcltech.com/' },
  { name: 'Gap Inc.', logo: 'gap-inc', url: 'https://www.gapinc.com/en-us/' },
  { name: 'Portland General Electric', logo: 'portland-general-electric', url: 'https://portlandgeneral.com/' },
  { name: 'Norfolk Southern', logo: 'norfolk-southern', url: 'https://www.norfolksouthern.com/' },
  { name: 'apoBank', logo: 'apobank', url: 'https://www.apobank.de/' },
  { name: 'George Brown College, Research & Innovation', logo: 'george-brown-college', url: 'https://www.georgebrown.ca/partnerships/research-and-innovation' },
]

export const LINKEDIN = 'https://www.linkedin.com/in/jon-tasdemir-469906121/'

export const pictureUrl = (folder: string, file: string, large = false) =>
  `${import.meta.env.BASE_URL}work/${folder}/${file}${large ? '-large' : ''}.webp`
