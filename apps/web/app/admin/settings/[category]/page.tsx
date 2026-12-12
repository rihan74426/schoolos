import { SettingsCategory } from "../settings-category";

export const dynamic = "force-dynamic";

export default async function SettingsCategoryPage(props: { params: Promise<{ category: string }> }) {
  const { category } = await props.params;
  return <SettingsCategory category={category} />;
}
