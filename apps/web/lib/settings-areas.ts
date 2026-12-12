/** Settings are grouped by what a person is trying to do, not by how the data is stored. */
export const SETTINGS_CATEGORIES = [
  { slug: "academics", title: "Classes and subjects", description: "Academic years, classes, sections and subjects.", sections: ["years", "classes", "subjects"] },
  { slug: "team", title: "Team", description: "Invite staff and assign teachers to classes.", sections: ["staff", "teaching"] },
  { slug: "branding", title: "School profile", description: "Logo, letterhead and the public admission form.", sections: ["branding", "public-form"] },
  { slug: "rules", title: "Rules and grading", description: "Attendance, fee and result rules, and grading schemes.", sections: ["rules", "grading"] },
] as const;

export type SettingsSlug = (typeof SETTINGS_CATEGORIES)[number]["slug"];
export const findCategory = (slug: string) => SETTINGS_CATEGORIES.find((c) => c.slug === slug);
