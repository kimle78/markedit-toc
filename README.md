# MarkEdit TOC

A left-sidebar table of contents for [MarkEdit](https://github.com/MarkEdit-app/MarkEdit) — not a floating panel. The editor genuinely shrinks to make room for the outline.

![MarkEdit TOC sidebar in side-by-side preview mode](./screenshot.png)

- Live outline of all headings (ATX `#` and Setext `===` / `---`)
- Click to jump
- Collapse/expand tree
- Resizable, persisted width
- Toggle on/off (⌃⌘O), persisted visibility
- Coexists with [MarkEdit-preview](https://github.com/MarkEdit-app/MarkEdit-preview) — works in edit, side-by-side, and preview-only modes

## Install

1. Download [`markedit-toc.js`](./markedit-toc.js).
2. Drop it into `~/Library/Containers/app.cyan.markedit/Data/Documents/scripts/`.
3. Quit and relaunch MarkEdit.

One-liner:

```sh
mkdir -p ~/Library/Containers/app.cyan.markedit/Data/Documents/scripts && \
  curl -L -o ~/Library/Containers/app.cyan.markedit/Data/Documents/scripts/markedit-toc.js \
  https://raw.githubusercontent.com/kimle78/markedit-toc/main/markedit-toc.js
```

Toggle from the **Extensions → Toggle Outline Sidebar** menu, or with **⌃⌘O**.

## Notes

- Requires MarkEdit's extension API (any recent version).
- Heading scan is regex-based on the document text (skips fenced code blocks), not the lezer syntax tree — avoids races with the incremental parser on long documents.
- Collapsed state is keyed per-heading (level + position + text). Renaming or moving a heading resets its collapsed state.
- The script wraps the editor's parent in a flex container and inserts the sidebar as a sibling. No `position: absolute`, no z-index hacks. The editor genuinely shrinks.

## License

MIT
