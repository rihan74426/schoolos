export type LandingLang = "en" | "bn";

type Copy = {
  badge: string; title: string; lead: string; ctaPrimary: string; ctaSecondary: string; signIn: string; openApp: string; rolesLink: string;
  painTitle: string; pains: Array<[string, string]>;
  howTitle: string; howLead: string; steps: Array<[string, string, string]>;
  flowTitle: string; flowLead: string; flow: string[]; roles: Array<[string, string]>;
  trustTitle: string; trust: Array<[string, string]>;
  visionTitle: string; visionLead: string; stages: Array<{ tag: string; title: string; text: string; state: string }>; visionRule: string;
  ctaTitle: string; ctaText: string; ctaButton: string; pilotNote: string;
};

export const landingCopy: Record<LandingLang, Copy> = {
  en: {
    badge: "Pilot stage · built for Bangladeshi schools and madrasas",
    title: "Run your whole school from one calm place.",
    lead: "Attendance, fees, exams and parent messages in one system. Your rules, your records, and nothing is changed without a trace.",
    ctaPrimary: "See how it works", ctaSecondary: "Run a pilot at your school", signIn: "Sign in", openApp: "Open dashboard", rolesLink: "Who can do what",
    painTitle: "What goes wrong with paper and scattered tools",
    pains: [
      ["Records get lost or quietly changed", "Registers fade, marks are overwritten, and nobody can say who changed what."],
      ["Parents hear too late", "A child is absent or a fee is due, and the family finds out days later."],
      ["Every school is different", "Grading, late fees and attendance rules vary. Software that forces one way fails."],
    ],
    howTitle: "How it works", howLead: "Four steps, from first login to a parent's phone.",
    steps: [
      ["1", "Set up your rules", "Grading scheme, attendance, fees and calendar are entered once as your school's own rules. Nothing is hardcoded."],
      ["2", "Bring in people", "Invite staff with the right role. Enrol students and guardians one by one or from a CSV file."],
      ["3", "Do the daily work", "Teachers tap attendance. Accounts issue invoices and receipts. Exams go from marks to approved results and printable report cards."],
      ["4", "Parents stay informed", "Guardians who opted in get SMS alerts and see only their own child in a read-only portal."],
    ],
    flowTitle: "One school, every role", flowLead: "Each person sees only what their job needs.",
    flow: ["Teacher takes attendance", "School checks and approves", "Guardian gets an SMS"],
    roles: [["Owner and principal", "Set rules, approve and publish"], ["Coordinator", "Timetable, syllabus, exams"], ["Teacher", "Attendance and marks for assigned classes only"], ["Accounts", "Fees, receipts, arrears"], ["Guardian", "Own child, read-only"]],
    trustTitle: "Built so a school can trust it",
    trust: [
      ["Schools are walled off", "Every record belongs to one school. One school can never open another's data."],
      ["Nothing changes silently", "Published results, payments and attendance change only through a recorded correction with a reason."],
      ["Parents opt in", "SMS goes only to guardians who agreed. Each school uses its own SMS provider."],
      ["Real children's data waits", "Pilots start on synthetic data. Real records only after a privacy and legal review."],
    ],
    visionTitle: "Where this is going",
    visionLead: "One school first. A connected network of institutions and teachers only when each step is proven.",
    stages: [
      { tag: "Now", title: "One school, run well", text: "A single institution completes a full term on SchoolOS without lost records or leaks.", state: "In pilot" },
      { tag: "Next", title: "Clusters of schools", text: "Nearby schools and madrasas opt in to share things they choose to share, such as question banks and teaching material.", state: "Roadmap, not available yet" },
      { tag: "Later", title: "A national network", text: "Teachers keep a professional profile that is theirs, and schools find, hire and learn from each other across the country.", state: "Roadmap, not available yet" },
    ],
    visionRule: "Rule for every stage: student records never leave their school. Only what a school or teacher deliberately chooses to publish is ever shared.",
    ctaTitle: "Start with one school", ctaText: "A pilot takes one institution, a small staff group and synthetic data. You decide when real data begins.", ctaButton: "Talk about a pilot",
    pilotNote: "SchoolOS is in pilot. Features marked roadmap are plans, not promises of a date.",
  },
  bn: {
    badge: "পাইলট পর্যায় · বাংলাদেশের স্কুল ও মাদ্রাসার জন্য তৈরি",
    title: "পুরো প্রতিষ্ঠান চলুক এক জায়গা থেকে, নিশ্চিন্তে।",
    lead: "উপস্থিতি, ফি, পরীক্ষা আর অভিভাবকদের বার্তা, সবই এক সিস্টেমে। নিয়ম আপনার, তথ্য আপনার, আর কোনো পরিবর্তন প্রমাণ ছাড়া হয় না।",
    ctaPrimary: "কীভাবে কাজ করে দেখুন", ctaSecondary: "আপনার প্রতিষ্ঠানে পাইলট চালান", signIn: "সাইন ইন", openApp: "ড্যাশবোর্ড খুলুন", rolesLink: "কে কী করতে পারে",
    painTitle: "খাতা আর ছড়ানো টুলে যা সমস্যা হয়",
    pains: [
      ["তথ্য হারায় বা চুপচাপ বদলে যায়", "খাতা নষ্ট হয়, নম্বর কাটাকুটি হয়, কে কী বদলেছে কেউ বলতে পারে না।"],
      ["অভিভাবক জানেন দেরিতে", "শিক্ষার্থী অনুপস্থিত বা ফি বাকি, অথচ পরিবার জানে কয়েক দিন পরে।"],
      ["প্রতিটি প্রতিষ্ঠান আলাদা", "গ্রেডিং, বিলম্ব ফি ও উপস্থিতির নিয়ম ভিন্ন। এক নিয়ম চাপানো সফটওয়্যার কাজ করে না।"],
    ],
    howTitle: "কীভাবে কাজ করে", howLead: "প্রথম লগইন থেকে অভিভাবকের ফোন পর্যন্ত চারটি ধাপ।",
    steps: [
      ["১", "নিজের নিয়ম ঠিক করুন", "গ্রেডিং, উপস্থিতি, ফি ও ক্যালেন্ডার একবার আপনার প্রতিষ্ঠানের নিয়ম হিসেবে দিন। কিছুই আগে থেকে বাঁধা নয়।"],
      ["২", "মানুষ যুক্ত করুন", "সঠিক ভূমিকা দিয়ে শিক্ষক-কর্মী আমন্ত্রণ জানান। শিক্ষার্থী ও অভিভাবক একে একে বা CSV ফাইল থেকে নথিভুক্ত করুন।"],
      ["৩", "প্রতিদিনের কাজ করুন", "শিক্ষক ট্যাপ করে উপস্থিতি নেন। হিসাব শাখা ইনভয়েস ও রসিদ দেয়। পরীক্ষার নম্বর থেকে অনুমোদিত ফল ও ছাপার উপযোগী রিপোর্ট কার্ড হয়।"],
      ["৪", "অভিভাবক থাকেন জানা অবস্থায়", "যে অভিভাবক সম্মতি দিয়েছেন তিনি SMS পান এবং শুধু নিজের সন্তানের তথ্য দেখতে পারেন।"],
    ],
    flowTitle: "এক প্রতিষ্ঠান, সব ভূমিকা", flowLead: "প্রত্যেকে শুধু নিজের কাজের তথ্য দেখেন।",
    flow: ["শিক্ষক উপস্থিতি নেন", "প্রতিষ্ঠান যাচাই ও অনুমোদন করে", "অভিভাবক SMS পান"],
    roles: [["মালিক ও অধ্যক্ষ", "নিয়ম ঠিক করা, অনুমোদন ও প্রকাশ"], ["সমন্বয়কারী", "রুটিন, সিলেবাস, পরীক্ষা"], ["শিক্ষক", "শুধু নিজের ক্লাসের উপস্থিতি ও নম্বর"], ["হিসাব শাখা", "ফি, রসিদ, বকেয়া"], ["অভিভাবক", "শুধু নিজের সন্তান, দেখার অধিকার"]],
    trustTitle: "যাতে প্রতিষ্ঠান ভরসা করতে পারে",
    trust: [
      ["প্রতিষ্ঠান আলাদা দেয়ালে", "প্রতিটি তথ্য একটি প্রতিষ্ঠানের। এক প্রতিষ্ঠান কখনো অন্যের তথ্য খুলতে পারে না।"],
      ["কিছুই চুপচাপ বদলায় না", "প্রকাশিত ফল, পেমেন্ট ও উপস্থিতি শুধু কারণসহ লিপিবদ্ধ সংশোধনে বদলায়।"],
      ["অভিভাবকের সম্মতি লাগে", "সম্মতি দেওয়া অভিভাবকদের কাছেই কেবল SMS যায়। প্রতিটি প্রতিষ্ঠান নিজের SMS প্রদানকারী ব্যবহার করে।"],
      ["শিশুদের আসল তথ্য পরে", "পাইলট শুরু হয় কাল্পনিক তথ্য দিয়ে। আসল তথ্য কেবল গোপনীয়তা ও আইনি পর্যালোচনার পরে।"],
    ],
    visionTitle: "আমরা কোথায় যেতে চাই",
    visionLead: "আগে একটি প্রতিষ্ঠান। প্রতিটি ধাপ প্রমাণিত হলে তবেই প্রতিষ্ঠান ও শিক্ষকদের সংযুক্ত নেটওয়ার্ক।",
    stages: [
      { tag: "এখন", title: "একটি প্রতিষ্ঠান, ভালোভাবে", text: "একটি প্রতিষ্ঠান হারানো তথ্য বা ফাঁস ছাড়াই পুরো একটি টার্ম SchoolOS-এ চালায়।", state: "পাইলটে আছে" },
      { tag: "পরে", title: "কাছাকাছি প্রতিষ্ঠানের গুচ্ছ", text: "আশপাশের স্কুল ও মাদ্রাসা নিজেদের ইচ্ছায় যা দিতে চায়, যেমন প্রশ্নব্যাংক ও শিক্ষা উপকরণ, তা ভাগ করে নেয়।", state: "পরিকল্পনা, এখনো চালু নয়" },
      { tag: "আরও পরে", title: "দেশজোড়া নেটওয়ার্ক", text: "শিক্ষকের থাকে নিজের পেশাগত প্রোফাইল। প্রতিষ্ঠানগুলো দেশজুড়ে একে অপরকে খুঁজে পায়, নিয়োগ দেয় ও শেখে।", state: "পরিকল্পনা, এখনো চালু নয়" },
    ],
    visionRule: "প্রতিটি ধাপের নিয়ম: শিক্ষার্থীর তথ্য কখনো নিজের প্রতিষ্ঠানের বাইরে যায় না। শুধু যা প্রতিষ্ঠান বা শিক্ষক ইচ্ছা করে প্রকাশ করে তাই ভাগ হয়।",
    ctaTitle: "শুরু হোক একটি প্রতিষ্ঠান দিয়ে", ctaText: "পাইলটে লাগে একটি প্রতিষ্ঠান, অল্প কিছু কর্মী ও কাল্পনিক তথ্য। আসল তথ্য কবে শুরু হবে তা আপনিই ঠিক করবেন।",
    ctaButton: "পাইলট নিয়ে কথা বলুন",
    pilotNote: "SchoolOS এখন পাইলট পর্যায়ে। “পরিকল্পনা” লেখা বিষয়গুলো সময়ের প্রতিশ্রুতি নয়।",
  },
};
