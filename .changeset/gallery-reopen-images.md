---
"@js-stack/reel": patch
---

The studio's gallery thumbnails no longer go blank. A new read of the gallery's index gave each row a new entry with the same picture, and the picture then waited for good, all but transparent (fixed in tv-ui's `Image`, vie-stack/tv-ui#176). Entries that did not change also keep their rows, a list already shown stays when a later read fails, a thumbnail shows a spinner while it loads, and one that cannot load shows an image icon and "No preview".
