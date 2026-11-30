import type { AlbumCustomization, Media } from "./types.js";
import { labelKey as albumNameKey } from "./media-labels.js";
export { albumNameKey };
export function albumTitle(
  album: string,
  preferences: AlbumCustomization[] = [],
) {
  return preferences.find((entry) => entry.album === album)?.title || album;
}
export function albumKey(name: string, preferences: AlbumCustomization[] = [], known: string[] = []) {
  const trimmed = name.trim();
  if (known.includes(trimmed) || preferences.some((entry) => entry.album === trimmed)) return trimmed;
  return (
    preferences.find(
      (entry) => albumNameKey(entry.title) === albumNameKey(trimmed),
    )?.album || known.find((entry) => albumNameKey(entry) === albumNameKey(trimmed)) || trimmed
  );
}
export function albumCover(
  album: string,
  items: Media[],
  preferences: AlbumCustomization[] = [],
) {
  const photos = items.filter(
    (item) => item.album === album && item.kind === "photo",
  );
  const chosen = preferences.find((entry) => entry.album === album)?.coverId;
  return photos.find((photo) => photo.id === chosen) || photos[0];
}
