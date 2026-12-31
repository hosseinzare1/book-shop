# ADR-0021: Redesign the website with colour blocks and serve the covers ourselves

- **Status:** Accepted
- **Date:** 2026-12-31
- **Phase:** 8d

## Context

The website worked but looked plain: one pale teal, one font, the same bordered card everywhere. Book covers came straight from Open Library, which redirects each one twice and needs 1.4 to 5.2 seconds (measured), so visitors first saw a page of grey boxes. The report screenshots and the demo video still have to be made. The plan is in [ui-redesign-plan.md](../ui-redesign-plan.md).

## Decision

- **Look:** a light neutral page with large rounded blocks in cobalt, coral, yellow, mint and lilac. Each category has its own icon and colour (`features/catalog/category-style.ts`). Light theme only. All colours are variables in `apps/web/src/app/globals.css`, and text keeps a contrast of at least 4.5.
- **Full pages:** the first screen of the home page is a grid of blocks with real books, prices and all categories. Below it come shelves, one book in full, and books by category. The catalog and the book page use the space the same way.
- **Fonts:** Estedad in a heavy weight for headings, Vazirmatn for everything else. Both are self-hosted.
- **Same foundation:** Next.js, Tailwind and our copies of the shadcn/ui components stay. No new component library. Rows of books use CSS scrolling instead of a carousel package.
- **Covers:** the web app serves `/covers/<number>-<M|L>.jpg`. It downloads a cover from Open Library once and keeps it in `.next/cache/covers` (a volume in Compose, an `emptyDir` on Kubernetes). `make warm-covers` downloads all of them in advance.
- **Drawn cover:** under every picture lies a coloured cover with the title, made with CSS. It shows while the picture loads and stays if there is none.

The cover route accepts only a cover number and a size, follows redirects only to `openlibrary.org` and `archive.org` over HTTPS, takes only JPEG files up to 2 MB, and keeps at most 2,000 files.

## Alternatives considered

| Option | Why not chosen |
|---|---|
| **Next.js image optimization** | It refuses hosts whose address is in a private range, which is how some VPNs and proxies answer (seen on the lead's laptop). The setting that allows them turns off its protection against requests to internal addresses. Large covers are only about 50 KB, so resizing gains little. |
| **Covers in the repository or in MongoDB** | The repository is public and the pictures are not ours to publish. |
| **Cream paper, one blue accent and Naskh headings** (the first version of this redesign) | Built and shown to the lead, who found it old and empty. A print look with much white space does not suit a shop. |
| **Another component library** | A rewrite of working, tested pages for a look that colours, fonts and layout already give. |
| **Dark theme** | Every page and status colour would need a second check. Future improvement. |

## Consequences

- After the first download a cover takes about 20 ms, and the visitor's browser no longer calls Open Library.
- The first visitor of a cover still waits if `make warm-covers` was not run. The drawn cover fills that time.
- With several web replicas each one keeps its own covers. We run one ([ADR-0016](0016-web-foundation-and-bff.md)).
- On Kubernetes the covers are downloaded again when the pod is replaced.
- New pages take colours from the variables, never fixed colours, and titles that may be English use `dir="auto"` with `text-page-start`.
