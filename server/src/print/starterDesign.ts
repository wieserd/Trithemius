/*
 * Trithemius is a free writing app created by Daniel Wieser and shared under MIT license
 * Get the latest version: https://github.com/wieserd/Trithemius
 *
 * Named after Johannes Trithemius (1462–1516), Benedictine abbot, Renaissance humanist,
 * and famed magus of hidden writing whose Steganographia and Polygraphia helped found modern cryptography.
 */

export function getStarterHtmlDesignTemplate(): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>{{title}}</title>
  <style>
    /*
     * Trithemius Custom Book Design Starter
     * Any settings from Publish Studio are injected automatically as CSS variables:
     *   --book-body-font, --book-heading-font, --book-font-size, --book-line-height,
     *   --book-text-color, --book-heading-color, --book-accent-color,
     *   --book-page-width, --book-page-height, --book-margin-inner, --book-margin-outer,
     *   --book-margin-top, --book-margin-bottom
     */
    body {
      font-family: var(--book-body-font, "Georgia", serif);
      color: var(--book-text-color, #1e1b18);
      font-size: var(--book-font-size, 11pt);
      line-height: var(--book-line-height, 1.35);
    }

    .book-title-page {
      page: titlepage;
      break-after: page;
      min-height: 82vh;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      padding: 12mm 0;
    }

    .book-title-page h1.book-title {
      font-family: var(--book-heading-font, "Helvetica Neue", sans-serif);
      color: var(--book-heading-color, #183552);
      border-bottom: 2px solid var(--book-accent-color, #2f5d8a);
      padding-bottom: 6mm;
      margin-bottom: 5mm;
    }

    .chapter-header {
      break-before: right;
      margin-bottom: 12mm;
    }

    .chapter-header h1 {
      font-family: var(--book-heading-font, "Helvetica Neue", sans-serif);
      color: var(--book-heading-color, #183552);
    }

    blockquote {
      border-left: 3px solid var(--book-accent-color, #2f5d8a);
      padding-left: 1em;
      font-style: italic;
    }
  </style>
</head>
<body>
  {{title_page}}
  {{copyright_page}}
  {{toc}}
  <main class="book-manuscript">
    {{body}}
    {{cast_list}}
    {{glossary}}
  </main>
</body>
</html>
`;
}
