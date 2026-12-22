// A video from an article (Ask AI's "From article"): the user gives the article's link and the
// video's options, copies a prompt for an AI assistant (the studio fetches nothing), then pastes
// the assistant's answer back; the studio checks it and builds a project of the Article preset.
import { createMemo, createSignal, Show, untrack, type Element } from "solid-js";
import { Box, HostList } from "@tv-ui/base";
import { Button, Dialog, Input, Select, Switch, Tabs, ThemeProvider, useTheme } from "@tv-ui/component";
import { tabsIndicator } from "@tv-ui/component/tabs/indicator";
import { dragToClose } from "@tv-ui/component/dialog/drag";
import { lang, t, type MessageKey } from "../i18n/index.ts";
import { ARTICLE_ASPECTS, ARTICLE_LENGTHS, ARTICLE_SCENE_COUNTS, articleUrlProblem, parseArticleAnswer, type ArticleAspect, type ArticleLanguage, type ArticleOptions } from "../model/article.ts";
import type { Studio } from "../studio.ts";
import { LINE, metrics, MONO } from "../theme.ts";
import { useDialogFit, useDialogPresence } from "./Dialogs.tsx";
import { BusyButton } from "./Busy.tsx";
import { Label } from "./parts.tsx";

type Step = "prompt" | "answer";

const ASPECT_LABEL: Record<ArticleAspect, MessageKey> = { "16:9": "articleAspectWide", "9:16": "articleAspectTall", "1:1": "articleAspectSquare" };

export function ArticleDialog(props: { studio: Studio; onClose: () => void }): Element {
  const fit = useDialogFit(540);
  const INNER = fit.inner;
  const theme = useTheme();
  const c = theme.colors;
  const mono = { ...theme, typography: { ...theme.typography, fontFamily: MONO } };
  const gap = metrics.formGap;
  const half = (INNER - gap) / 2;
  const s = props.studio;

  // Every choice is a signal of the dialog: a theme or language switch redraws it in place and keeps them.
  const [step, setStep] = createSignal<Step>("prompt");
  const [url, setUrl] = createSignal("");
  const [touchedUrl, setTouchedUrl] = createSignal(false);
  const [seconds, setSeconds] = createSignal<number>(30);
  const [aspect, setAspect] = createSignal<ArticleAspect>("9:16");
  const [scenes, setScenes] = createSignal<number | "auto">("auto");
  const [language, setLanguage] = createSignal<ArticleLanguage>(untrack(lang) === "vi" ? "vi" : "en");
  const [credit, setCredit] = createSignal(true);
  const [answer, setAnswer] = createSignal("");
  const [tried, setTried] = createSignal(false);
  const [submitting, setSubmitting] = createSignal(false);
  const [failed, setFailed] = createSignal<string | null>(null);
  const presence = useDialogPresence(() => props.onClose(), () => !submitting());

  const urlProblem = createMemo(() => articleUrlProblem(url()));
  const urlError = createMemo(() => {
    const p = urlProblem();
    if (!p || (p === "empty" && !touchedUrl())) return undefined;
    return t(`articleUrl_${p}` as MessageKey);
  });
  const options = (): ArticleOptions => ({ url: url().trim(), seconds: seconds(), aspect: aspect(), scenes: scenes(), language: language(), credit: credit() });
  const parsed = createMemo(() => parseArticleAnswer(answer()));
  // What the answer says: an error once it is typed or Create was pressed, else what it will make.
  const answerError = createMemo(() => {
    const p = parsed();
    if (p.ok || (p.problem === "empty" && !tried())) return undefined;
    if (p.problem === "shape") return t("article_shape", { field: p.detail ?? "" });
    if (p.problem === "refused") return t("article_refused", { reason: p.detail ?? "" });
    return t(`article_${p.problem}` as MessageKey);
  });

  const copy = async () => {
    setTouchedUrl(true);
    if (urlProblem()) return;
    await s.copyArticlePrompt(options());
  };
  const create = async () => {
    setTried(true);
    const p = parsed();
    if (!p.ok || submitting()) return;
    if (urlProblem()) {
      setTouchedUrl(true);
      setStep("prompt");
      return;
    }
    setSubmitting(true);
    setFailed(null);
    try {
      const made = await s.createFromArticle(p.article, options());
      setSubmitting(false);
      if (made) presence.close(undefined, true);
    } catch (e) {
      setSubmitting(false);
      setFailed(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Dialog
      open={presence.open()}
      onOpenChange={presence.onOpenChange}
      onBeforeClose={() => !submitting()}
      entrance="slide"
      title={t("articleTitle")}
      titleAlign="center"
      drag={dragToClose({ pointer: true, label: t("close") })}
      closeLabel={t("close")}
      width={fit.width}
      padding={metrics.dialogPad}
      bodyHeight={fit.fits()}
      onLayout={fit.layout}
      footer={
        <>
          <Button size="sm" variant="secondary" disabled={submitting()} onPress={() => presence.close()}>
            {t("cancel")}
          </Button>
          <Show
            when={step() === "answer"}
            fallback={
              <Button size="sm" disabled={!!urlProblem()} onPress={() => void copy()}>
                {t("articleCopy")}
              </Button>
            }
          >
            <BusyButton busy={submitting() && t("articleCreating")} disabled={!parsed().ok} onPress={() => void create()}>
              {t("articleCreate")}
            </BusyButton>
          </Show>
        </>
      }
    >
      <Box direction="column" gap={gap} width={INNER} onLayout={fit.content}>
        <Tabs
          size="sm"
          variant="pill"
          indicator={tabsIndicator()}
          items={[
            { value: "prompt", label: t("articleStepPrompt") },
            { value: "answer", label: t("articleStepAnswer") },
          ]}
          value={step()}
          onValueChange={(v) => setStep(v as Step)}
        />
        <Show when={step() === "prompt"}>
          <Label width={INNER} maxLines={4} color={c.mutedForeground}>{t("articleNote")}</Label>
          <Input
            size="sm"
            label={t("articleUrl")}
            placeholder={t("articleUrlPlaceholder")}
            width={INNER}
            value={url()}
            error={urlError()}
            onValueChange={(v) => {
              setUrl(v);
              if (v.trim()) setTouchedUrl(true);
            }}
            onSubmit={() => void copy()}
          />
          <HostList orientation="horizontal" scroll="none" gap={gap}>
            <Select
              size="sm"
              width={half}
              label={t("articleLength")}
              items={ARTICLE_LENGTHS.map((n) => ({ value: String(n), label: t("articleSeconds", { seconds: n }) }))}
              value={String(seconds())}
              onValueChange={(v) => v && setSeconds(Number(v))}
            />
            <Select
              size="sm"
              width={half}
              label={t("articleAspect")}
              items={ARTICLE_ASPECTS.map((a) => ({ value: a, label: t(ASPECT_LABEL[a]) }))}
              value={aspect()}
              onValueChange={(v) => v && setAspect(v as ArticleAspect)}
            />
          </HostList>
          <HostList orientation="horizontal" scroll="none" gap={gap}>
            <Select
              size="sm"
              width={half}
              label={t("articleScenes")}
              items={[{ value: "auto", label: t("articleScenesAuto") }, ...ARTICLE_SCENE_COUNTS.map((n) => ({ value: String(n), label: String(n) }))]}
              value={String(scenes())}
              onValueChange={(v) => v && setScenes(v === "auto" ? "auto" : Number(v))}
            />
            <Select
              size="sm"
              width={half}
              label={t("articleLanguage")}
              items={[
                { value: "en", label: t("langEnglish") },
                { value: "vi", label: t("langVietnamese") },
              ]}
              value={language()}
              onValueChange={(v) => v && setLanguage(v as ArticleLanguage)}
            />
          </HostList>
          {/* tv-ui's Switch draws its label beside the knob. */}
          <Switch label={t("articleCredit")} pressed={credit()} onPressedChange={(on) => setCredit(on)} />
          <Box direction="row" gap={8} width={INNER}>
            <Button size="sm" variant="secondary" onPress={() => setStep("answer")}>
              {t("articleNext")}
            </Button>
          </Box>
        </Show>
        <Show when={step() === "answer"}>
          <Label width={INNER} maxLines={3} color={c.mutedForeground}>{t("articleAnswerNote")}</Label>
          <ThemeProvider theme={mono}>
            <Input
              size="sm"
              label={t("articleAnswer")}
              placeholder={t("articleAnswerPlaceholder")}
              multiline
              rows={9}
              width={INNER}
              value={answer()}
              onValueChange={(v) => {
                setAnswer(v);
                setFailed(null);
                if (v.trim()) setTried(true);
              }}
            />
          </ThemeProvider>
          {/* The error in the body's font, wrapped: the field's own line would run past a phone's width. */}
          <Show when={answerError()}>{(message) => <Label width={INNER} maxLines={4} color={c.destructive}>{message()}</Label>}</Show>
          <Show when={parsed().ok ? parsed() : null}>
            {(p) => {
              const a = () => (p() as { ok: true; article: { title: string; scenes: unknown[] } }).article;
              return (
                <Label width={INNER} maxLines={2} color={c.foreground}>
                  {t("article_ready", { title: a().title, count: a().scenes.length })}
                </Label>
              );
            }}
          </Show>
          <Show when={failed()}>
            {(message) => (
              <Box width={INNER} padding={[8, 10]} color={c.muted} border={{ width: LINE, color: c.destructive }}>
                <Label width={INNER - 20} maxLines={4} color={c.destructive}>{message()}</Label>
              </Box>
            )}
          </Show>
        </Show>
      </Box>
    </Dialog>
  );
}
