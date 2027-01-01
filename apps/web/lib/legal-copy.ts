/**
 * Public trust pages (English and Bangla, like the landing page). DRAFT wording: it describes what the software does today,
 * it has not been reviewed by a lawyer, and the PDPA review must finish before real student data is accepted.
 */
export type LegalLang = "en" | "bn";
export type LegalKey = "privacy" | "terms" | "data-protection" | "pilot";
export type LegalDoc = { title: string; intro: string; sections: Array<[string, string]> };

export const legalUi: Record<LegalLang, { draft: string; back: string; contact: string; noContact: string; footer: Record<LegalKey, string>; footerContact: string; footerNote: string }> = {
  en: {
    draft: "Draft. This text has not been reviewed by a lawyer yet. SchoolOS does not accept real student data until that review is finished.",
    back: "Back to the home page",
    contact: "Contact us",
    noContact: "A contact address will be published here before the pilot starts.",
    footer: { privacy: "Privacy", terms: "Terms", "data-protection": "Data protection", pilot: "Pilot" },
    footerContact: "Contact",
    footerNote: "SchoolOS is in pilot.",
  },
  bn: {
    draft: "খসড়া। এই লেখা এখনও আইনজীবী দিয়ে যাচাই করা হয়নি। সেই যাচাই শেষ না হওয়া পর্যন্ত স্কুলওএস বাস্তব শিক্ষার্থীর তথ্য নেয় না।",
    back: "প্রথম পাতায় ফিরুন",
    contact: "যোগাযোগ করুন",
    noContact: "পাইলট শুরুর আগে এখানে যোগাযোগের ঠিকানা দেওয়া হবে।",
    footer: { privacy: "গোপনীয়তা", terms: "শর্তাবলি", "data-protection": "তথ্য সুরক্ষা", pilot: "পাইলট" },
    footerContact: "যোগাযোগ",
    footerNote: "স্কুলওএস এখন পাইলট পর্যায়ে।",
  },
};

export const legalCopy: Record<LegalLang, Record<LegalKey, LegalDoc>> = {
  en: {
    privacy: {
      title: "Privacy",
      intro: "What SchoolOS stores, who can see it and how long the school controls it.",
      sections: [
        ["What is stored", "Each school keeps its own records: students, guardians, attendance, fees, exam results, notices and staff. Guardian phone numbers are used only for the messages the school sends."],
        ["Who can see it", "Only people the school has invited, and only what their role allows. A teacher sees the sections they teach. A guardian sees only their own child. One school can never see another school's data."],
        ["Text messages", "A guardian receives SMS alerts only after the school has recorded their consent. Messages go out through the school's own SMS account."],
        ["Secrets and files", "The school's SMS keys are stored encrypted and are never shown again. Uploaded files are private and served only to people allowed to see them."],
        ["Changes are recorded", "Attendance, fees, results and role changes are logged with who did it and when. Published results and payments are corrected by a recorded change, never silently."],
        ["Your choices", "A school can export its data and ask for a record to be corrected or removed. Ask the school first; the school decides what it keeps."],
      ],
    },
    terms: {
      title: "Terms of use",
      intro: "The basic rules for using SchoolOS during the pilot.",
      sections: [
        ["Pilot service", "SchoolOS is being piloted with a small number of schools. Features can change, and the service has no uptime promise yet."],
        ["The school is in charge", "The school decides who gets an account and is responsible for the accuracy of what it enters and for the messages it sends."],
        ["Acceptable use", "Use SchoolOS only for running the school. Do not share accounts, try to reach another school's data, or send messages to people who have not agreed to get them."],
        ["Data and ending the pilot", "The school owns its data. When a pilot ends the school can ask for an export before the data is removed."],
        ["Legal review", "These terms are a draft and will be replaced by reviewed terms before the pilot uses real student data."],
      ],
    },
    "data-protection": {
      title: "Data protection and guardian consent",
      intro: "How SchoolOS protects children's information, and how guardian consent works.",
      sections: [
        ["Separate schools", "Every record belongs to one school and every request is checked against it. Tests run on every change to prove that one school cannot read another's data."],
        ["Guardian consent", "SMS to a guardian is off until the school records consent for that guardian. The school can change it at any time on the student page."],
        ["Language of messages", "The school chooses the language of alerts, and can set English or Bangla for one guardian."],
        ["Real data only after review", "Until the data protection review is finished, SchoolOS is used with made-up demo data only."],
        ["Children's records", "Access is limited by role, every sensitive change is recorded, and exports are logged."],
        ["Questions or complaints", "Contact the school first. The SchoolOS team can be reached at the address below."],
      ],
    },
    pilot: {
      title: "Run a pilot at your school",
      intro: "SchoolOS helps a Bangladeshi school or madrasa take attendance, collect fees, run exams and message guardians from one place.",
      sections: [
        ["What the pilot is", "One school uses SchoolOS for a full cycle: set up, enrol students, attendance, fees, exams, results and guardian messages."],
        ["How it starts", "We first run the whole cycle on made-up data with you. Real student data comes only after the data protection review and your written agreement."],
        ["What we need from you", "A principal or owner, a list of classes and staff, your fee and grading rules, and a teacher and an accounts person willing to try it."],
        ["What you get", "Bangla, English and Arabic screens, SMS alerts to guardians who agreed, printable receipts, marksheets and admit cards with your logo."],
      ],
    },
  },
  bn: {
    privacy: {
      title: "গোপনীয়তা",
      intro: "স্কুলওএস কী জমা রাখে, কে দেখতে পায় এবং স্কুল কী নিয়ন্ত্রণ করে।",
      sections: [
        ["কী জমা থাকে", "প্রতিটি স্কুল নিজের তথ্য রাখে: শিক্ষার্থী, অভিভাবক, হাজিরা, ফি, পরীক্ষার ফল, নোটিশ ও কর্মী। অভিভাবকের ফোন নম্বর শুধু স্কুলের পাঠানো বার্তার জন্য ব্যবহার হয়।"],
        ["কে দেখতে পায়", "শুধু স্কুলের আমন্ত্রিত ব্যক্তিরা, এবং নিজের ভূমিকায় যতটুকু অনুমতি আছে ততটুকু। শিক্ষক শুধু নিজের শাখা দেখেন। অভিভাবক শুধু নিজের সন্তানকে দেখেন। এক স্কুল কখনও অন্য স্কুলের তথ্য দেখতে পায় না।"],
        ["এসএমএস", "স্কুল অভিভাবকের সম্মতি লিখে রাখার পরেই এসএমএস যায়। বার্তা যায় স্কুলের নিজের এসএমএস অ্যাকাউন্ট দিয়ে।"],
        ["গোপন চাবি ও ফাইল", "স্কুলের এসএমএস চাবি এনক্রিপ্ট করে রাখা হয় এবং আর দেখানো হয় না। আপলোড করা ফাইল ব্যক্তিগত; শুধু অনুমতিপ্রাপ্তরা দেখতে পান।"],
        ["পরিবর্তন লেখা থাকে", "হাজিরা, ফি, ফল ও ভূমিকার পরিবর্তন কে কখন করেছেন তা লেখা থাকে। প্রকাশিত ফল ও পেমেন্ট নীরবে বদলানো হয় না; লিখিত সংশোধনের মাধ্যমে ঠিক করা হয়।"],
        ["আপনার ইচ্ছা", "স্কুল নিজের তথ্য রপ্তানি করতে এবং কোনো তথ্য সংশোধন বা মুছতে বলতে পারে। আগে স্কুলকে জানান; কী রাখা হবে তা স্কুল ঠিক করে।"],
      ],
    },
    terms: {
      title: "ব্যবহারের শর্ত",
      intro: "পাইলটের সময় স্কুলওএস ব্যবহারের মূল নিয়ম।",
      sections: [
        ["পাইলট সেবা", "অল্প কয়েকটি স্কুলে স্কুলওএস পরীক্ষামূলকভাবে চলছে। সুবিধা বদলাতে পারে এবং এখনই সার্বক্ষণিক চালু থাকার প্রতিশ্রুতি নেই।"],
        ["স্কুলই দায়িত্বে", "কে অ্যাকাউন্ট পাবে তা স্কুল ঠিক করে। স্কুলের দেওয়া তথ্যের সঠিকতা এবং পাঠানো বার্তার দায় স্কুলের।"],
        ["সঠিক ব্যবহার", "শুধু স্কুল চালাতে ব্যবহার করুন। অ্যাকাউন্ট ভাগ করবেন না, অন্য স্কুলের তথ্য দেখার চেষ্টা করবেন না, এবং যাঁরা সম্মতি দেননি তাঁদের বার্তা পাঠাবেন না।"],
        ["তথ্য ও পাইলট শেষ", "তথ্য স্কুলের। পাইলট শেষে তথ্য মোছার আগে স্কুল রপ্তানি চাইতে পারে।"],
        ["আইনি যাচাই", "এই শর্ত খসড়া। বাস্তব শিক্ষার্থীর তথ্য ব্যবহারের আগে যাচাই করা শর্ত দেওয়া হবে।"],
      ],
    },
    "data-protection": {
      title: "তথ্য সুরক্ষা ও অভিভাবকের সম্মতি",
      intro: "স্কুলওএস শিশুদের তথ্য কীভাবে সুরক্ষিত রাখে এবং অভিভাবকের সম্মতি কীভাবে কাজ করে।",
      sections: [
        ["আলাদা স্কুল", "প্রতিটি তথ্য একটি স্কুলের এবং প্রতিটি অনুরোধ সেই স্কুলের সঙ্গে মিলিয়ে দেখা হয়। এক স্কুল অন্যের তথ্য পড়তে পারে না, তা প্রতিটি পরিবর্তনে পরীক্ষা করে দেখা হয়।"],
        ["অভিভাবকের সম্মতি", "স্কুল সম্মতি না লেখা পর্যন্ত অভিভাবককে এসএমএস যায় না। শিক্ষার্থীর পাতায় স্কুল যেকোনো সময় তা বদলাতে পারে।"],
        ["বার্তার ভাষা", "সতর্কবার্তার ভাষা স্কুল ঠিক করে, এবং একজন অভিভাবকের জন্য আলাদাভাবে ইংরেজি বা বাংলা দিতে পারে।"],
        ["যাচাইয়ের পরেই বাস্তব তথ্য", "তথ্য সুরক্ষা যাচাই শেষ না হওয়া পর্যন্ত স্কুলওএস শুধু বানানো ডেমো তথ্য দিয়ে চলে।"],
        ["শিশুদের তথ্য", "ভূমিকা অনুযায়ী প্রবেশাধিকার সীমিত, সংবেদনশীল পরিবর্তন লেখা থাকে এবং রপ্তানির হিসাব রাখা হয়।"],
        ["প্রশ্ন বা অভিযোগ", "আগে স্কুলের সঙ্গে কথা বলুন। স্কুলওএস দলকে নিচের ঠিকানায় পাওয়া যাবে।"],
      ],
    },
    pilot: {
      title: "আপনার স্কুলে পাইলট চালান",
      intro: "স্কুলওএস বাংলাদেশের স্কুল ও মাদরাসাকে এক জায়গা থেকে হাজিরা, ফি আদায়, পরীক্ষা ও অভিভাবকদের বার্তা চালাতে সাহায্য করে।",
      sections: [
        ["পাইলট কী", "একটি স্কুল পুরো চক্র চালায়: সেটআপ, ভর্তি, হাজিরা, ফি, পরীক্ষা, ফল ও অভিভাবকদের বার্তা।"],
        ["শুরু যেভাবে", "প্রথমে আপনাদের সঙ্গে বানানো তথ্য দিয়ে পুরো চক্র চালাই। বাস্তব শিক্ষার্থীর তথ্য আসে তথ্য সুরক্ষা যাচাই ও আপনাদের লিখিত সম্মতির পরে।"],
        ["আপনাদের কাছ থেকে যা লাগবে", "একজন অধ্যক্ষ বা মালিক, শ্রেণি ও কর্মীর তালিকা, ফি ও গ্রেডিংয়ের নিয়ম, এবং পরীক্ষা করতে রাজি একজন শিক্ষক ও একজন হিসাবরক্ষক।"],
        ["আপনারা যা পাবেন", "বাংলা, ইংরেজি ও আরবি পর্দা, সম্মতি দেওয়া অভিভাবকদের এসএমএস, এবং আপনার লোগোসহ ছাপার উপযোগী রসিদ, মার্কশিট ও প্রবেশপত্র।"],
      ],
    },
  },
};
