export const labelKey = (value: string) => value.trim().normalize("NFC").toLocaleLowerCase("es");

export function canonicalTags(tags: string[], known: string[], preferred: string[] = []) {
  const names = new Map<string, string>();
  for (const tag of [...preferred, ...known]) {
    const key = labelKey(tag);
    if (!names.has(key)) names.set(key, tag);
  }
  const result = new Map<string, string>();
  for (const tag of tags) {
    const key = labelKey(tag);
    if (key && !result.has(key)) result.set(key, names.get(key) ?? tag.trim());
  }
  return [...result.values()];
}
