# Writing a video with an AI chat

Any AI chat can write a reel composition when it is told how. This is the prompt Reel Studio's
**Ask AI** panel sends ([the studio](studio.md#input-props-presets-and-ask-ai)): what a composition
is, the API a scene uses and the rules a frame keeps. The studio adds the open scene's code, its
input props and your request after it. Without the studio, copy it, add your scene and what you
want, and paste the answer (the whole file, or the reply with its code block) into **New project →
Paste / Import code**, or save the code as `scene.ts` and run `reel check scene.ts --sheet`.

To make a video from an article instead, use **From article** in the Ask AI panel
([the studio](studio.md#input-props-presets-and-ask-ai)): its prompt asks an AI assistant to read the
article at a link and answer in a small JSON format, which the studio turns into a project of the
Article preset (`apps/studio/src/model/article.ts`).

Its source is `packages/reel/src/shared/prompt.ts` (`REEL_PROMPT` and `buildPrompt`); the agent
skill keeps the same text in `skills/reel/reference/prompt.md`.

<!-- reel:prompt -->
