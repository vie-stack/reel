---
"@js-stack/reel": patch
---

Studio: the page preloads the web font the build ships (Geist) instead of a font it no longer has, which was a 404 on every visit, and the interface now draws its text in that font; a build fails when the page preloads a file the build does not have.
