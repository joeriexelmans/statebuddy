## Why

Execution traces in StateBuddy can become very long. I currently render the list of steps as a block, and each step is a flex row. Wanted to see if any improvements can be made.

## What

I created a benchmark that renders a vertical list that keeps growing as-fast-as-possible. `requestAnimationFrame` was used to update the React state with a new list item after every frame.

## How

Git snapshot of the benchmark code:

https://deemz.org/git/joeri/react-benchmark/src/commit/65446a290cfd2a4bb062b9aeaa16240a11ee1924

Five layout mechanisms were compared:
  - table layout
  - table-fixed layout (fixed column width)
  - flex layout
  - flow-layout (= the default, "MS Word" layout)
  - virtuoso layout (= virtual list rendering package for React)

Production build of React was used.

Browsers were
  - Firefox 160.0.1 x86-64 Linux
  - Chromium 158.0.8127.36 x86-64 Linux

The results:

![results](./results.png)

Summary:
  - virtuoso is miles better than anything else
  - in both browsers, from fastest to slowest: virtuoso, block, flex, table
  - when comparing the same categories, Firefox is always slower than Chrome
  - table-fixed was never faster than table (maybe I did something wrong?)

## Conlusion

I'll switch to Virtuoso.

## Epilogue

Virtuoso worked, but scrolling stuttered.

I then switched to @tanstack/react-virtual, which was a lot more tweakable, with perfect scrolling AFTER you scrolled through the entire list (so it could record and cache the sizes of all items). However, app state recording (via SpyingApp) and playback still didn't function well, whereas if I just render the full list (with flow-layout), recording/playback works perfectly and sufficiently fast up to 1000 execution steps. So I went back to flow-layout and will leave it at that.