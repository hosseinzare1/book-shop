/** "M" is 180 pixels wide, enough for lists. "L" is up to 500, for cards and the book page. */
export type CoverSize = 'M' | 'L';

/** The file names that /covers/ serves. */
export const COVER_FILE = /^\d{1,12}-[ML]\.jpg$/;

/** Open Library covers come from our own server, which keeps a copy. Other addresses stay as they are. */
export function coverSrc(url: string, size: CoverSize): string {
  const id = /^https:\/\/covers\.openlibrary\.org\/b\/id\/(\d{1,12})-[SML]\.jpg$/.exec(url)?.[1];
  return id ? `/covers/${id}-${size}.jpg` : url;
}
