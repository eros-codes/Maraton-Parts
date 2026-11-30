# Banner artwork

The hero slides are managed in the admin panel (**محتوای سایت › بنرها**):
title, text, button, link, background and picture. A picture uploaded there
is stored by the API under `uploads/banners/`.

The three files here are the pictures of the slides the shop opened with;
the migration that created the `banners` table points at them
(`/banners/dayco-timing-belt.webp` and so on). Files in `public/` are
served at the same path. Remove one only once no banner uses it.

Sizes that work well with the current layout:

- around **900 × 700 px**, PNG or WebP with a transparent background
- the artwork sits on the left half of the hero on desktop and is hidden
  on phones, so keep the subject centred

A slide with no picture quietly falls back to a best-selling product's
photo, and then to a drawn placeholder.
