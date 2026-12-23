/** Open Library serves each cover in several sizes: "…-L.jpg" is large, "…-M.jpg" is enough for a card. */
export function mediumCover(url: string | null): string | null {
  return url && url.replace(/^(https:\/\/covers\.openlibrary\.org\/.+)-L\.jpg$/, '$1-M.jpg');
}
