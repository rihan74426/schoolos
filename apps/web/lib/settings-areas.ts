/** Settings are grouped by what a person is trying to do, not by how the data is stored. */
export const SETTINGS_CATEGORIES = [
  { slug: "academics", title: "Classes and subjects", description: "Academic years, classes, sections and subjects.", sections: ["years", "classes", "subjects"] },
  { slug: "team", title: "Team", description: "Invite staff and assign teachers to classes.", sections: ["staff", "teaching"] },
  { slug: "branding", title: "School profile", description: "Logo, letterhead and the public admission form.", sections: ["branding", "public-form"] },
  { slug: "rules", title: "Rules and grading", description: "Attendance, fee and result rules, and grading schemes.", sections: ["rules", "grading"] },
] as const;

export type SettingsSlug = (typeof SETTINGS_CATEGORIES)[number]["slug"];
export const findCategory = (slug: string) => SETTINGS_CATEGORIES.find((c) => c.slug === slug);

/**
 * Old links looked like /admin/settings#classes, from before Settings was split into pages.
 * Maps a known section id to its new page. Anything else returns null, so a hash can never send someone elsewhere.
 */
export function settingsLinkFor(hash: string): string | null {
  const id = hash.replace(/^#/, "");
  const cat = SETTINGS_CATEGORIES.find((c) => (c.sections as readonly string[]).includes(id));
  return cat ? `/admin/settings/${cat.slug}#${id}` : null;
}
