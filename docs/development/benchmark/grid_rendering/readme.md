## Why

Execution traces in StateBuddy can become very long. I currently render the list of steps as a block, and each step is a flex row. Wanted to see if any improvements can be made.

## What

I created a benchmark that renders a vertical list that keeps growing as-fast-as-possible. `requestAnimationFrame` was used to update the React state with a new list item after every frame.

## How

Git snapshot of the benchmark code:

https://deemz.org/git/joeri/react-benchmark/src/commit/3db7bbed114f6053717438a23ec61e4b8242696a

Three layout mechanisms were compared:
  - table layout
  - table-fixed layout (fixed column width)
  - flex layout
  - block layout

Production build of React was used.

Browsers were
  - Firefox 160.0.1 x86-64 Linux
  - Chromium 158.0.8127.36 x86-64 Linux

The results:

![results](./results.png)

Summary:
  - in both browsers, from fastest to slowest: block, flex, table
  - when comparing the same categories, Firefox is always slower than Chrome
  - table-fixed was never faster than table (maybe I did something wrong?)

## Conlusion

I was probably already hitting the sweet spot.
