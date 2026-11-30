export type MediaKind = "photo" | "video" | "audio";
export interface Media {
  id: string;
  kind: MediaKind;
  title: string;
  date: string;
  album: string;
  tags: string[];
  favorite: boolean;
  artist: string;
  mime: string;
  size: number;
  createdAt: string;
  capturedAt?: string;
}
export interface Note {
  id: string;
  type: "quote" | "letter";
  title: string;
  body: string;
  author: string;
  date: string;
  favorite: boolean;
  createdAt: string;
}
export interface Settings {
  names: string;
  since: string;
  coverId?: string;
  featuredId?: string;
  title: string;
}
export interface Library {
  wishlist?: Wish[];
  places?: Place[];
  albums?: AlbumCustomization[];
  media: Media[];
  notes: Note[];
  settings: Settings;
  storage: { used: number; limit: number; maxFile: number; maxVideoFile?: number; available?: number; reserved?: number };
}
export type WishOwner = "ailu" | "tomy";
export interface Wish {
  id: string;
  photoId?: string;
  owner: WishOwner;
  title: string;
  link: string;
  description: string;
  purchased: boolean;
  mime: string;
  size: number;
  createdAt: string;
}
export interface AlbumCustomization {
  album: string;
  title: string;
  coverId: string | null;
}
export type PlaceCategory =
  | "cafe"
  | "restaurant"
  | "shopping"
  | "visit"
  | "important"
  | "park"
  | "culture"
  | "event"
  | "other";
export interface PlaceCandidate {
  name: string;
  address: string;
  lat: number;
  lng: number;
  approximate?: boolean;
  addressApproximate?: boolean;
}
export interface Place
  extends Omit<PlaceCandidate, "approximate" | "addressApproximate"> {
  id: string;
  category: PlaceCategory;
  rating?: number | null;
  photoId?: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
}
