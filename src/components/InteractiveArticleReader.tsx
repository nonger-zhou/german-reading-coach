"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from "react";
import {
  PronunciationButton,
} from "@/components/PronunciationButton";
import {
  Button,
} from "@/components/ui/Button";
import {
  Card,
  CardDescription,
  CardTitle,
} from "@/components/ui/Card";
import {
  Tabs,
} from "@/components/ui/Tabs";
import {
  DEFAULT_LEARNING_LANGUAGE,
  LEARNING_LANGUAGE_LOCALE,
  type LearningLanguage,
} from "@/lib/language/learningLanguage";
import { ContentLanguageProvider } from "@/lib/language/ContentLanguageContext";
import { enqueueUnique, readAutoEnrichOnAdd } from "@/lib/settings/autoEnrich";
import {
  buildGrammarExternalDeepDivePromptEn,
  buildVocabularyExternalDeepDivePromptEn,
} from "@/lib/language/englishExternalPrompts";
import {
  speakGerman,
} from "@/lib/speech";
import type {
  ArticleGrammarItem,
  ArticleVocabItem,
  ChunkInterval,
} from "@/lib/articleReadingTypes";
import type {
  CefrLevel,
  MasteryStatus,
} from "@/lib/types";
import {
  alignVocabOccurrenceIdAfterFinalize,
  alignVocabOccurrenceIdAfterPersist,
  articleVocabItemIsHighlightableInText,
  buildRunsFromReadingItems,
  dedupeGrammarItemsBySurfaceKey,
  expandGrammarItemsWithRepeatedSurface,
  finalizeArticleGrammarItems,
  finalizeArticleVocabularyItems,
  grammarOccurrencePromptSentence,
  grammarUserStyle,
  mergeGrammarFromFormText,
  mergeGrammarOccurrence,
  mergeVocabFromFormText,
  mergeVocabOccurrence,
  occurrencePositionKey,
  overlappingAiVocabIdsForRange,
  resolveUserHighlightInPlain,
  sortArticleGrammarItemsByReadingOrder,
  sortArticleVocabItemsByReadingOrder,
  vocabOccurrenceToRanges,
  vocabUserStyle,
} from "@/lib/articleReadingModel";
import {
  reconcileAsideItems,
  sameAsideSelection,
} from "@/lib/articleReading/reconcileAsideItems";
import {
  resolveReaderFocus,
  writeReaderFocusToCurrentUrl,
} from "@/lib/articleReading/readerFocusUrl";
import {
  openExternalSiteSynchronously,
} from "@/lib/externalTranslationLinks";
import {
  formatGrammarExplainForMainField,
} from "@/lib/articleAnalysis/grammarExplainSelectionSchema";
import type {
  GrammarExplainSelectionResult,
} from "@/lib/articleAnalysis/grammarExplainSelectionSchema";
import {
  getSupabaseBrowserClient,
} from "@/lib/supabase/client";
import {
  deleteArticleGrammarItemOccurrences,
  persistManualGrammarItem,
  updateGrammarItemDeepNote,
  updateGrammarItemMastery,
} from "@/lib/supabase/grammar";
import {
  deleteArticleVocabularyItemOccurrences,
  persistManualVocabularyItem,
  updateVocabularyItemDeepNote,
  updateVocabularyItemMastery,
} from "@/lib/supabase/vocabulary";
import {
  formatSupabaseOrUnknownError,
} from "@/lib/supabase/errors";
import type {
  RunMeta,
} from "@/lib/articleReadingModel";
import {
  buildGrammarExternalDeepDivePrompt,
  buildVocabularyExternalDeepDivePrompt,
} from "@/lib/grammar/labelValidation";
import {
  normalizeDeepNoteMarkdown,
} from "@/lib/text/normalizeDeepNoteMarkdown";
import {
  displayGrammaticalGenderLabelZh,
  shouldShowGrammaticalGenderSubtitle,
  vocabularyHeadwordDe,
} from "@/lib/vocabulary/grammaticalGender";
import {
  DRAG_HIGHLIGHT_PASSTHROUGH_PX,
  GERMAN_WORD_CHAR_RE,
  SELECTION_POPOVER_GAP,
  SELECTION_POPOVER_H,
  TAP_SELECT_MAX_MS,
  TAP_SELECT_MOVE_PX,
  computeSelectionPopoverPosition,
  expandRangeToGermanWord,
  getCaretRangeFromPoint,
  getSelectionAnchorRect,
  getSelectionLineRects,
  getRangeVisibleText,
  isArticleLearningHighlightTarget,
  scrollElementIntoScrollContainer,
  scrollRectIntoScrollContainer,
} from "@/components/articleReader/domSelection";
import {
  ARTICLE_LEARNING_HIGHLIGHT_TEXT_STYLE,
  CONFIRM_AI_REGENERATE_ZH,
  DELETE_LEARNING_ITEM_CONFIRM_ZH,
  GRAMMAR_ARTICLE_HIGHLIGHT_STYLE,
  GRAMMAR_EXTERNAL_DEEP_LINKS,
  VOCAB_EXTERNAL_DEEP_LINKS,
  applyPersistedVocabToLocalItems,
  grammarBadge,
  grammarExplanationsComplete,
  grammarNeedsAiEnrichEntry,
  mergeGrammarFromEnrichmentApi,
  mergeVocabFromEnrichmentApi,
  posLabelZh,
  isDeExplanationPlaceholder,
  vocabBadge,
  vocabExplanationsComplete,
  vocabNeedsAiEnrichEntry,
} from "@/components/articleReader/learningItemHelpers";
import {
  ReadingMasteryTitleActions,
} from "@/components/articleReader/ReadingMasteryControls";

export type InteractiveArticleReaderProps = {
  articlePlain: string;
  chunkIntervals: ChunkInterval[];
  metaTitle: string;
  initialVocabularyItems: ArticleVocabItem[];
  initialGrammarItems: ArticleGrammarItem[];
  /** 不传则不显示「摘要」Tab */
  summaryPanel?: ReactNode | null;
  questionsPanel: ReactNode;
  selectionLabels?: {
    addVocab: string;
    addGrammar: string;
  };
  /** 登录用户保存手动词汇/语法到 Supabase（真实文章页） */
  persistArticleId?: string;
  persistUserId?: string;
  /** 文章语言：手动/AI 词条按此语言写入总库。缺省德语。 */
  persistLanguage?: LearningLanguage;
  onPersistError?: (message: string) => void;
  /** 文章页顶栏：如「AI 分析本文」入口 */
  analysisToolbar?: ReactNode;
  /** 并入左侧「阅读帮助」折叠区（如 AI 分析流程说明） */
  readingHelpExtra?: ReactNode;
  /** 补充 AI 解释（手动词汇/语法）时使用的学习者水平 */
  enrichUserLevel?: CefrLevel;
  /** 从总词库/总语法来源链接进入文章时，自动定位到对应学习项和原文位置。 */
  initialFocus?: {
    kind: "vocab" | "grammar";
    itemId?: string;
    occurrenceId?: string;
  };
};

/** 先打开网站（仍在点击手势内），再复制。成功文案与原来一致。 */
function copyExternalPrompt(
  prompt: string,
  openUrl: string | null,
  setNotice: (message: string) => void,
) {
  const opened = openExternalSiteSynchronously(openUrl);
  const fail = opened
    ? "网站已打开，但复制失败，请手动复制 Prompt。"
    : "复制失败，请手动复制 Prompt。";
  const write =
    typeof navigator !== "undefined"
      ? navigator.clipboard?.writeText?.bind(navigator.clipboard)
      : undefined;
  if (!write) {
    setNotice(fail);
    return;
  }
  void write(prompt).then(
    () => {
      setNotice("Prompt 已复制，可直接 Ctrl+V 粘贴并发送。");
    },
    () => {
      setNotice(fail);
    },
  );
}

export function InteractiveArticleReader({
  articlePlain,
  chunkIntervals,
  metaTitle,
  initialVocabularyItems,
  initialGrammarItems,
  summaryPanel = null,
  questionsPanel,
  selectionLabels,
  persistArticleId,
  persistUserId,
  persistLanguage = DEFAULT_LEARNING_LANGUAGE,
  onPersistError,
  analysisToolbar,
  readingHelpExtra,
  enrichUserLevel,
  initialFocus,
}: InteractiveArticleReaderProps) {
  const articleRef = useRef<HTMLElement | null>(null);
  /** 左侧正文卡片（overflow 容器），occurrence 定位在此内 scrollTo */
  const articleScrollRef = useRef<HTMLDivElement | null>(null);
  /** 右侧 Tabs 内容区滚动容器 */
  const sidePanelScrollRef = useRef<HTMLDivElement | null>(null);
  /** 移动端底部详情抽屉（含「本篇出现位置」），与侧栏分离的滚动容器 */
  const mobileSheetScrollRef = useRef<HTMLDivElement | null>(null);
  const selectionPopoverRef = useRef<HTMLDivElement | null>(null);
  const selectionTextSnapshotRef = useRef<string | null>(null);
  /** 手机拖选过程中为 true，避免浮层过早出现、滚动干扰选区 */
  const selectionGestureActiveRef = useRef(false);
  /** 拖选过程中暂时禁用高亮上的 pointer，便于穿过绿/琥珀词汇与换行选整句语法 */
  const [learningHighlightPassthrough, setLearningHighlightPassthrough] =
    useState(false);
  const pointerTapStartRef = useRef<{
    x: number;
    y: number;
    t: number;
  } | null>(null);
  const selectionPopoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const addVocabLabel = selectionLabels?.addVocab ?? "加入词库";
  const addGrammarLabel = selectionLabels?.addGrammar ?? "标记语法";

  const persistEnabled = Boolean(persistArticleId && persistUserId);
  const enrichLevelEffective: CefrLevel = enrichUserLevel ?? "B1";

  const emitPersistError = useCallback(
    (message: string) => {
      onPersistError?.(message);
    },
    [onPersistError],
  );

  const [vocabularyItems, setVocabularyItems] = useState<ArticleVocabItem[]>(
    () => initialVocabularyItems,
  );

  const [grammarItems, setGrammarItems] = useState<ArticleGrammarItem[]>(() =>
    dedupeGrammarItemsBySurfaceKey(
      finalizeArticleGrammarItems(initialGrammarItems, articlePlain),
    ),
  );

  const [textSelectionUi, setTextSelectionUi] = useState<{
    text: string;
    left: number;
    top: number;
    /** 相对文章卡片（articleScrollRef）内容区的坐标，用于手机端自定义选区底色（弥补 ::selection 不显示） */
    highlightRects: Array<{
      left: number;
      top: number;
      width: number;
      height: number;
    }>;
  } | null>(null);

  const [vocabFormOpen, setVocabFormOpen] = useState(false);
  const [grammarFormOpen, setGrammarFormOpen] = useState(false);
  const [vocabFormValue, setVocabFormValue] = useState("");
  const [grammarFormValue, setGrammarFormValue] = useState("");
  const [grammarExplainOpen, setGrammarExplainOpen] = useState(false);
  const [grammarExplainLoading, setGrammarExplainLoading] = useState(false);
  const [grammarExplainSaving, setGrammarExplainSaving] = useState(false);
  const [grammarExplainError, setGrammarExplainError] = useState<string | null>(
    null,
  );
  const [grammarExplainSelectedText, setGrammarExplainSelectedText] =
    useState("");
  const [grammarExplainDraft, setGrammarExplainDraft] = useState("");
  const [grammarExplainDeSimple, setGrammarExplainDeSimple] = useState("");
  const grammarExplainDomRangeRef = useRef<Range | null>(null);

  const [vocabEnrichLoadingId, setVocabEnrichLoadingId] = useState<
    string | null
  >(null);
  const [grammarEnrichLoadingId, setGrammarEnrichLoadingId] = useState<
    string | null
  >(null);
  /**
   * 添加后自动补充 AI 解释的待办队列（UI id）。保存成功后入队，按顺序逐个调用，
   * 同一时间只有一个补充请求；已有完整解释的条目由 handleEnrich* 内的判断跳过。
   */
  const [autoEnrichVocabQueue, setAutoEnrichVocabQueue] = useState<string[]>([]);
  const [autoEnrichGrammarQueue, setAutoEnrichGrammarQueue] = useState<string[]>([]);
  /** 当前由自动队列触发的条目 id（只有它在生成时才显示「添加后自动生成」提示） */
  const [autoEnrichActiveId, setAutoEnrichActiveId] = useState<string | null>(null);
  const [vocabEnrichError, setVocabEnrichError] = useState<string | null>(null);
  const [grammarEnrichError, setGrammarEnrichError] = useState<string | null>(
    null,
  );
  const [vocabEnrichErrorItemId, setVocabEnrichErrorItemId] = useState<
    string | null
  >(null);
  const [grammarEnrichErrorItemId, setGrammarEnrichErrorItemId] = useState<
    string | null
  >(null);
  const [grammarExternalPromptNotice, setGrammarExternalPromptNotice] =
    useState<string | null>(null);
  const [vocabExternalPromptNotice, setVocabExternalPromptNotice] =
    useState<string | null>(null);
  const [vocabDeepNoteDrafts, setVocabDeepNoteDrafts] = useState<
    Record<string, string>
  >({});
  const [grammarDeepNoteDrafts, setGrammarDeepNoteDrafts] = useState<
    Record<string, string>
  >({});
  const [vocabDeepNoteSavingId, setVocabDeepNoteSavingId] = useState<
    string | null
  >(null);
  const [grammarDeepNoteSavingId, setGrammarDeepNoteSavingId] = useState<
    string | null
  >(null);
  const [vocabDeepNoteError, setVocabDeepNoteError] = useState<string | null>(
    null,
  );
  const [grammarDeepNoteError, setGrammarDeepNoteError] = useState<
    string | null
  >(null);
  const [vocabDeepNoteNotice, setVocabDeepNoteNotice] = useState<string | null>(
    null,
  );
  const [grammarDeepNoteNotice, setGrammarDeepNoteNotice] = useState<
    string | null
  >(null);
  const [vocabDeletingId, setVocabDeletingId] = useState<string | null>(null);
  const [grammarDeletingId, setGrammarDeletingId] = useState<string | null>(null);
  const [showMasteredVocab, setShowMasteredVocab] = useState(false);
  const [showMasteredGrammar, setShowMasteredGrammar] = useState(false);
  const [showIgnoredVocab, setShowIgnoredVocab] = useState(false);
  const [showIgnoredGrammar, setShowIgnoredGrammar] = useState(false);

  const [tab, setTab] = useState<"vocab" | "grammar" | "questions">("vocab");
  /** 词汇侧栏/抽屉选中（与语法独立，避免 tab 切换串台） */
  const [vocabSelection, setVocabSelection] = useState<{
    itemId: string;
    occurrenceId?: string;
  } | null>(null);
  const [grammarSelection, setGrammarSelection] = useState<{
    itemId: string;
    occurrenceId?: string;
  } | null>(null);

  const vocabularyItemsRef = useRef(vocabularyItems);
  const grammarItemsRef = useRef(grammarItems);
  const vocabSelectionRef = useRef(vocabSelection);
  const grammarSelectionRef = useRef(grammarSelection);
  vocabularyItemsRef.current = vocabularyItems;
  grammarItemsRef.current = grammarItems;
  vocabSelectionRef.current = vocabSelection;
  grammarSelectionRef.current = grammarSelection;
  /** 本轮会话里详情曾经打开过；避免初次渲染把总库深链从地址栏清掉 */
  const hadOpenFocusRef = useRef(false);

  /**
   * 父组件刷新侧栏数据时并入列表，不重挂阅读器，因此选中、滚动和抽屉还在。
   * 分析写入新词仍由文章页递增 snapshot key 来重挂；这里同样能在不重挂时显示新词。
   */
  useEffect(() => {
    const prev = vocabularyItemsRef.current;
    const sel = vocabSelectionRef.current;
    const { items, selection } = reconcileAsideItems(
      prev,
      initialVocabularyItems,
      sel,
    );
    if (items !== prev) setVocabularyItems(items);
    if (!sameAsideSelection(sel, selection)) setVocabSelection(selection);
  }, [initialVocabularyItems]);

  useEffect(() => {
    const incoming = dedupeGrammarItemsBySurfaceKey(
      finalizeArticleGrammarItems(initialGrammarItems, articlePlain),
    );
    const prev = grammarItemsRef.current;
    const sel = grammarSelectionRef.current;
    const { items, selection } = reconcileAsideItems(prev, incoming, sel);
    if (items !== prev) setGrammarItems(items);
    if (!sameAsideSelection(sel, selection)) setGrammarSelection(selection);
  }, [articlePlain, initialGrammarItems]);

  /** 列表项 DOM，用于 scrollIntoView */
  const vocabItemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const grammarItemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  /** 点击文中高亮或手动添加后，下一帧滚动右侧面板该项 */
  const pendingPanelScrollRef = useRef<{
    kind: "vocab" | "grammar";
    id: string;
  } | null>(null);
  /** 添加语法后 grammarItems 尚未提交时，selectGrammarItem 无法在 grammarById 中解析 id */
  const pendingGrammarSelectRef = useRef<{
    itemId: string;
    occurrenceId?: string;
    normalizedKey?: string;
  } | null>(null);
  /** 手动添加词汇后 vocabularyItems 尚未提交时，selectVocabItem 无法在 vocabById 中解析 id */
  const pendingVocabSelectRef = useRef<{
    itemId: string;
    occurrenceId?: string;
    normalizedKey?: string;
  } | null>(null);
  const flashTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** 短暂强调（约 1.8s），与 selection 独立 */
  const [flashPulse, setFlashPulse] = useState<{
    kind: "vocab" | "grammar";
    id: string;
  } | null>(null);

  /** 右侧词汇/语法列表或详情卡片 hover（或移动端短时 peek）时，左侧该条目所有 occurrence 加强高亮 */
  const [hoveredListItemId, setHoveredListItemId] = useState<{
    kind: "vocab" | "grammar";
    id: string;
  } | null>(null);
  const [touchPeekItemId, setTouchPeekItemId] = useState<{
    kind: "vocab" | "grammar";
    id: string;
  } | null>(null);
  const touchPeekTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAppliedInitialFocusRef = useRef<string | null>(null);

  /** 右侧点击某条 occurrence 后，左侧对应 span 短暂 flash */
  const [flashOccurrenceId, setFlashOccurrenceId] = useState<string | null>(
    null,
  );
  /** 触摸按下时即时高亮（早于抽屉打开 / smooth 滚动结束） */
  const [pressedOccurrenceId, setPressedOccurrenceId] = useState<string | null>(
    null,
  );
  const flashOccurrenceTimeoutRef = useRef<ReturnType<
    typeof setTimeout
  > | null>(null);

  const vocabById = useMemo(
    () => Object.fromEntries(vocabularyItems.map((v) => [v.id, v])),
    [vocabularyItems],
  );

  /** 与左侧正文高亮同一套 occurrence id/偏移，避免保存语法后文中 id 与列表不一致 */
  const grammarItemsEffective = useMemo(
    () =>
      dedupeGrammarItemsBySurfaceKey(
        finalizeArticleGrammarItems(grammarItems, articlePlain),
      ),
    [grammarItems, articlePlain],
  );

  const grammarById = useMemo(
    () => Object.fromEntries(grammarItemsEffective.map((g) => [g.id, g])),
    [grammarItemsEffective],
  );

  const runs = useMemo(
    () =>
      buildRunsFromReadingItems(
        articlePlain,
        vocabularyItems,
        grammarItemsEffective,
      ),
    [articlePlain, vocabularyItems, grammarItemsEffective],
  );

  const selectedVocabItem = useMemo(
    () =>
      vocabSelection ? vocabById[vocabSelection.itemId] : undefined,
    [vocabById, vocabSelection],
  );
  const selectedGrammarItem = useMemo(
    () =>
      grammarSelection ? grammarById[grammarSelection.itemId] : undefined,
    [grammarById, grammarSelection],
  );

  const vocabLearningItems = useMemo(
    () =>
      sortArticleVocabItemsByReadingOrder(
        vocabularyItems.filter(
          (v) =>
            v.mastery_status !== "mastered" && v.mastery_status !== "ignored",
        ),
        articlePlain,
      ),
    [vocabularyItems, articlePlain],
  );
  const vocabMasteredItems = useMemo(
    () =>
      sortArticleVocabItemsByReadingOrder(
        vocabularyItems.filter((v) => v.mastery_status === "mastered"),
        articlePlain,
      ),
    [vocabularyItems, articlePlain],
  );
  const vocabIgnoredItems = useMemo(
    () =>
      sortArticleVocabItemsByReadingOrder(
        vocabularyItems.filter((v) => v.mastery_status === "ignored"),
        articlePlain,
      ),
    [vocabularyItems, articlePlain],
  );
  const grammarLearningItems = useMemo(
    () =>
      sortArticleGrammarItemsByReadingOrder(
        grammarItemsEffective.filter(
          (g) =>
            g.mastery_status !== "mastered" && g.mastery_status !== "ignored",
        ),
        articlePlain,
      ),
    [grammarItemsEffective, articlePlain],
  );
  const grammarMasteredItems = useMemo(
    () =>
      sortArticleGrammarItemsByReadingOrder(
        grammarItemsEffective.filter((g) => g.mastery_status === "mastered"),
        articlePlain,
      ),
    [grammarItemsEffective, articlePlain],
  );
  const grammarIgnoredItems = useMemo(
    () =>
      sortArticleGrammarItemsByReadingOrder(
        grammarItemsEffective.filter((g) => g.mastery_status === "ignored"),
        articlePlain,
      ),
    [grammarItemsEffective, articlePlain],
  );

  const vocabArticleLexicalStats = useMemo(() => {
    const total = vocabularyItems.length;
    let manual = 0;
    let fromAi = 0;
    let highlightable = 0;
    for (const v of vocabularyItems) {
      if (v.source === "user_added") manual += 1;
      else fromAi += 1;
      if (articleVocabItemIsHighlightableInText(v, articlePlain)) {
        highlightable += 1;
      }
    }
    return {
      total,
      manual,
      fromAi,
      highlightable,
      unlocated: total - highlightable,
    };
  }, [vocabularyItems, articlePlain]);

  const selectedVocabOccurrence = useMemo(() => {
    if (!selectedVocabItem || !vocabSelection) return undefined;
    if (vocabSelection.occurrenceId) {
      return (
        selectedVocabItem.occurrences.find(
          (o) => o.id === vocabSelection.occurrenceId,
        ) ?? selectedVocabItem.occurrences[0]
      );
    }
    return selectedVocabItem.occurrences[0];
  }, [selectedVocabItem, vocabSelection]);

  const selectedSense = useMemo(() => {
    if (!selectedVocabItem) return undefined;
    const sid = selectedVocabOccurrence?.sense_id;
    if (sid) {
      return (
        selectedVocabItem.senses.find((s) => s.id === sid) ??
        selectedVocabItem.senses.find((s) => s.dbSenseId === sid)
      );
    }
    return selectedVocabItem.senses[0];
  }, [selectedVocabItem, selectedVocabOccurrence]);

  const selectedGrammarOccurrence = useMemo(() => {
    if (!selectedGrammarItem || !grammarSelection) return undefined;
    if (grammarSelection.occurrenceId) {
      return (
        selectedGrammarItem.occurrences.find(
          (o) => o.id === grammarSelection.occurrenceId,
        ) ?? selectedGrammarItem.occurrences[0]
      );
    }
    return selectedGrammarItem.occurrences[0];
  }, [selectedGrammarItem, grammarSelection]);

  const overlappingAiVocabForDetail = useMemo(() => {
    if (!selectedVocabItem) return [];
    if (!selectedVocabOccurrence?.start_offset || !selectedVocabOccurrence.end_offset)
      return [];
    if (!vocabUserStyle(selectedVocabItem)) return [];
    return overlappingAiVocabIdsForRange(
      selectedVocabOccurrence.start_offset,
      selectedVocabOccurrence.end_offset,
      chunkIntervals,
    ).filter(
      (id) =>
        id !== selectedVocabItem.id &&
        (vocabById[id]?.source === "ai_detected" ||
          vocabById[id]?.source === "ai_mock" ||
          vocabById[id]?.source === "ai"),
    );
  }, [selectedVocabOccurrence, selectedVocabItem, chunkIntervals, vocabById]);

  const overlappingUserVocabForAiDetail = useMemo(() => {
    if (!vocabSelection || !selectedVocabItem) return [];
    if (vocabUserStyle(selectedVocabItem)) return [];
    const occ =
      selectedVocabItem.occurrences.find(
        (o) => o.id === vocabSelection.occurrenceId,
      ) ?? selectedVocabItem.occurrences[0];
    if (occ?.start_offset === undefined || occ.end_offset === undefined)
      return [];
    return vocabularyItems
      .filter((v) => vocabUserStyle(v))
      .filter((v) =>
        v.occurrences.some((uo) => {
          for (const r of vocabOccurrenceToRanges(uo, articlePlain, {
            displayWord: v.display_word,
            lemma: v.lemma,
          })) {
            if (r.start < occ.end_offset! && r.end > occ.start_offset!)
              return true;
          }
          return false;
        }),
      )
      .map((v) => v.id);
  }, [vocabSelection, selectedVocabItem, vocabularyItems, articlePlain]);

  const clearNativeSelection = useCallback(() => {
    window.getSelection()?.removeAllRanges();
  }, []);

  const showSelectionUiForRange = useCallback((range: Range) => {
    const text = getRangeVisibleText(range).trim();
    if (!text) {
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
      return;
    }
    const root = articleRef.current;
    if (!root || !root.contains(range.commonAncestorContainer)) {
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
      return;
    }
    const lineRects = getSelectionLineRects(range);
    const anchorRect = getSelectionAnchorRect(range);
    if (anchorRect.width === 0 && anchorRect.height === 0) {
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
      return;
    }
    const { left, top } = computeSelectionPopoverPosition(anchorRect, lineRects);
    /** 把「文字矩形」换算成相对文章卡片内容区的坐标：两个矩形取自同一套坐标系，差值不受页面横向位移影响 */
    const scrollEl = articleScrollRef.current;
    const cardBase = scrollEl
      ? (() => {
          const b = scrollEl.getBoundingClientRect();
          return {
            left: b.left + scrollEl.clientLeft - scrollEl.scrollLeft,
            top: b.top + scrollEl.clientTop - scrollEl.scrollTop,
          };
        })()
      : { left: 0, top: 0 };
    selectionTextSnapshotRef.current = text;
    setTextSelectionUi({
      text,
      left,
      top,
      highlightRects: lineRects.map((r) => ({
        left: r.left - cardBase.left,
        top: r.top - cardBase.top,
        width: r.width,
        height: r.height,
      })),
    });

    const narrow =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches;
    const scrollParent = articleScrollRef.current;
    if (narrow && scrollParent) {
      requestAnimationFrame(() => {
        scrollRectIntoScrollContainer(scrollParent, anchorRect, {
          paddingTop: 56,
          ensureGapBottom: SELECTION_POPOVER_H + SELECTION_POPOVER_GAP + 16,
          behavior: "smooth",
        });
      });
    }
  }, []);

  const updateSelectionPopover = useCallback(() => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) {
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
      return;
    }
    showSelectionUiForRange(sel.getRangeAt(0));
  }, [showSelectionUiForRange]);

  const tryTapSelectWordAtPoint = useCallback(
    (clientX: number, clientY: number, target: EventTarget | null): boolean => {
      const narrow =
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 767px)").matches;
      if (!narrow) return false;

      const root = articleRef.current;
      if (!root) return false;

      const el =
        target instanceof Element
          ? target
          : target instanceof Node
            ? (target.parentElement ?? null)
            : null;
      if (isArticleLearningHighlightTarget(el)) return false;
      if (el && selectionPopoverRef.current?.contains(el)) return false;

      const caret = getCaretRangeFromPoint(clientX, clientY);
      if (!caret || !root.contains(caret.commonAncestorContainer)) return false;

      const wordRange = expandRangeToGermanWord(caret);
      if (!wordRange) return false;

      const word = wordRange.toString().trim();
      if (!word || !GERMAN_WORD_CHAR_RE.test(word)) return false;

      const sel = window.getSelection();
      if (!sel) return false;
      sel.removeAllRanges();
      sel.addRange(wordRange);
      showSelectionUiForRange(wordRange);
      return true;
    },
    [showSelectionUiForRange],
  );

  const scheduleSelectionPopoverUpdate = useCallback(
    (delayMs = 0) => {
      if (selectionPopoverTimerRef.current !== null) {
        clearTimeout(selectionPopoverTimerRef.current);
      }
      selectionPopoverTimerRef.current = setTimeout(() => {
        selectionPopoverTimerRef.current = null;
        if (selectionGestureActiveRef.current) return;
        requestAnimationFrame(updateSelectionPopover);
      }, delayMs);
    },
    [updateSelectionPopover],
  );

  const handleArticlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!selectionGestureActiveRef.current) return;
      const start = pointerTapStartRef.current;
      if (!start) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (
        dx * dx + dy * dy >=
        DRAG_HIGHLIGHT_PASSTHROUGH_PX * DRAG_HIGHLIGHT_PASSTHROUGH_PX
      ) {
        setLearningHighlightPassthrough(true);
      }
    },
    [],
  );

  const handleArticlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      selectionGestureActiveRef.current = true;
      setLearningHighlightPassthrough(false);
      pointerTapStartRef.current = {
        x: event.clientX,
        y: event.clientY,
        t: Date.now(),
      };
      if (selectionPopoverTimerRef.current !== null) {
        clearTimeout(selectionPopoverTimerRef.current);
        selectionPopoverTimerRef.current = null;
      }
      setTextSelectionUi(null);
      selectionTextSnapshotRef.current = null;
    },
    [],
  );

  const handleArticlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      selectionGestureActiveRef.current = false;
      setLearningHighlightPassthrough(false);
      const narrow =
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 767px)").matches;
      const start = pointerTapStartRef.current;
      pointerTapStartRef.current = null;

      if (narrow && start) {
        const sel = window.getSelection();
        const root = articleRef.current;
        if (sel && sel.rangeCount > 0 && !sel.isCollapsed && root) {
          const r = sel.getRangeAt(0);
          if (root.contains(r.commonAncestorContainer)) {
            const existing = sel.toString().trim();
            if (existing.length > 0) {
              scheduleSelectionPopoverUpdate(0);
              return;
            }
          }
        }

        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        const moved2 = dx * dx + dy * dy;
        if (
          moved2 <= TAP_SELECT_MOVE_PX * TAP_SELECT_MOVE_PX &&
          Date.now() - start.t <= TAP_SELECT_MAX_MS &&
          tryTapSelectWordAtPoint(event.clientX, event.clientY, event.target)
        ) {
          return;
        }
      }

      scheduleSelectionPopoverUpdate(narrow ? 120 : 0);
    },
    [scheduleSelectionPopoverUpdate, tryTapSelectWordAtPoint],
  );

  useEffect(() => {
    const endHighlightPassthrough = () => {
      selectionGestureActiveRef.current = false;
      setLearningHighlightPassthrough(false);
    };
    window.addEventListener("pointerup", endHighlightPassthrough);
    window.addEventListener("pointercancel", endHighlightPassthrough);
    return () => {
      window.removeEventListener("pointerup", endHighlightPassthrough);
      window.removeEventListener("pointercancel", endHighlightPassthrough);
    };
  }, []);

  useEffect(() => {
    const onSelectionChange = () => {
      const narrow =
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 767px)").matches;
      if (narrow && selectionGestureActiveRef.current) return;
      if (narrow) return;
      scheduleSelectionPopoverUpdate(40);
    };
    document.addEventListener("selectionchange", onSelectionChange);
    return () =>
      document.removeEventListener("selectionchange", onSelectionChange);
  }, [scheduleSelectionPopoverUpdate]);

  useEffect(() => {
    return () => {
      if (selectionPopoverTimerRef.current !== null) {
        clearTimeout(selectionPopoverTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onScroll = () => {
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
    };
    window.addEventListener("scroll", onScroll, true);
    return () => window.removeEventListener("scroll", onScroll, true);
  }, []);

  useEffect(() => {
    const onPointerDown = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (selectionPopoverRef.current?.contains(target)) return;
      if (articleRef.current?.contains(target)) return;
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("touchstart", onPointerDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("touchstart", onPointerDown);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (flashTimeoutRef.current !== null) {
        clearTimeout(flashTimeoutRef.current);
      }
      if (touchPeekTimeoutRef.current !== null) {
        clearTimeout(touchPeekTimeoutRef.current);
      }
      if (flashOccurrenceTimeoutRef.current !== null) {
        clearTimeout(flashOccurrenceTimeoutRef.current);
      }
    };
  }, []);

  function runMetaListKind(m: RunMeta): "vocab" | "grammar" {
    return m.kind === "ai_vocab" || m.kind === "user_vocab"
      ? "vocab"
      : "grammar";
  }

  const listHighlightTarget = hoveredListItemId ?? touchPeekItemId;

  function triggerTouchPeek(kind: "vocab" | "grammar", id: string) {
    if (typeof window === "undefined") return;
    if (!window.matchMedia("(hover: none)").matches) return;
    setTouchPeekItemId({ kind, id });
    if (touchPeekTimeoutRef.current !== null) {
      clearTimeout(touchPeekTimeoutRef.current);
    }
    touchPeekTimeoutRef.current = setTimeout(() => {
      setTouchPeekItemId(null);
      touchPeekTimeoutRef.current = null;
    }, 2200);
  }

  /** 语法侧：同一 occurrenceId 在文中可能对应多处 `data-range-id`；词汇仍只传 occurrenceId。 */
  const scrollArticleToOccurrence = useCallback(
    (
      occurrenceId: string,
      disambiguateRange?: { start: number; end: number },
      articleScrollOptions?: { ensureGapBottom?: number },
    ) => {
    const articleRoot = articleRef.current;
    const scrollParent = articleScrollRef.current;
    if (!articleRoot) return;
    const safeId =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(occurrenceId)
        : occurrenceId.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    let el: HTMLElement | null = null;
    if (
      disambiguateRange &&
      Number.isFinite(disambiguateRange.start) &&
      Number.isFinite(disambiguateRange.end)
    ) {
      const rk = `${disambiguateRange.start}-${disambiguateRange.end}`;
      el = articleRoot.querySelector<HTMLElement>(
        `[data-occurrence-id="${safeId}"][data-range-id="${rk}"]`,
      );
    }
    if (!el) {
      el = articleRoot.querySelector<HTMLElement>(
        `[data-occurrence-id="${safeId}"]`,
      );
    }
    if (!el) return;
    if (scrollParent && scrollParent.contains(el)) {
      scrollElementIntoScrollContainer(scrollParent, el, {
        paddingTop: 80,
        behavior: "smooth",
        ensureGapBottom: articleScrollOptions?.ensureGapBottom,
      });
    } else {
      el.scrollIntoView({ block: "center", behavior: "smooth" });
    }
    setFlashOccurrenceId(occurrenceId);
    if (flashOccurrenceTimeoutRef.current !== null) {
      clearTimeout(flashOccurrenceTimeoutRef.current);
    }
    flashOccurrenceTimeoutRef.current = setTimeout(() => {
      setFlashOccurrenceId(null);
      flashOccurrenceTimeoutRef.current = null;
    }, 1400);
  },
  []);

  const triggerFlashPulse = useCallback(
    (kind: "vocab" | "grammar", id: string) => {
      setFlashPulse({ kind, id });
      if (flashTimeoutRef.current !== null) {
        clearTimeout(flashTimeoutRef.current);
      }
      flashTimeoutRef.current = setTimeout(() => {
        setFlashPulse(null);
        flashTimeoutRef.current = null;
      }, 1800);
    },
    [],
  );

  const applyVocabSelection = useCallback(
    (itemId: string, occurrenceId?: string) => {
      setVocabSelection({ itemId, occurrenceId });
      setTab("vocab");
      pendingPanelScrollRef.current = { kind: "vocab", id: itemId };
      triggerFlashPulse("vocab", itemId);
      const item = vocabById[itemId];
      const occId =
        occurrenceId && item?.occurrences.some((o) => o.id === occurrenceId)
          ? occurrenceId
          : item?.occurrences[0]?.id;
      if (occId) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            scrollArticleToOccurrence(occId);
          });
        });
      }
    },
    [triggerFlashPulse, scrollArticleToOccurrence, vocabById],
  );

  const selectVocabItem = useCallback(
    (itemId: string, occurrenceId?: string) => {
      if (vocabById[itemId]) {
        applyVocabSelection(itemId, occurrenceId);
        return;
      }
      pendingVocabSelectRef.current = { itemId, occurrenceId };
    },
    [applyVocabSelection, vocabById],
  );

  const applyGrammarSelection = useCallback(
    (itemId: string, occurrenceId?: string) => {
      clearNativeSelection();
      selectionTextSnapshotRef.current = null;
      setTextSelectionUi(null);
      setGrammarSelection({ itemId, occurrenceId });
      setTab("grammar");
      pendingPanelScrollRef.current = { kind: "grammar", id: itemId };
      triggerFlashPulse("grammar", itemId);
    },
    [clearNativeSelection, triggerFlashPulse],
  );

  const selectGrammarItem = useCallback(
    (
      itemId: string,
      occurrenceId?: string,
      opts?: { normalizedKey?: string },
    ) => {
      if (grammarById[itemId]) {
        applyGrammarSelection(itemId, occurrenceId);
        return;
      }
      pendingGrammarSelectRef.current = {
        itemId,
        occurrenceId,
        normalizedKey: opts?.normalizedKey,
      };
    },
    [applyGrammarSelection, grammarById],
  );

  useEffect(() => {
    const focus = resolveReaderFocus(initialFocus);
    if (!focus) return;
    const focusKey = `${focus.kind}:${focus.itemId ?? ""}:${
      focus.occurrenceId ?? ""
    }`;
    if (lastAppliedInitialFocusRef.current === focusKey) return;

    if (focus.kind === "vocab") {
      const target = vocabularyItems.find(
        (v) =>
          v.id === focus.itemId ||
          v.dbItemId === focus.itemId ||
          v.occurrences.some((o) => o.id === focus.occurrenceId),
      );
      if (!target) return;
      const occurrence =
        target.occurrences.find((o) => o.id === focus.occurrenceId) ??
        target.occurrences[0];
      const current = vocabSelectionRef.current;
      if (
        current?.itemId === target.id &&
        current.occurrenceId === occurrence?.id
      ) {
        lastAppliedInitialFocusRef.current = focusKey;
        return;
      }
      selectVocabItem(target.id, occurrence?.id);
      if (occurrence) {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            scrollArticleToOccurrence(occurrence.id);
          });
        });
      }
      lastAppliedInitialFocusRef.current = focusKey;
      return;
    }

    const target = grammarItems.find(
      (g) =>
        g.id === focus.itemId ||
        g.dbItemId === focus.itemId ||
        g.occurrences.some((o) => o.id === focus.occurrenceId),
    );
    if (!target) return;
    const occurrence =
      target.occurrences.find((o) => o.id === focus.occurrenceId) ??
      target.occurrences[0];
    const currentGrammar = grammarSelectionRef.current;
    if (
      currentGrammar?.itemId === target.id &&
      currentGrammar.occurrenceId === occurrence?.id
    ) {
      lastAppliedInitialFocusRef.current = focusKey;
      return;
    }
    selectGrammarItem(target.id, occurrence?.id);
    if (occurrence) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          scrollArticleToOccurrence(
            occurrence.id,
            occurrence.start_offset !== undefined &&
              occurrence.end_offset !== undefined
              ? {
                  start: occurrence.start_offset,
                  end: occurrence.end_offset,
                }
              : undefined,
          );
        });
      });
    }
    lastAppliedInitialFocusRef.current = focusKey;
  }, [
    grammarItems,
    initialFocus,
    scrollArticleToOccurrence,
    selectGrammarItem,
    selectVocabItem,
    vocabularyItems,
  ]);

  /** 把当前打开的词写进地址栏。关闭详情时清掉，总库深链在详情打开前不会被清。 */
  useEffect(() => {
    if (tab === "questions") return;
    const kind = tab === "grammar" ? "grammar" : "vocab";
    const selection = kind === "grammar" ? grammarSelection : vocabSelection;
    if (!selection) {
      if (hadOpenFocusRef.current) {
        writeReaderFocusToCurrentUrl(null);
        hadOpenFocusRef.current = false;
      }
      return;
    }
    const item =
      kind === "grammar"
        ? grammarById[selection.itemId]
        : vocabById[selection.itemId];
    if (!item) return;
    hadOpenFocusRef.current = true;
    writeReaderFocusToCurrentUrl({
      kind,
      itemId: item.dbItemId ?? item.id,
      occurrenceId: selection.occurrenceId,
    });
  }, [grammarById, grammarSelection, tab, vocabById, vocabSelection]);

  useEffect(() => {
    setVocabEnrichError(null);
    setVocabEnrichErrorItemId(null);
  }, [vocabSelection?.itemId]);

  useEffect(() => {
    setGrammarEnrichError(null);
    setGrammarEnrichErrorItemId(null);
  }, [grammarSelection?.itemId]);

  const grammarDrawerScrollKeyRef = useRef<string | null>(null);
  /** 窄屏打开语法详情抽屉时，把对应高亮滚到抽屉上方，避免蓝/紫条被挡；抽屉遮罩不拦截触摸，便于继续在课文里选词。同一选中项的数据刷新不再滚。 */
  useEffect(() => {
    if (!grammarSelection) {
      grammarDrawerScrollKeyRef.current = null;
      return;
    }
    const scrollKey = `${grammarSelection.itemId}:${grammarSelection.occurrenceId ?? ""}`;
    if (grammarDrawerScrollKeyRef.current === scrollKey) return;
    const narrow =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches;
    if (!narrow) return;
    const item = grammarById[grammarSelection.itemId];
    if (!item) return;
    const occ =
      item.occurrences.find((o) => o.id === grammarSelection.occurrenceId) ??
      item.occurrences[0];
    if (!occ) return;
    grammarDrawerScrollKeyRef.current = scrollKey;
    const range =
      occ.start_offset !== undefined && occ.end_offset !== undefined
        ? { start: occ.start_offset, end: occ.end_offset }
        : undefined;
    const reserve =
      typeof window !== "undefined"
        ? Math.min(Math.round(window.innerHeight * 0.48), 380)
        : 320;
    const tid = window.setTimeout(() => {
      scrollArticleToOccurrence(occ.id, range, {
        ensureGapBottom: reserve,
      });
    }, 100);
    return () => window.clearTimeout(tid);
  }, [grammarSelection, grammarById, scrollArticleToOccurrence]);

  const vocabDrawerScrollKeyRef = useRef<string | null>(null);
  /** 词汇详情抽屉同理：滚到抽屉上方留白。同一选中项的数据刷新不再滚。 */
  useEffect(() => {
    if (!vocabSelection) {
      vocabDrawerScrollKeyRef.current = null;
      return;
    }
    const scrollKey = `${vocabSelection.itemId}:${vocabSelection.occurrenceId ?? ""}`;
    if (vocabDrawerScrollKeyRef.current === scrollKey) return;
    const narrow =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches;
    if (!narrow) return;
    const item = vocabById[vocabSelection.itemId];
    if (!item) return;
    const occ =
      item.occurrences.find((o) => o.id === vocabSelection.occurrenceId) ??
      item.occurrences[0];
    if (!occ) return;
    vocabDrawerScrollKeyRef.current = scrollKey;
    const tid = window.setTimeout(() => {
      scrollArticleToOccurrence(occ.id, undefined, {
        ensureGapBottom:
          typeof window !== "undefined"
            ? Math.min(Math.round(window.innerHeight * 0.48), 380)
            : 320,
      });
    }, 100);
    return () => window.clearTimeout(tid);
  }, [vocabSelection, vocabById, scrollArticleToOccurrence]);

  /** 手机打开底部详情时：把课文卡片滚回视区顶部，避免页面被「下方词汇列表」顶走 */
  useEffect(() => {
    const narrow =
      typeof window !== "undefined" &&
      window.matchMedia("(max-width: 767px)").matches;
    if (!narrow) return;
    if (!vocabSelection && !grammarSelection) return;
    const tid = window.setTimeout(() => {
      articleScrollRef.current?.scrollIntoView({
        block: "start",
        behavior: "smooth",
      });
    }, 40);
    return () => window.clearTimeout(tid);
  }, [vocabSelection, grammarSelection]);

  useEffect(() => {
    setVocabDeepNoteError(null);
    setVocabDeepNoteNotice(null);
  }, [vocabSelection?.itemId]);

  useEffect(() => {
    setGrammarDeepNoteError(null);
    setGrammarDeepNoteNotice(null);
  }, [grammarSelection?.itemId]);

  useEffect(() => {
    const pending = pendingGrammarSelectRef.current;
    if (!pending) return;

    let resolvedId = pending.itemId;
    if (!grammarById[resolvedId] && pending.normalizedKey) {
      const byKey = grammarItemsEffective.find(
        (g) => g.normalized_key === pending.normalizedKey,
      );
      if (byKey) resolvedId = byKey.id;
    }
    const item = grammarById[resolvedId];
    if (!item) return;

    pendingGrammarSelectRef.current = null;
    let occId = pending.occurrenceId;
    if (occId && !item.occurrences.some((o) => o.id === occId)) {
      occId = item.occurrences.at(-1)?.id ?? occId;
    }
    applyGrammarSelection(resolvedId, occId);
  }, [grammarItemsEffective, grammarById, applyGrammarSelection]);

  useEffect(() => {
    const pending = pendingVocabSelectRef.current;
    if (!pending) return;

    let resolvedId = pending.itemId;
    if (!vocabById[resolvedId] && pending.normalizedKey) {
      const byKey = vocabularyItems.find(
        (v) => v.normalized_key === pending.normalizedKey,
      );
      if (byKey) resolvedId = byKey.id;
    }
    const item = vocabById[resolvedId];
    if (!item) return;

    pendingVocabSelectRef.current = null;
    let occId = pending.occurrenceId;
    if (occId && !item.occurrences.some((o) => o.id === occId)) {
      occId = item.occurrences.at(-1)?.id ?? occId;
    }
    applyVocabSelection(resolvedId, occId);
  }, [vocabularyItems, vocabById, applyVocabSelection]);

  function formatDeepNoteUpdatedAt(v: string | null | undefined): string {
    if (!v) return "";
    const d = new Date(v);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleString("zh-Hans", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  async function readClipboardTextForDeepNote(): Promise<string | null> {
    if (
      typeof navigator === "undefined" ||
      !navigator.clipboard ||
      typeof navigator.clipboard.readText !== "function"
    ) {
      return null;
    }
    const text = await navigator.clipboard.readText();
    return text.trim() ? text : null;
  }

  async function pasteVocabDeepNoteFromClipboard(itemId: string) {
    setVocabDeepNoteError(null);
    setVocabDeepNoteNotice(null);
    try {
      const text = await readClipboardTextForDeepNote();
      if (!text) {
        setVocabDeepNoteError("剪贴板为空，或当前浏览器不允许读取剪贴板。");
        return;
      }
      setVocabDeepNoteDrafts((prev) => ({
        ...prev,
        [itemId]: normalizeDeepNoteMarkdown(text),
      }));
      setVocabDeepNoteNotice("已从剪贴板读取并整理格式，请确认后保存。");
    } catch {
      setVocabDeepNoteError("读取剪贴板失败，请手动粘贴外部 AI 的回答。");
    }
  }

  async function pasteGrammarDeepNoteFromClipboard(itemId: string) {
    setGrammarDeepNoteError(null);
    setGrammarDeepNoteNotice(null);
    try {
      const text = await readClipboardTextForDeepNote();
      if (!text) {
        setGrammarDeepNoteError("剪贴板为空，或当前浏览器不允许读取剪贴板。");
        return;
      }
      setGrammarDeepNoteDrafts((prev) => ({
        ...prev,
        [itemId]: normalizeDeepNoteMarkdown(text),
      }));
      setGrammarDeepNoteNotice("已从剪贴板读取并整理格式，请确认后保存。");
    } catch {
      setGrammarDeepNoteError("读取剪贴板失败，请手动粘贴外部 AI 的回答。");
    }
  }

  async function saveVocabDeepNote(item: ArticleVocabItem, note: string) {
    if (!persistEnabled || !persistUserId || !item.dbItemId) {
      setVocabDeepNoteError("该词条尚未保存到云端，无法保存深度笔记。");
      return;
    }
    setVocabDeepNoteSavingId(item.id);
    setVocabDeepNoteError(null);
    setVocabDeepNoteNotice(null);
    try {
      const normalizedNote = normalizeDeepNoteMarkdown(note);
      const sb = getSupabaseBrowserClient();
      const { note: savedNote, updatedAt, error } =
        await updateVocabularyItemDeepNote(
          sb,
          persistUserId,
          item.dbItemId,
          normalizedNote,
        );
      if (error) {
        setVocabDeepNoteError(error);
        return;
      }
      setVocabularyItems((prev) =>
        prev.map((v) =>
          v.id === item.id
            ? {
                ...v,
                user_deep_note: savedNote,
                user_deep_note_updated_at: updatedAt,
              }
            : v,
        ),
      );
      setVocabDeepNoteDrafts((prev) => ({ ...prev, [item.id]: savedNote ?? "" }));
      setVocabDeepNoteNotice(savedNote ? "深度笔记已保存。" : "深度笔记已清空。");
    } catch (e: unknown) {
      setVocabDeepNoteError(formatSupabaseOrUnknownError(e));
    } finally {
      setVocabDeepNoteSavingId(null);
    }
  }

  async function saveGrammarDeepNote(item: ArticleGrammarItem, note: string) {
    if (!persistEnabled || !persistUserId || !item.dbItemId) {
      setGrammarDeepNoteError("该语法项尚未保存到云端，无法保存深度笔记。");
      return;
    }
    setGrammarDeepNoteSavingId(item.id);
    setGrammarDeepNoteError(null);
    setGrammarDeepNoteNotice(null);
    try {
      const normalizedNote = normalizeDeepNoteMarkdown(note);
      const sb = getSupabaseBrowserClient();
      const { note: savedNote, updatedAt, error } =
        await updateGrammarItemDeepNote(
          sb,
          persistUserId,
          item.dbItemId,
          normalizedNote,
        );
      if (error) {
        setGrammarDeepNoteError(error);
        return;
      }
      setGrammarItems((prev) =>
        prev.map((g) =>
          g.id === item.id
            ? {
                ...g,
                user_deep_note: savedNote,
                user_deep_note_updated_at: updatedAt,
              }
            : g,
        ),
      );
      setGrammarDeepNoteDrafts((prev) => ({
        ...prev,
        [item.id]: savedNote ?? "",
      }));
      setGrammarDeepNoteNotice(savedNote ? "深度笔记已保存。" : "深度笔记已清空。");
    } catch (e: unknown) {
      setGrammarDeepNoteError(formatSupabaseOrUnknownError(e));
    } finally {
      setGrammarDeepNoteSavingId(null);
    }
  }

  useEffect(() => {
    if (selectedVocabItem?.mastery_status === "mastered") {
      setShowMasteredVocab(true);
    } else if (selectedVocabItem?.mastery_status === "ignored") {
      setShowIgnoredVocab(true);
    }
  }, [selectedVocabItem?.id, selectedVocabItem?.mastery_status]);

  useEffect(() => {
    if (selectedGrammarItem?.mastery_status === "mastered") {
      setShowMasteredGrammar(true);
    } else if (selectedGrammarItem?.mastery_status === "ignored") {
      setShowIgnoredGrammar(true);
    }
  }, [selectedGrammarItem?.id, selectedGrammarItem?.mastery_status]);

  const handleEnrichVocabForItem = useCallback(
    async (itemId: string, opts?: { regenerate?: boolean }) => {
      if (!persistEnabled || !persistArticleId) return;
      const v = vocabularyItems.find((x) => x.id === itemId);
      if (!v?.dbItemId || v.source !== "user_added") {
        return;
      }
      const regenerate = opts?.regenerate === true;
      if (regenerate) {
        if (!vocabExplanationsComplete(v)) return;
        if (typeof window !== "undefined" && !window.confirm(CONFIRM_AI_REGENERATE_ZH)) {
          return;
        }
      } else if (!vocabNeedsAiEnrichEntry(v)) {
        return;
      }
      setVocabEnrichLoadingId(v.id);
      setVocabEnrichError(null);
      setVocabEnrichErrorItemId(null);
      try {
        const sb = getSupabaseBrowserClient();
        const {
          data: { session },
        } = await sb.auth.getSession();
        const token = session?.access_token;
        if (!token) {
          setVocabEnrichError("请先登录后再试。");
          setVocabEnrichErrorItemId(v.id);
          return;
        }
        const res = await fetch("/api/enrich-vocabulary", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            articleId: persistArticleId,
            vocabularyItemId: v.dbItemId,
            userLevel: enrichLevelEffective,
          }),
        });
        const data: unknown = await res.json().catch(() => null);
        if (!data || typeof data !== "object") {
          setVocabEnrichError(`请求失败（${res.status}）`);
          setVocabEnrichErrorItemId(v.id);
          return;
        }
        const d = data as Record<string, unknown>;
        if (d.ok !== true) {
          const err =
            typeof d.error === "string"
              ? d.error
              : "补充失败，请稍后重试。";
          setVocabEnrichError(err);
          setVocabEnrichErrorItemId(v.id);
          return;
        }
        const lev = d.level_estimate;
        if (
          typeof lev !== "string" ||
          !["A1", "A2", "B1", "B2", "C1", "C2"].includes(lev)
        ) {
          setVocabEnrichError("返回数据异常（水平）。");
          setVocabEnrichErrorItemId(v.id);
          return;
        }
        setVocabularyItems((prev) =>
          prev.map((it) =>
            it.id === v.id
              ? mergeVocabFromEnrichmentApi(it, {
                  canonical_form: String(d.canonical_form ?? ""),
                  surface_form: String(d.surface_form ?? ""),
                  zh_meaning: String(d.zh_meaning ?? ""),
                  simple_de_explanation: String(d.simple_de_explanation ?? ""),
                  part_of_speech: String(d.part_of_speech ?? ""),
                  level_estimate: lev as CefrLevel,
                  reason_for_selection: String(d.reason_for_selection ?? ""),
                  example_sentence: String(d.example_sentence ?? ""),
                })
              : it,
          ),
        );
      } catch (e: unknown) {
        setVocabEnrichError(
          e instanceof Error ? e.message : "网络错误，请稍后重试。",
        );
        setVocabEnrichErrorItemId(itemId);
      } finally {
        setVocabEnrichLoadingId(null);
      }
    },
    [vocabularyItems, persistEnabled, persistArticleId, enrichLevelEffective],
  );

  const handleEnrichGrammarForItem = useCallback(
    async (itemId: string, opts?: { regenerate?: boolean }) => {
      if (!persistEnabled || !persistArticleId) return;
      const g = grammarItems.find((x) => x.id === itemId);
      if (!g?.dbItemId || g.source !== "user_added") {
        return;
      }
      const regenerate = opts?.regenerate === true;
      if (regenerate) {
        if (!grammarExplanationsComplete(g)) return;
        if (typeof window !== "undefined" && !window.confirm(CONFIRM_AI_REGENERATE_ZH)) {
          return;
        }
      } else if (!grammarNeedsAiEnrichEntry(g)) {
        return;
      }
      setGrammarEnrichLoadingId(g.id);
      setGrammarEnrichError(null);
      setGrammarEnrichErrorItemId(null);
      try {
        const sb = getSupabaseBrowserClient();
        const {
          data: { session },
        } = await sb.auth.getSession();
        const token = session?.access_token;
        if (!token) {
          setGrammarEnrichError("请先登录后再试。");
          setGrammarEnrichErrorItemId(g.id);
          return;
        }
        const res = await fetch("/api/enrich-grammar", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            articleId: persistArticleId,
            grammarItemId: g.dbItemId,
            userLevel: enrichLevelEffective,
          }),
        });
        const data: unknown = await res.json().catch(() => null);
        if (!data || typeof data !== "object") {
          setGrammarEnrichError(`请求失败（${res.status}）`);
          setGrammarEnrichErrorItemId(g.id);
          return;
        }
        const d = data as Record<string, unknown>;
        if (d.ok !== true) {
          const err =
            typeof d.error === "string"
              ? d.error
              : "补充失败，请稍后重试。";
          setGrammarEnrichError(err);
          setGrammarEnrichErrorItemId(g.id);
          return;
        }
        const lev = d.level_estimate;
        if (
          typeof lev !== "string" ||
          !["A1", "A2", "B1", "B2", "C1", "C2"].includes(lev)
        ) {
          setGrammarEnrichError("返回数据异常（水平）。");
          setGrammarEnrichErrorItemId(g.id);
          return;
        }
        setGrammarItems((prev) =>
          prev.map((it) =>
            it.id === g.id
              ? mergeGrammarFromEnrichmentApi(it, {
                  name_de: String(d.name_de ?? ""),
                  name_zh: String(d.name_zh ?? ""),
                  explanation_zh: String(d.explanation_zh ?? ""),
                  explanation_de_simple: String(d.explanation_de_simple ?? ""),
                  level_estimate: lev as CefrLevel,
                  reason_for_selection: String(d.reason_for_selection ?? ""),
                })
              : it,
          ),
        );
      } catch (e: unknown) {
        setGrammarEnrichError(
          e instanceof Error ? e.message : "网络错误，请稍后重试。",
        );
        setGrammarEnrichErrorItemId(itemId);
      } finally {
        setGrammarEnrichLoadingId(null);
      }
    },
    [grammarItems, persistEnabled, persistArticleId, enrichLevelEffective],
  );

  /** 自动补充队列：一次只跑一个；条目已不在列表（被删除）则丢弃 */
  useEffect(() => {
    if (!persistEnabled) return;
    if (vocabEnrichLoadingId || grammarEnrichLoadingId) return;
    if (autoEnrichVocabQueue.length > 0) {
      const [id, ...rest] = autoEnrichVocabQueue;
      setAutoEnrichVocabQueue(rest);
      if (vocabularyItems.some((v) => v.id === id)) {
        setAutoEnrichActiveId(id);
        void handleEnrichVocabForItem(id);
      }
      return;
    }
    if (autoEnrichGrammarQueue.length > 0) {
      const [id, ...rest] = autoEnrichGrammarQueue;
      setAutoEnrichGrammarQueue(rest);
      if (grammarItems.some((g) => g.id === id)) {
        setAutoEnrichActiveId(id);
        void handleEnrichGrammarForItem(id);
      }
    }
  }, [
    persistEnabled,
    vocabEnrichLoadingId,
    grammarEnrichLoadingId,
    autoEnrichVocabQueue,
    autoEnrichGrammarQueue,
    vocabularyItems,
    grammarItems,
    handleEnrichVocabForItem,
    handleEnrichGrammarForItem,
  ]);

  useEffect(() => {
    const pending = pendingPanelScrollRef.current;
    if (pending) {
      pendingPanelScrollRef.current = null;
    }

    const run = () => {
      const panel = sidePanelScrollRef.current;
      const narrow =
        typeof window !== "undefined" &&
        window.matchMedia("(max-width: 767px)").matches;

      /** 仅在有 pending（文中/列表选中）时滚右侧面板 occurrence */
      if (pending && !narrow) {
        const map =
          pending.kind === "vocab" ? vocabItemRefs : grammarItemRefs;
        const el = map.current.get(pending.id);
        if (el && panel) {
          scrollElementIntoScrollContainer(panel, el, {
            paddingTop: 24,
            behavior: "smooth",
            align: "center",
          });
        } else if (el) {
          el.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      }
    };

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        run();
        setTimeout(run, 0);
        setTimeout(run, 80);
      });
    });
  }, [tab, vocabularyItems, grammarItems, vocabSelection, grammarSelection]);

  const setVocabMastery = useCallback(
    (uiItemId: string, status: MasteryStatus) => {
      setVocabularyItems((items) => {
        const target = items.find((x) => x.id === uiItemId);
        const dbId = target?.dbItemId ?? null;

        if (persistEnabled && persistUserId) {
          if (!dbId) {
            queueMicrotask(() =>
              emitPersistError("该词条尚未保存到云端，无法同步状态。"),
            );
          } else {
            queueMicrotask(() => {
              void (async () => {
                const sb = getSupabaseBrowserClient();
                const { error } = await updateVocabularyItemMastery(
                  sb,
                  persistUserId,
                  dbId,
                  status,
                );
                if (error)
                  emitPersistError(`词汇状态保存失败：${error}`);
              })();
            });
          }
        }

        return items.map((x) =>
          x.id === uiItemId ? { ...x, mastery_status: status } : x,
        );
      });
    },
    [emitPersistError, persistEnabled, persistUserId],
  );

  const setGrammarMastery = useCallback(
    (uiItemId: string, status: MasteryStatus) => {
      setGrammarItems((items) => {
        const target = items.find((x) => x.id === uiItemId);
        const dbId = target?.dbItemId ?? null;

        if (persistEnabled && persistUserId) {
          if (!dbId) {
            queueMicrotask(() =>
              emitPersistError("该语法条目尚未保存到云端，无法同步状态。"),
            );
          } else {
            queueMicrotask(() => {
              void (async () => {
                const sb = getSupabaseBrowserClient();
                const { error } = await updateGrammarItemMastery(
                  sb,
                  persistUserId,
                  dbId,
                  status,
                );
                if (error)
                  emitPersistError(`语法状态保存失败：${error}`);
              })();
            });
          }
        }

        return items.map((x) =>
          x.id === uiItemId ? { ...x, mastery_status: status } : x,
        );
      });
    },
    [emitPersistError, persistEnabled, persistUserId],
  );

  const requestDeleteVocabItem = useCallback(
    (item: ArticleVocabItem) => {
      if (!window.confirm(DELETE_LEARNING_ITEM_CONFIRM_ZH)) return;
      void (async () => {
        const id = item.id;
        if (
          !persistEnabled ||
          !persistArticleId ||
          !persistUserId ||
          !item.dbItemId
        ) {
          setVocabularyItems((prev) => prev.filter((x) => x.id !== id));
          setVocabSelection((sel) => (sel?.itemId === id ? null : sel));
          return;
        }
        setVocabDeletingId(id);
        try {
          const sb = getSupabaseBrowserClient();
          const { error } = await deleteArticleVocabularyItemOccurrences(sb, {
            userId: persistUserId,
            articleId: persistArticleId,
            vocabularyItemId: item.dbItemId,
          });
          if (error) {
            emitPersistError(`删除词汇失败：${error}`);
            return;
          }
          setVocabularyItems((prev) => prev.filter((x) => x.id !== id));
          setVocabSelection((sel) => (sel?.itemId === id ? null : sel));
        } finally {
          setVocabDeletingId(null);
        }
      })();
    },
    [emitPersistError, persistArticleId, persistEnabled, persistUserId],
  );

  const requestDeleteGrammarItem = useCallback(
    (item: ArticleGrammarItem) => {
      if (!window.confirm(DELETE_LEARNING_ITEM_CONFIRM_ZH)) return;
      void (async () => {
        const id = item.id;
        if (
          !persistEnabled ||
          !persistArticleId ||
          !persistUserId ||
          !item.dbItemId
        ) {
          setGrammarItems((prev) => prev.filter((x) => x.id !== id));
          setGrammarSelection((sel) => (sel?.itemId === id ? null : sel));
          return;
        }
        setGrammarDeletingId(id);
        try {
          const sb = getSupabaseBrowserClient();
          const { error } = await deleteArticleGrammarItemOccurrences(sb, {
            userId: persistUserId,
            articleId: persistArticleId,
            grammarItemId: item.dbItemId,
          });
          if (error) {
            emitPersistError(`删除语法失败：${error}`);
            return;
          }
          setGrammarItems((prev) => prev.filter((x) => x.id !== id));
          setGrammarSelection((sel) => (sel?.itemId === id ? null : sel));
        } finally {
          setGrammarDeletingId(null);
        }
      })();
    },
    [emitPersistError, persistArticleId, persistEnabled, persistUserId],
  );

  useEffect(() => {
    setGrammarExternalPromptNotice(null);
  }, [selectedGrammarItem?.id]);

  useEffect(() => {
    setVocabExternalPromptNotice(null);
  }, [selectedVocabItem?.id]);

  const runGrammarExternalPrompt = useCallback(
    (openUrl: string | null) => {
      if (!selectedGrammarItem || !grammarSelection) return;
      const occ = selectedGrammarOccurrence;
      const nameParts = [
        selectedGrammarItem.name_zh,
        selectedGrammarItem.name_de,
      ]
        .map((s) => (typeof s === "string" ? s.trim() : ""))
        .filter(Boolean);
      const grammarName = nameParts.join(" / ");
      const prompt = (
        persistLanguage === "en"
          ? buildGrammarExternalDeepDivePromptEn
          : buildGrammarExternalDeepDivePrompt
      )({
        userLevel: enrichLevelEffective,
        grammarName,
        selectedText: occ?.surface_form ?? "",
        occurrenceSentence: grammarOccurrencePromptSentence(
          articlePlain,
          occ ?? { surface_form: "" },
        ),
        articleTitle: metaTitle,
        explanationZh: selectedGrammarItem.explanation_zh ?? "",
        explanationDeSimple: selectedGrammarItem.explanation_de_simple ?? "",
      });
      copyExternalPrompt(prompt, openUrl, setGrammarExternalPromptNotice);
    },
    [
      enrichLevelEffective,
      grammarSelection,
      articlePlain,
      metaTitle,
      persistLanguage,
      selectedGrammarItem,
      selectedGrammarOccurrence,
    ],
  );

  const runVocabExternalPrompt = useCallback(
    (openUrl: string | null) => {
      if (!selectedVocabItem || !vocabSelection) return;
      const occ = selectedVocabOccurrence;
      const displayTerm =
        selectedVocabItem.display_word?.trim() ||
        selectedVocabItem.lemma?.trim() ||
        "";
      const canonicalForm = selectedVocabItem.lemma?.trim() ?? "";
      const surfaceForm = occ?.surface_form?.trim() ?? "";
      const rawPos = (selectedVocabItem.part_of_speech ?? "").trim();
      const partOfSpeechOrItemType = rawPos
        ? `${posLabelZh(selectedVocabItem.part_of_speech)}（${rawPos}）`
        : "";
      const zhMeaning =
        selectedSense?.zh_meaning ?? selectedVocabItem.zh_meaning ?? "";
      const simpleDeExplanation =
        selectedSense?.simple_de_explanation ??
        selectedVocabItem.simple_de_explanation ??
        "";
      const lev = selectedVocabItem.level_estimate;
      const levelEstimate =
        lev != null && String(lev).trim() ? String(lev).trim() : "";
      const prompt = (
        persistLanguage === "en"
          ? buildVocabularyExternalDeepDivePromptEn
          : buildVocabularyExternalDeepDivePrompt
      )({
        userLevel: enrichLevelEffective,
        displayTerm,
        canonicalForm,
        surfaceForm,
        partOfSpeechOrItemType,
        articleTitle: metaTitle,
        occurrenceSentence: occ?.sentence ?? "",
        zhMeaning,
        simpleDeExplanation,
        levelEstimate,
      });
      copyExternalPrompt(prompt, openUrl, setVocabExternalPromptNotice);
    },
    [
      enrichLevelEffective,
      metaTitle,
      persistLanguage,
      selectedSense,
      selectedVocabItem,
      selectedVocabOccurrence,
      vocabSelection,
    ],
  );

  async function addVocabFromText(
    phraseTrimmed: string,
    domRange: Range | null,
  ) {
    const t = phraseTrimmed.trim();
    if (!t) return;
    const root = articleRef.current;
    const resolved = resolveUserHighlightInPlain(
      root,
      domRange,
      articlePlain,
      phraseTrimmed,
    );
    const surface = resolved?.surface ?? t;
    const { nextItems, itemId, occurrenceId } = mergeVocabOccurrence(
      vocabularyItems,
      articlePlain,
      surface,
      resolved,
    );
    const preItem = nextItems.find((v) => v.id === itemId);
    const preOcc = preItem?.occurrences.find((o) => o.id === occurrenceId);

    let merged = finalizeArticleVocabularyItems(nextItems, articlePlain);
    let selectItemId = itemId;
    let selectOccId = alignVocabOccurrenceIdAfterFinalize(
      itemId,
      nextItems,
      occurrenceId,
      merged,
    );

    const targetMerged = merged.find((v) => v.id === itemId);

    if (
      persistEnabled &&
      persistArticleId &&
      persistUserId &&
      targetMerged
    ) {
      const sb = getSupabaseBrowserClient();
      const { item: saved, error } = await persistManualVocabularyItem(sb, {
        userId: persistUserId,
        articleId: persistArticleId,
        articlePlain,
        language: persistLanguage,
        item: targetMerged,
        reactivateIfMastered: true,
      });
      if (error) {
        emitPersistError(`词汇保存失败：${error}`);
      } else if (saved) {
        merged = applyPersistedVocabToLocalItems(merged, saved);
        selectItemId = saved.id;
        if (readAutoEnrichOnAdd()) {
          setAutoEnrichVocabQueue((q) => enqueueUnique(q, saved.id));
        }
        selectOccId = alignVocabOccurrenceIdAfterPersist(
          preOcc,
          saved,
          selectOccId,
        );
      }
    }

    const selectTarget = merged.find((v) => v.id === selectItemId);
    pendingVocabSelectRef.current = {
      itemId: selectItemId,
      occurrenceId: selectOccId,
      normalizedKey: selectTarget?.normalized_key,
    };
    setVocabularyItems(merged);
    selectionTextSnapshotRef.current = null;
    setTextSelectionUi(null);
    clearNativeSelection();
  }

  async function addGrammarFromText(
    phraseTrimmed: string,
    domRange: Range | null,
  ) {
    const t = phraseTrimmed.trim();
    if (!t) return;
    const root = articleRef.current;
    const resolved = resolveUserHighlightInPlain(
      root,
      domRange,
      articlePlain,
      phraseTrimmed,
    );
    const surface = resolved?.surface ?? t;
    const { nextItems, itemId, occurrenceId } = resolved
      ? mergeGrammarOccurrence(
          grammarItems,
          articlePlain,
          surface,
          resolved,
        )
      : mergeGrammarFromFormText(grammarItems, articlePlain, surface);
    let merged = finalizeArticleGrammarItems(
      expandGrammarItemsWithRepeatedSurface(nextItems, articlePlain),
      articlePlain,
    );
    merged = dedupeGrammarItemsBySurfaceKey(merged);
    let selectItemId = itemId;
    let selectOccId = occurrenceId;

    const targetMerged = merged.find((g) => g.id === itemId);
    const prevOccSnapshot = targetMerged?.occurrences.find(
      (o) => o.id === occurrenceId,
    );

    if (
      persistEnabled &&
      persistArticleId &&
      persistUserId &&
      targetMerged
    ) {
      const sb = getSupabaseBrowserClient();
      const { item: saved, error } = await persistManualGrammarItem(sb, {
        userId: persistUserId,
        articleId: persistArticleId,
        articlePlain,
        language: persistLanguage,
        item: targetMerged,
      });
      if (error) {
        emitPersistError(`语法保存失败：${error}`);
      } else if (saved) {
        const finalizedSaved = finalizeArticleGrammarItems(
          [saved],
          articlePlain,
        )[0]!;
        merged = dedupeGrammarItemsBySurfaceKey(
          merged.map((g) =>
            g.normalized_key === saved.normalized_key ? finalizedSaved : g,
          ),
        );
        selectItemId = finalizedSaved.id;
        if (readAutoEnrichOnAdd()) {
          setAutoEnrichGrammarQueue((q) => enqueueUnique(q, finalizedSaved.id));
        }
        selectOccId = prevOccSnapshot
          ? saved.occurrences.find(
              (o) =>
                occurrencePositionKey(o) ===
                occurrencePositionKey(prevOccSnapshot),
            )?.id ??
            saved.occurrences[0]?.id ??
            occurrenceId
          : occurrenceId;
      }
    }

    setGrammarItems(merged);
    selectionTextSnapshotRef.current = null;
    setTextSelectionUi(null);
    clearNativeSelection();
    selectGrammarItem(selectItemId, selectOccId, {
      normalizedKey: targetMerged?.normalized_key,
    });
  }

  async function openGrammarExplainFromSelection() {
    const phrase = (
      textSelectionUi?.text ||
      selectionTextSnapshotRef.current ||
      ""
    ).trim();
    if (!phrase || !persistArticleId) return;
    grammarExplainDomRangeRef.current = cloneDomRangeInArticle();
    setGrammarExplainSelectedText(phrase);
    setGrammarExplainDraft("");
    setGrammarExplainDeSimple("");
    setGrammarExplainError(null);
    setGrammarExplainOpen(true);
    setGrammarExplainLoading(true);
    selectionTextSnapshotRef.current = null;
    setTextSelectionUi(null);
    clearNativeSelection();
    try {
      const sb = getSupabaseBrowserClient();
      const {
        data: { session },
      } = await sb.auth.getSession();
      const token = session?.access_token;
      if (!token) {
        setGrammarExplainError("请先登录后再试。");
        return;
      }
      const res = await fetch("/api/explain-grammar-selection", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          articleId: persistArticleId,
          selected_text: phrase,
        }),
      });
      const data: unknown = await res.json().catch(() => null);
      if (!data || typeof data !== "object") {
        setGrammarExplainError(`请求失败（${res.status}）`);
        return;
      }
      const d = data as Record<string, unknown>;
      if (d.ok !== true) {
        setGrammarExplainError(
          typeof d.error === "string" ? d.error : "语法解释失败，请稍后重试。",
        );
        return;
      }
      const explanation = d.explanation as GrammarExplainSelectionResult | undefined;
      if (!explanation || typeof explanation !== "object") {
        setGrammarExplainError("返回数据异常。");
        return;
      }
      setGrammarExplainDraft(formatGrammarExplainForMainField(explanation));
      setGrammarExplainDeSimple(
        typeof explanation.explanation_de_simple === "string"
          ? explanation.explanation_de_simple
          : "",
      );
    } catch (e: unknown) {
      setGrammarExplainError(
        e instanceof Error ? e.message : "语法解释请求异常。",
      );
    } finally {
      setGrammarExplainLoading(false);
    }
  }

  async function saveGrammarExplainToArticle() {
    const phrase = grammarExplainSelectedText.trim();
    const explanationZh = grammarExplainDraft.trim();
    if (!phrase || !explanationZh || !persistEnabled || !persistArticleId) {
      return;
    }
    setGrammarExplainSaving(true);
    setGrammarExplainError(null);
    try {
      const root = articleRef.current;
      const domRange = grammarExplainDomRangeRef.current;
      const resolved = resolveUserHighlightInPlain(
        root,
        domRange,
        articlePlain,
        phrase,
      );
      const surface = resolved?.surface ?? phrase;
      const { nextItems, itemId, occurrenceId } = resolved
        ? mergeGrammarOccurrence(grammarItems, articlePlain, surface, resolved)
        : mergeGrammarFromFormText(grammarItems, articlePlain, surface);
      let merged = finalizeArticleGrammarItems(
        expandGrammarItemsWithRepeatedSurface(nextItems, articlePlain),
        articlePlain,
      );
      merged = dedupeGrammarItemsBySurfaceKey(merged);
      merged = merged.map((g) =>
        g.id === itemId
          ? {
              ...g,
              explanation_zh: explanationZh,
              explanation_de_simple:
                grammarExplainDeSimple.trim() || g.explanation_de_simple,
              name_zh: "选区语法解释",
              needs_ai_enrichment: false,
            }
          : g,
      );
      let selectItemId = itemId;
      let selectOccId = occurrenceId;
      const targetMerged = merged.find((g) => g.id === itemId);
      const prevOccSnapshot = targetMerged?.occurrences.find(
        (o) => o.id === occurrenceId,
      );
      if (persistUserId && targetMerged) {
        const sb = getSupabaseBrowserClient();
        const { item: saved, error } = await persistManualGrammarItem(sb, {
          userId: persistUserId,
          articleId: persistArticleId,
          articlePlain,
          language: persistLanguage,
          item: targetMerged,
        });
        if (error) {
          emitPersistError(`语法保存失败：${error}`);
        } else if (saved) {
          const finalizedSaved = finalizeArticleGrammarItems(
            [saved],
            articlePlain,
          )[0]!;
          merged = dedupeGrammarItemsBySurfaceKey(
            merged.map((g) =>
              g.normalized_key === saved.normalized_key ? finalizedSaved : g,
            ),
          );
          selectItemId = finalizedSaved.id;
          if (readAutoEnrichOnAdd()) {
            setAutoEnrichGrammarQueue((q) => enqueueUnique(q, finalizedSaved.id));
          }
          selectOccId = prevOccSnapshot
            ? saved.occurrences.find(
                (o) =>
                  occurrencePositionKey(o) ===
                  occurrencePositionKey(prevOccSnapshot),
              )?.id ??
              saved.occurrences[0]?.id ??
              occurrenceId
            : occurrenceId;
        }
      }
      setGrammarItems(merged);
      setGrammarExplainOpen(false);
      grammarExplainDomRangeRef.current = null;
      selectGrammarItem(selectItemId, selectOccId, {
        normalizedKey: targetMerged?.normalized_key,
      });
    } finally {
      setGrammarExplainSaving(false);
    }
  }

  function cloneDomRangeInArticle(): Range | null {
    const root = articleRef.current;
    const sel = window.getSelection();
    if (!root || !sel?.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!root.contains(r.commonAncestorContainer)) return null;
    return r.cloneRange();
  }

  function onPopoverSpeak() {
    const phrase =
      textSelectionUi?.text ?? selectionTextSnapshotRef.current ?? "";
    if (!phrase) return;
    const ok = speakGerman(phrase, LEARNING_LANGUAGE_LOCALE[persistLanguage]);
    if (!ok && typeof window !== "undefined") {
      window.alert("当前浏览器暂不支持发音。");
    }
  }

  const showMobileSheet =
    (tab === "vocab" && Boolean(vocabSelection)) ||
    (tab === "grammar" && Boolean(grammarSelection));

  const vocabDetailOnly = (
    <div className="space-y-4">
      {selectedVocabItem ? (
        <Card
          className="border-emerald-200/80 dark:border-emerald-900/50"
          onMouseEnter={() =>
            setHoveredListItemId({ kind: "vocab", id: selectedVocabItem.id })
          }
          onMouseLeave={() => setHoveredListItemId(null)}
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="min-w-0 break-words">
                  {vocabularyHeadwordDe(
                    selectedVocabItem.display_word,
                    selectedVocabItem.lemma,
                    selectedVocabItem.grammatical_gender,
                  )}
                </CardTitle>
                {vocabBadge(selectedVocabItem.source)}
              </div>
              <CardDescription>
                {posLabelZh(selectedVocabItem.part_of_speech)}
                {persistLanguage === "de" &&
                shouldShowGrammaticalGenderSubtitle(
                  selectedVocabItem.part_of_speech,
                  selectedVocabItem.lemma,
                  selectedVocabItem.grammatical_gender,
                  selectedVocabItem.display_word,
                ) ? (
                  <span className="text-zinc-500">
                    {" "}
                    · 名词性：
                    {displayGrammaticalGenderLabelZh(
                      selectedVocabItem.lemma,
                      selectedVocabItem.grammatical_gender,
                    )}
                  </span>
                ) : null}
                {selectedVocabItem.level_estimate ? (
                  <span className="text-zinc-500">
                    {" "}
                    · 估计 {String(selectedVocabItem.level_estimate)}
                  </span>
                ) : null}
              </CardDescription>
              {selectedVocabOccurrence?.surface_form ? (
                <p className="mt-1 text-xs text-zinc-500">
                  原文形式：{selectedVocabOccurrence.surface_form}
                </p>
              ) : null}
            </div>
            <div className="flex shrink-0 flex-nowrap items-start gap-2 pt-0.5">
              <ReadingMasteryTitleActions
                status={selectedVocabItem.mastery_status}
                onStatusChange={(status) =>
                  setVocabMastery(selectedVocabItem.id, status)
                }
                onDelete={() => requestDeleteVocabItem(selectedVocabItem)}
                deleteDisabled={vocabDeletingId === selectedVocabItem.id}
              />
              <PronunciationButton text={selectedVocabItem.display_word} />
            </div>
          </div>
          {persistEnabled &&
          selectedVocabItem.dbItemId &&
          vocabNeedsAiEnrichEntry(selectedVocabItem) ? (
            <div className="mt-2 flex flex-col gap-2">
              {vocabEnrichLoadingId === selectedVocabItem.id ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  AI 解释生成中...
                  {autoEnrichActiveId === selectedVocabItem.id ? (
                    <span className="ml-1 text-zinc-400 dark:text-zinc-500">
                      （添加后自动生成，可在设置中关闭）
                    </span>
                  ) : null}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="self-start text-sm"
                  onClick={() =>
                    void handleEnrichVocabForItem(selectedVocabItem.id)
                  }
                >
                  补充 AI 解释
                </Button>
              )}
              {vocabEnrichError &&
              vocabEnrichErrorItemId === selectedVocabItem.id ? (
                <p className="text-xs text-red-600 dark:text-red-400">
                  {vocabEnrichError}
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="mt-2 text-xs text-zinc-500">
            {selectedVocabItem.occurrences.length} 次
            {selectedVocabItem.senses.length > 1
              ? ` · ${selectedVocabItem.senses.length} 个含义`
              : null}
          </p>
          <p className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">
            <span className="font-medium text-zinc-900 dark:text-zinc-100">
              本文含义：
            </span>
            {selectedSense?.zh_meaning ?? selectedVocabItem.zh_meaning}
          </p>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            {persistLanguage === "en" &&
            isDeExplanationPlaceholder(
              selectedSense?.simple_de_explanation ?? selectedVocabItem.simple_de_explanation ?? "",
            )
              ? "（英文释义待补充）"
              : (selectedSense?.simple_de_explanation ??
                selectedVocabItem.simple_de_explanation)}
          </p>
          {selectedVocabItem.senses.length > 1 ? (
            <div className="mt-3 rounded-lg border border-zinc-200 p-2 dark:border-zinc-800">
              <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
                多个含义
              </p>
              <ul className="mt-1 list-inside list-disc text-xs text-zinc-600 dark:text-zinc-400">
                {selectedVocabItem.senses.map((s) => (
                  <li key={s.id}>{s.zh_meaning}</li>
                ))}
              </ul>
            </div>
          ) : null}
          <details className="mt-3 rounded-lg border border-zinc-200/80 bg-zinc-50/60 dark:border-zinc-700/80 dark:bg-zinc-900/35">
            <summary className="cursor-pointer select-none px-2.5 py-2 text-xs font-medium text-zinc-700 marker:hidden dark:text-zinc-300 [&::-webkit-details-marker]:hidden">
              用外部 AI 深入解释（可选）
            </summary>
            <div className="space-y-2 border-t border-zinc-200/80 px-2.5 pb-2.5 pt-2 dark:border-zinc-700/80">
              <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                点击后立刻打开对应网站，并复制 Prompt，到页面里粘贴；本应用不调用 API。
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runVocabExternalPrompt(VOCAB_EXTERNAL_DEEP_LINKS.chatgpt)
                  }
                >
                  ChatGPT
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runVocabExternalPrompt(VOCAB_EXTERNAL_DEEP_LINKS.claude)
                  }
                >
                  Claude
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runVocabExternalPrompt(VOCAB_EXTERNAL_DEEP_LINKS.gemini)
                  }
                >
                  Gemini
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runVocabExternalPrompt(VOCAB_EXTERNAL_DEEP_LINKS.deepseek)
                  }
                >
                  DeepSeek
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() => void runVocabExternalPrompt(null)}
                >
                  仅复制 Prompt
                </Button>
              </div>
              {vocabExternalPromptNotice ? (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {vocabExternalPromptNotice}
                </p>
              ) : null}
            </div>
          </details>
          {persistEnabled && selectedVocabItem.dbItemId ? (
            <details className="group mt-3 rounded-lg border border-amber-200/80 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20">
              <summary className="cursor-pointer list-none px-2.5 py-2 text-xs font-medium text-amber-900 marker:hidden dark:text-amber-200 [&::-webkit-details-marker]:hidden">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    我的深度笔记
                    <span className="ml-2 font-normal text-amber-800/80 dark:text-amber-200/75">
                      {selectedVocabItem.user_deep_note ? "已有笔记" : "可展开添加"}
                    </span>
                  </span>
                  <span className="text-[11px] font-normal text-amber-800/80 group-open:rotate-180 dark:text-amber-200/80">
                    ▼
                  </span>
                </span>
              </summary>
              <div className="border-t border-amber-200/70 px-2.5 pb-2.5 pt-2 dark:border-amber-900/50">
                {selectedVocabItem.user_deep_note_updated_at ? (
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                    更新于{" "}
                    {formatDeepNoteUpdatedAt(
                      selectedVocabItem.user_deep_note_updated_at,
                    )}
                  </p>
                ) : null}
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                可粘贴外部 AI 的回答或自己的补充笔记；这里只保存文本，不调用本应用 AI。
              </p>
              <textarea
                value={
                  vocabDeepNoteDrafts[selectedVocabItem.id] ??
                  normalizeDeepNoteMarkdown(selectedVocabItem.user_deep_note ?? "")
                }
                onChange={(e) =>
                  setVocabDeepNoteDrafts((prev) => ({
                    ...prev,
                    [selectedVocabItem.id]: e.target.value,
                  }))
                }
                rows={5}
                placeholder="只粘贴外部 AI 的解释回答，不要粘贴原 Prompt…"
                className="mt-2 w-full resize-y rounded-md border border-amber-200 bg-white px-2 py-1.5 text-xs text-zinc-900 outline-none ring-amber-500/20 focus:ring-2 dark:border-amber-900/60 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs"
                  onClick={() =>
                    void pasteVocabDeepNoteFromClipboard(selectedVocabItem.id)
                  }
                  disabled={vocabDeepNoteSavingId === selectedVocabItem.id}
                >
                  从剪贴板读取
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs"
                  onClick={() =>
                    void saveVocabDeepNote(
                      selectedVocabItem,
                      vocabDeepNoteDrafts[selectedVocabItem.id] ??
                        normalizeDeepNoteMarkdown(
                          selectedVocabItem.user_deep_note ?? "",
                        ),
                    )
                  }
                  disabled={vocabDeepNoteSavingId === selectedVocabItem.id}
                >
                  {vocabDeepNoteSavingId === selectedVocabItem.id
                    ? "保存中…"
                    : "保存笔记"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="px-2 py-1 text-xs"
                  onClick={() => void saveVocabDeepNote(selectedVocabItem, "")}
                  disabled={vocabDeepNoteSavingId === selectedVocabItem.id}
                >
                  清空笔记
                </Button>
              </div>
              {vocabDeepNoteNotice ? (
                <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {vocabDeepNoteNotice}
                </p>
              ) : null}
              {vocabDeepNoteError ? (
                <p className="mt-2 text-xs font-medium text-red-700 dark:text-red-300">
                  {vocabDeepNoteError}
                </p>
              ) : null}
              </div>
            </details>
          ) : null}
          <div className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">
            <span className="font-medium">本篇出现位置：</span>
            <div className="mt-2 space-y-2.5">
              {selectedVocabItem.occurrences.map((o, occIndex) => (
                <div
                  key={o.id}
                  data-occurrence-key={o.id}
                  data-active-occurrence={
                    o.id === selectedVocabOccurrence?.id ? "true" : undefined
                  }
                  className="flex items-start gap-2 text-sm leading-relaxed"
                >
                  <span
                    className="flex w-[2rem] shrink-0 justify-end pt-0.5 text-right tabular-nums text-zinc-500"
                    aria-hidden
                  >
                    {occIndex + 1}.
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setVocabSelection({
                        itemId: selectedVocabItem.id,
                        occurrenceId: o.id,
                      });
                      scrollArticleToOccurrence(o.id);
                    }}
                    className={`min-w-0 flex-1 rounded-md px-2 py-1.5 text-left transition hover:bg-zinc-100 dark:hover:bg-zinc-800/80 ${
                      o.id === selectedVocabOccurrence?.id
                        ? "bg-emerald-50/90 font-semibold text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                        : "text-zinc-700 dark:text-zinc-300"
                    }`}
                  >
                    {o.sentence}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </Card>
      ) : null}

      {selectedVocabItem &&
      vocabUserStyle(selectedVocabItem) &&
      overlappingAiVocabForDetail.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            系统也曾将以下词标为课文词汇（信息保留）：
          </p>
          {overlappingAiVocabForDetail.map((id) => {
            const v = vocabById[id];
            if (!v) return null;
            return (
              <Card
                key={id}
                className="border-emerald-100 dark:border-emerald-900/40"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">
                      {vocabularyHeadwordDe(
                        v.display_word,
                        v.lemma,
                        v.grammatical_gender,
                      )}
                    </CardTitle>
                    <CardDescription>
                      {posLabelZh(v.part_of_speech)}
                    </CardDescription>
                  </div>
                  <PronunciationButton text={v.display_word} size="sm" />
                </div>
                <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
                  {(v.senses[0]?.zh_meaning ?? v.zh_meaning)}
                </p>
              </Card>
            );
          })}
        </div>
      ) : null}

      {selectedVocabItem &&
      !vocabUserStyle(selectedVocabItem) &&
      overlappingUserVocabForAiDetail.length > 0 ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400">
            用户在同一位置补充的词条：
          </p>
          {overlappingUserVocabForAiDetail.map((id) => {
            const v = vocabById[id];
            if (!v) return null;
            return (
              <Card
                key={id}
                className="border-amber-200/80 dark:border-amber-900/50"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <CardTitle className="text-base">{v.display_word}</CardTitle>
                  {vocabBadge(v.source)}
                </div>
                <p className="mt-2 text-sm text-zinc-700 dark:text-zinc-300">
                  {v.zh_meaning}
                </p>
              </Card>
            );
          })}
        </div>
      ) : null}

      {!selectedVocabItem ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          点击文中的高亮词或左侧列表，可在此查看词汇解释。
        </p>
      ) : null}
    </div>
  );

  const grammarDetailOnly = (
    <div className="space-y-4">
      {selectedGrammarItem ? (
        <Card
          className={
            grammarUserStyle(selectedGrammarItem)
              ? "border-violet-200/80 dark:border-violet-900/50"
              : "border-sky-200/80 dark:border-sky-900/50"
          }
          onMouseEnter={() =>
            setHoveredListItemId({
              kind: "grammar",
              id: selectedGrammarItem.id,
            })
          }
          onMouseLeave={() => setHoveredListItemId(null)}
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="min-w-0 break-words">
                  {selectedGrammarItem.name_zh}
                </CardTitle>
                {grammarBadge(selectedGrammarItem.source)}
              </div>
              <CardDescription>
                {selectedGrammarItem.name_de}
                {selectedGrammarItem.level_estimate ? (
                  <span className="text-zinc-500">
                    {" "}
                    · 估计 {String(selectedGrammarItem.level_estimate)}
                  </span>
                ) : null}
              </CardDescription>
            </div>
            <ReadingMasteryTitleActions
              status={selectedGrammarItem.mastery_status}
              onStatusChange={(status) =>
                setGrammarMastery(selectedGrammarItem.id, status)
              }
              onDelete={() => requestDeleteGrammarItem(selectedGrammarItem)}
              deleteDisabled={grammarDeletingId === selectedGrammarItem.id}
              className="pt-0.5"
            />
          </div>
          {persistEnabled &&
          selectedGrammarItem.dbItemId &&
          grammarNeedsAiEnrichEntry(selectedGrammarItem) ? (
            <div className="mt-2 flex flex-col gap-2">
              {grammarEnrichLoadingId === selectedGrammarItem.id ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  AI 解释生成中...
                  {autoEnrichActiveId === selectedGrammarItem.id ? (
                    <span className="ml-1 text-zinc-400 dark:text-zinc-500">
                      （添加后自动生成，可在设置中关闭）
                    </span>
                  ) : null}
                </p>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="self-start text-sm"
                  onClick={() =>
                    void handleEnrichGrammarForItem(selectedGrammarItem.id)
                  }
                >
                  补充 AI 解释
                </Button>
              )}
              {grammarEnrichError &&
              grammarEnrichErrorItemId === selectedGrammarItem.id ? (
                <p className="text-xs text-red-600 dark:text-red-400">
                  {grammarEnrichError}
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="mt-2 text-xs text-zinc-500">
            {selectedGrammarItem.occurrences.length} 次
          </p>
          <p className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">
            {selectedGrammarItem.explanation_zh}
          </p>
          {selectedGrammarItem.explanation_de_simple ? (
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
              {persistLanguage === "en" &&
              isDeExplanationPlaceholder(selectedGrammarItem.explanation_de_simple)
                ? "（英文解释待补充）"
                : selectedGrammarItem.explanation_de_simple}
            </p>
          ) : null}
          <details className="mt-3 rounded-lg border border-zinc-200/80 bg-zinc-50/60 dark:border-zinc-700/80 dark:bg-zinc-900/35">
            <summary className="cursor-pointer select-none px-2.5 py-2 text-xs font-medium text-zinc-700 marker:hidden dark:text-zinc-300 [&::-webkit-details-marker]:hidden">
              用外部 AI 深入解释（可选）
            </summary>
            <div className="space-y-2 border-t border-zinc-200/80 px-2.5 pb-2.5 pt-2 dark:border-zinc-700/80">
              <p className="text-[11px] leading-snug text-zinc-500 dark:text-zinc-400">
                点击后立刻打开对应网站，并复制 Prompt，到页面里粘贴；本应用不调用 API。
              </p>
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runGrammarExternalPrompt(GRAMMAR_EXTERNAL_DEEP_LINKS.chatgpt)
                  }
                >
                  ChatGPT
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runGrammarExternalPrompt(GRAMMAR_EXTERNAL_DEEP_LINKS.claude)
                  }
                >
                  Claude
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runGrammarExternalPrompt(GRAMMAR_EXTERNAL_DEEP_LINKS.gemini)
                  }
                >
                  Gemini
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() =>
                    void runGrammarExternalPrompt(
                      GRAMMAR_EXTERNAL_DEEP_LINKS.deepseek,
                    )
                  }
                >
                  DeepSeek
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs font-normal"
                  onClick={() => void runGrammarExternalPrompt(null)}
                >
                  仅复制 Prompt
                </Button>
              </div>
              {grammarExternalPromptNotice ? (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {grammarExternalPromptNotice}
                </p>
              ) : null}
            </div>
          </details>
          {persistEnabled && selectedGrammarItem.dbItemId ? (
            <details className="group mt-3 rounded-lg border border-amber-200/80 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20">
              <summary className="cursor-pointer list-none px-2.5 py-2 text-xs font-medium text-amber-900 marker:hidden dark:text-amber-200 [&::-webkit-details-marker]:hidden">
                <span className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    我的深度笔记
                    <span className="ml-2 font-normal text-amber-800/80 dark:text-amber-200/75">
                      {selectedGrammarItem.user_deep_note ? "已有笔记" : "可展开添加"}
                    </span>
                  </span>
                  <span className="text-[11px] font-normal text-amber-800/80 group-open:rotate-180 dark:text-amber-200/80">
                    ▼
                  </span>
                </span>
              </summary>
              <div className="border-t border-amber-200/70 px-2.5 pb-2.5 pt-2 dark:border-amber-900/50">
                {selectedGrammarItem.user_deep_note_updated_at ? (
                  <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80">
                    更新于{" "}
                    {formatDeepNoteUpdatedAt(
                      selectedGrammarItem.user_deep_note_updated_at,
                    )}
                  </p>
                ) : null}
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                可粘贴外部 AI 的回答或自己的补充笔记；这里只保存文本，不调用本应用 AI。
              </p>
              <textarea
                value={
                  grammarDeepNoteDrafts[selectedGrammarItem.id] ??
                  normalizeDeepNoteMarkdown(
                    selectedGrammarItem.user_deep_note ?? "",
                  )
                }
                onChange={(e) =>
                  setGrammarDeepNoteDrafts((prev) => ({
                    ...prev,
                    [selectedGrammarItem.id]: e.target.value,
                  }))
                }
                rows={5}
                placeholder="只粘贴外部 AI 的解释回答，不要粘贴原 Prompt…"
                className="mt-2 w-full resize-y rounded-md border border-amber-200 bg-white px-2 py-1.5 text-xs text-zinc-900 outline-none ring-amber-500/20 focus:ring-2 dark:border-amber-900/60 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs"
                  onClick={() =>
                    void pasteGrammarDeepNoteFromClipboard(selectedGrammarItem.id)
                  }
                  disabled={grammarDeepNoteSavingId === selectedGrammarItem.id}
                >
                  从剪贴板读取
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  className="px-2 py-1 text-xs"
                  onClick={() =>
                    void saveGrammarDeepNote(
                      selectedGrammarItem,
                      grammarDeepNoteDrafts[selectedGrammarItem.id] ??
                        normalizeDeepNoteMarkdown(
                          selectedGrammarItem.user_deep_note ?? "",
                        ),
                    )
                  }
                  disabled={grammarDeepNoteSavingId === selectedGrammarItem.id}
                >
                  {grammarDeepNoteSavingId === selectedGrammarItem.id
                    ? "保存中…"
                    : "保存笔记"}
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  className="px-2 py-1 text-xs"
                  onClick={() =>
                    void saveGrammarDeepNote(selectedGrammarItem, "")
                  }
                  disabled={grammarDeepNoteSavingId === selectedGrammarItem.id}
                >
                  清空笔记
                </Button>
              </div>
              {grammarDeepNoteNotice ? (
                <p className="mt-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {grammarDeepNoteNotice}
                </p>
              ) : null}
              {grammarDeepNoteError ? (
                <p className="mt-2 text-xs font-medium text-red-700 dark:text-red-300">
                  {grammarDeepNoteError}
                </p>
              ) : null}
              </div>
            </details>
          ) : null}
          <div className="mt-3 text-sm text-zinc-700 dark:text-zinc-300">
            <span className="font-medium">本篇出现位置：</span>
            <div className="mt-2 space-y-2.5">
              {selectedGrammarItem.occurrences.map((o, occIndex) => {
                const selectedOcc = grammarSelection?.occurrenceId;
                return (
                  <div
                    key={o.id}
                    data-occurrence-key={o.id}
                    data-active-occurrence={
                      o.id === selectedOcc ? "true" : undefined
                    }
                    className="flex items-start gap-2 text-sm leading-relaxed"
                  >
                    <span
                      className="flex w-[2rem] shrink-0 justify-end pt-0.5 text-right tabular-nums text-zinc-500"
                      aria-hidden
                    >
                      {occIndex + 1}.
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setGrammarSelection({
                          itemId: selectedGrammarItem.id,
                          occurrenceId: o.id,
                        });
                        scrollArticleToOccurrence(
                          o.id,
                          o.start_offset !== undefined &&
                            o.end_offset !== undefined
                            ? {
                                start: o.start_offset,
                                end: o.end_offset,
                              }
                            : undefined,
                        );
                      }}
                      className={`min-w-0 flex-1 rounded-md px-2 py-1.5 text-left transition hover:bg-zinc-100 dark:hover:bg-zinc-800/80 ${
                        o.id === selectedOcc
                          ? "bg-violet-50/90 font-semibold text-violet-800 dark:bg-violet-950/45 dark:text-violet-200"
                          : "text-zinc-700 dark:text-zinc-300"
                      }`}
                    >
                      {o.sentence}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
          <div className="mt-3 flex flex-wrap gap-2 text-xs text-zinc-500">
            <span>键：{selectedGrammarItem.grammar_key}</span>
          </div>
        </Card>
      ) : null}

      {!selectedGrammarItem ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          点击文中的语法高亮或左侧列表，可在此查看语法说明。
        </p>
      ) : null}
    </div>
  );

  const renderVocabListItem = (v: ArticleVocabItem) => {
    const vocabFlash = flashPulse?.kind === "vocab" && flashPulse.id === v.id;
    return (
      <li
        key={v.id}
        data-learning-item-id={v.id}
        data-vocab-item-id={v.id}
        ref={(el) => {
          if (el) {
            vocabItemRefs.current.set(v.id, el);
          } else {
            vocabItemRefs.current.delete(v.id);
          }
        }}
      >
        <div
          className={`overflow-hidden rounded-lg border text-sm transition ${
            vocabSelection?.itemId === v.id
              ? vocabUserStyle(v)
                ? "border-amber-500 bg-amber-50/60 shadow-sm dark:border-amber-700 dark:bg-amber-950/40"
                : "border-emerald-500 bg-emerald-50/60 shadow-sm dark:border-emerald-700 dark:bg-emerald-950/40"
              : "border-zinc-200 dark:border-zinc-800"
          }${
            vocabFlash
              ? " ring-2 ring-emerald-500/80 ring-offset-2 ring-offset-white dark:ring-offset-zinc-950"
              : ""
          }`}
          onMouseEnter={() =>
            setHoveredListItemId({ kind: "vocab", id: v.id })
          }
          onMouseLeave={() => setHoveredListItemId(null)}
        >
          <div className="flex items-start">
            <button
              type="button"
              onClick={() => {
                const firstOcc = v.occurrences[0];
                selectVocabItem(v.id, firstOcc ? firstOcc.id : undefined);
                triggerTouchPeek("vocab", v.id);
                if (firstOcc) {
                  queueMicrotask(() => {
                    scrollArticleToOccurrence(firstOcc.id);
                  });
                }
              }}
              className="min-w-0 flex-1 flex flex-col gap-0.5 px-3 py-2 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50"
            >
              <span className="flex flex-wrap items-center gap-2 font-medium text-zinc-900 dark:text-zinc-50">
                <span className="min-w-0 max-w-full break-words">
                  {vocabularyHeadwordDe(
                    v.display_word,
                    v.lemma,
                    v.grammatical_gender,
                  )}
                </span>
                {vocabBadge(v.source)}
                {!articleVocabItemIsHighlightableInText(v, articlePlain) ? (
                  <span
                    className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-950/70 dark:text-amber-100"
                    title="正文中未匹配到可高亮片段，请核对 surface 或原文"
                  >
                    暂无高亮
                  </span>
                ) : null}
                <span className="text-xs font-normal text-zinc-500">
                  {v.occurrences.length} 次
                </span>
              {v.level_estimate ? (
                <span className="text-xs font-normal text-zinc-500">
                  {String(v.level_estimate)}
                </span>
              ) : null}
              {v.senses.length > 1 ? (
                <span className="text-xs font-normal text-zinc-500">
                  {v.senses.length} 个含义
                </span>
              ) : null}
            </span>
            <span className="text-xs text-zinc-500">
              {v.senses[0]?.zh_meaning ?? v.zh_meaning}
            </span>
            {persistLanguage === "de" &&
            shouldShowGrammaticalGenderSubtitle(
              v.part_of_speech,
              v.lemma,
              v.grammatical_gender,
              v.display_word,
            ) ? (
              <span className="text-xs text-zinc-500">
                名词性：
                {displayGrammaticalGenderLabelZh(v.lemma, v.grammatical_gender)}
              </span>
            ) : null}
            {v.occurrences[0]?.surface_form ? (
                <span className="text-xs text-zinc-500">
                  原文形式：{v.occurrences[0].surface_form}
                </span>
              ) : null}
          </button>
            <div className="flex shrink-0 flex-nowrap items-start py-2 pr-2 pl-1">
              <ReadingMasteryTitleActions
                status={v.mastery_status}
                onStatusChange={(status) => setVocabMastery(v.id, status)}
                onDelete={() => requestDeleteVocabItem(v)}
                deleteDisabled={vocabDeletingId === v.id}
              />
            </div>
          </div>
          {persistEnabled && v.dbItemId && vocabNeedsAiEnrichEntry(v) ? (
            <div className="border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
              {vocabEnrichLoadingId === v.id ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  AI 解释生成中...
                </p>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="text-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleEnrichVocabForItem(v.id);
                  }}
                >
                  补充 AI 解释
                </Button>
              )}
              {vocabEnrichError && vocabEnrichErrorItemId === v.id ? (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {vocabEnrichError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        {vocabSelection?.itemId === v.id ? (
          <div className="mt-3 hidden border-t border-zinc-200 pt-3 dark:border-zinc-700 md:block">
            {vocabDetailOnly}
          </div>
        ) : null}
      </li>
    );
  };

  const renderGrammarListItem = (g: ArticleGrammarItem) => {
    const surface = g.occurrences[0]?.surface_form ?? g.name_de;
    const grammarFlash = flashPulse?.kind === "grammar" && flashPulse.id === g.id;
    return (
      <li
        key={g.id}
        data-learning-item-id={g.id}
        data-grammar-item-id={g.id}
        ref={(el) => {
          if (el) {
            grammarItemRefs.current.set(g.id, el);
          } else {
            grammarItemRefs.current.delete(g.id);
          }
        }}
      >
        <div
          className={`overflow-hidden rounded-lg border text-sm transition ${
            grammarSelection?.itemId === g.id
              ? grammarUserStyle(g)
                ? "border-violet-500 bg-violet-50/60 shadow-sm dark:border-violet-700 dark:bg-violet-950/40"
                : "border-sky-500 bg-sky-50/60 shadow-sm dark:border-sky-700 dark:bg-sky-950/40"
              : "border-zinc-200 dark:border-zinc-800"
          }${
            grammarFlash
              ? " ring-2 ring-violet-500/80 ring-offset-2 ring-offset-white dark:ring-offset-zinc-950"
              : ""
          }`}
          onMouseEnter={() =>
            setHoveredListItemId({ kind: "grammar", id: g.id })
          }
          onMouseLeave={() => setHoveredListItemId(null)}
        >
          <div className="flex items-start">
            <button
              type="button"
              onClick={() => {
                const firstOcc = g.occurrences[0];
                selectGrammarItem(g.id, firstOcc ? firstOcc.id : undefined);
                triggerTouchPeek("grammar", g.id);
                if (firstOcc) {
                  queueMicrotask(() => {
                    scrollArticleToOccurrence(
                      firstOcc.id,
                      firstOcc.start_offset !== undefined &&
                        firstOcc.end_offset !== undefined
                        ? {
                            start: firstOcc.start_offset,
                            end: firstOcc.end_offset,
                          }
                        : undefined,
                    );
                  });
                }
              }}
              className="min-w-0 flex-1 flex flex-col gap-0.5 px-3 py-2 text-left hover:bg-zinc-50/80 dark:hover:bg-zinc-900/50"
            >
              <span className="flex flex-wrap items-center gap-2 font-medium text-zinc-900 dark:text-zinc-50">
                <span className="min-w-0 max-w-full break-words">{surface}</span>
                {grammarBadge(g.source)}
                <span className="text-xs font-normal text-zinc-500">
                  {g.occurrences.length} 次
                </span>
              {g.level_estimate ? (
                <span className="text-xs font-normal text-zinc-500">
                  {String(g.level_estimate)}
                </span>
              ) : null}
            </span>
            <span className="text-xs text-zinc-500">{g.name_zh}</span>
          </button>
            <div className="flex shrink-0 flex-nowrap items-start py-2 pr-2 pl-1">
              <ReadingMasteryTitleActions
                status={g.mastery_status}
                onStatusChange={(status) => setGrammarMastery(g.id, status)}
                onDelete={() => requestDeleteGrammarItem(g)}
                deleteDisabled={grammarDeletingId === g.id}
              />
            </div>
          </div>
          {persistEnabled && g.dbItemId && grammarNeedsAiEnrichEntry(g) ? (
            <div className="border-t border-zinc-200 px-3 py-2 dark:border-zinc-800">
              {grammarEnrichLoadingId === g.id ? (
                <p className="text-xs text-zinc-600 dark:text-zinc-400">
                  AI 解释生成中...
                </p>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  className="text-sm"
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleEnrichGrammarForItem(g.id);
                  }}
                >
                  补充 AI 解释
                </Button>
              )}
              {grammarEnrichError && grammarEnrichErrorItemId === g.id ? (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">
                  {grammarEnrichError}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
        {grammarSelection?.itemId === g.id ? (
          <div className="mt-3 hidden border-t border-zinc-200 pt-3 dark:border-zinc-700 md:block">
            {grammarDetailOnly}
          </div>
        ) : null}
      </li>
    );
  };

  const vocabList = (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          className="text-sm"
          onClick={() => {
            setVocabFormOpen(true);
            setVocabFormValue("");
          }}
        >
          手动添加单词
        </Button>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
          本篇词汇
        </p>
        <p className="text-sm text-zinc-700 dark:text-zinc-300">
          本篇{" "}
          <span className="font-semibold text-zinc-900 dark:text-zinc-100">
            {vocabArticleLexicalStats.total}
          </span>{" "}
          个词
          {vocabArticleLexicalStats.manual > 0 ? (
            <span className="text-zinc-500 dark:text-zinc-400">
              {" "}
              · 手动 {vocabArticleLexicalStats.manual}
            </span>
          ) : null}
        </p>
        <ul className="space-y-2">{vocabLearningItems.map(renderVocabListItem)}</ul>
        {vocabMasteredItems.length > 0 ? (
          <div className="pt-1">
            <button
              type="button"
              className="text-xs font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-300"
              onClick={() => setShowMasteredVocab((x) => !x)}
            >
              {showMasteredVocab
                ? `收起已掌握词汇（${vocabMasteredItems.length}）`
                : `已掌握词汇（${vocabMasteredItems.length}）`}
            </button>
            {showMasteredVocab ? (
              <ul className="mt-2 space-y-2">
                {vocabMasteredItems.map(renderVocabListItem)}
              </ul>
            ) : null}
          </div>
        ) : null}
        {vocabIgnoredItems.length > 0 ? (
          <div className="pt-1">
            <button
              type="button"
              className="text-xs font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-300"
              onClick={() => setShowIgnoredVocab((x) => !x)}
            >
              {showIgnoredVocab
                ? `收起暂忽略词汇（${vocabIgnoredItems.length}）`
                : `暂忽略词汇（${vocabIgnoredItems.length}）`}
            </button>
            {showIgnoredVocab ? (
              <ul className="mt-2 space-y-2">
                {vocabIgnoredItems.map(renderVocabListItem)}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );

  const grammarList = (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          className="text-sm"
          onClick={() => {
            setGrammarFormOpen(true);
            setGrammarFormValue("");
          }}
        >
          手动添加语法问题
        </Button>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium uppercase tracking-wide text-zinc-500">
          本篇语法
        </p>
        <ul className="space-y-2">{grammarLearningItems.map(renderGrammarListItem)}</ul>
        {grammarMasteredItems.length > 0 ? (
          <div className="pt-1">
            <button
              type="button"
              className="text-xs font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-300"
              onClick={() => setShowMasteredGrammar((x) => !x)}
            >
              {showMasteredGrammar
                ? `收起已掌握语法（${grammarMasteredItems.length}）`
                : `已掌握语法（${grammarMasteredItems.length}）`}
            </button>
            {showMasteredGrammar ? (
              <ul className="mt-2 space-y-2">
                {grammarMasteredItems.map(renderGrammarListItem)}
              </ul>
            ) : null}
          </div>
        ) : null}
        {grammarIgnoredItems.length > 0 ? (
          <div className="pt-1">
            <button
              type="button"
              className="text-xs font-medium text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-300"
              onClick={() => setShowIgnoredGrammar((x) => !x)}
            >
              {showIgnoredGrammar
                ? `收起暂忽略语法（${grammarIgnoredItems.length}）`
                : `暂忽略语法（${grammarIgnoredItems.length}）`}
            </button>
            {showIgnoredGrammar ? (
              <ul className="mt-2 space-y-2">
                {grammarIgnoredItems.map(renderGrammarListItem)}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );

  const tabItems = [
    { id: "vocab", label: "词汇", content: vocabList },
    { id: "grammar", label: "语法", content: grammarList },
    ...(summaryPanel != null
      ? [{ id: "summary" as const, label: "摘要", content: summaryPanel }]
      : []),
    { id: "questions", label: "阅读问题", content: questionsPanel },
  ];

  /** 与右侧 occurrence 列表顺序对齐（0-based） */
  function occurrenceRowIndex(meta: RunMeta): number | undefined {
    const kind = runMetaListKind(meta);
    const item =
      kind === "vocab" ? vocabById[meta.itemId] : grammarById[meta.itemId];
    if (!item) return undefined;
    const idx = item.occurrences.findIndex((o) => o.id === meta.occurrenceId);
    return idx >= 0 ? idx : undefined;
  }

  function runHighlightExtraClass(meta: RunMeta): string {
    const listKind = runMetaListKind(meta);
    const peek = listHighlightTarget;
    const itemMatch = Boolean(
      peek && peek.kind === listKind && peek.id === meta.itemId,
    );
    const flash = flashOccurrenceId === meta.occurrenceId;
    const pressed = pressedOccurrenceId === meta.occurrenceId;
    const vocabActive =
      listKind === "vocab" &&
      vocabSelection?.itemId === meta.itemId &&
      (!vocabSelection.occurrenceId ||
        vocabSelection.occurrenceId === meta.occurrenceId);
    const grammarActive =
      listKind === "grammar" &&
      grammarSelection?.itemId === meta.itemId &&
      (!grammarSelection.occurrenceId ||
        grammarSelection.occurrenceId === meta.occurrenceId);
    if (flash || pressed || vocabActive || grammarActive) {
      // 内嵌描边：正文卡片 overflow-y-auto 会裁切外圈 ring，改用 inset 黄框/色框保证可见
      if (meta.kind === "ai_grammar") {
        return "relative z-[1] rounded-sm shadow-[inset_0_0_0_2px_#0369a1,inset_0_0_0_3px_#e0f2fe] dark:shadow-[inset_0_0_0_2px_#38bdf8,inset_0_0_0_3px_#0c4a6e]";
      }
      if (meta.kind === "user_grammar") {
        return "relative z-[1] rounded-sm shadow-[inset_0_0_0_2px_#7c3aed,inset_0_0_0_3px_#ede9fe] dark:shadow-[inset_0_0_0_2px_#a78bfa,inset_0_0_0_3px_#2e1065]";
      }
      return "relative z-[1] rounded-sm shadow-[inset_0_0_0_2px_#ca8a04,inset_0_0_0_3px_#fef08a] dark:shadow-[inset_0_0_0_2px_#facc15,inset_0_0_0_3px_#422006]";
    }
    if (itemMatch) {
      return "relative z-[1] rounded-sm shadow-[inset_0_0_0_1px_rgb(0_0_0/0.22)] dark:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.18)]";
    }
    return "";
  }

  function isMasteredVocabRun(meta: RunMeta): boolean {
    return (
      (meta.kind === "ai_vocab" || meta.kind === "user_vocab") &&
      vocabById[meta.itemId]?.mastery_status === "mastered"
    );
  }

  function vocabRunClassName(
    meta: RunMeta,
    highlightedClassName: string,
  ): string {
    if (!isMasteredVocabRun(meta)) {
      return highlightedClassName;
    }
    return `mx-0 rounded-sm bg-transparent p-0 text-inherit no-underline shadow-none transition hover:bg-transparent dark:hover:bg-transparent ${runHighlightExtraClass(meta)}`;
  }

  function handleHighlightPointerDown(
    event: ReactPointerEvent<HTMLElement>,
    _activate: () => void,
    occurrenceId?: string,
  ) {
    if (event.pointerType !== "touch" && event.pointerType !== "pen") return;

    // 不在 pointerdown 上 preventDefault：否则手机无法从词汇高亮上发起拖选（可分动词等跨词选区）
    if (occurrenceId) {
      setPressedOccurrenceId(occurrenceId);
      setFlashOccurrenceId(occurrenceId);
    }
  }

  function handleHighlightPointerUp(occurrenceId?: string) {
    if (occurrenceId && pressedOccurrenceId === occurrenceId) {
      setPressedOccurrenceId(null);
    }
  }

  function handleHighlightClick(
    event: ReactMouseEvent<HTMLElement>,
    activate: () => void,
  ) {
    event.stopPropagation();
    const sel = window.getSelection()?.toString().trim() ?? "";
    if (sel.length > 0) return;
    activate();
  }

  /** 有非空选区时不打开语法（避免拖选单词后误触打开语法抽屉） */
  function handleGrammarHighlightClick(
    event: ReactMouseEvent<HTMLElement>,
    activate: () => void,
  ) {
    event.stopPropagation();
    const sel = window.getSelection()?.toString().trim() ?? "";
    if (sel.length > 0) return;
    activate();
  }

  function renderRunContent(
    run: { start: number; end: number; meta: RunMeta | null },
    runIndex: number,
  ) {
    const text = articlePlain.slice(run.start, run.end);
    if (!run.meta) {
      return <span key={`plain-${runIndex}`}>{text}</span>;
    }

    const { meta } = run;
    const onVocab = () =>
      selectVocabItem(meta.itemId, meta.occurrenceId);
    const onGrammar = () =>
      selectGrammarItem(meta.itemId, meta.occurrenceId);

    if (meta.kind === "ai_vocab") {
      return (
        <span
          key={`${meta.kind}-${meta.itemId}-${meta.occurrenceId}-${runIndex}`}
          className="group relative inline-block align-baseline"
        >
          <button
            type="button"
            onPointerDown={(event) =>
              handleHighlightPointerDown(event, onVocab, meta.occurrenceId)
            }
            onPointerUp={() => handleHighlightPointerUp(meta.occurrenceId)}
            onPointerCancel={() => handleHighlightPointerUp(meta.occurrenceId)}
            onClick={(event) => handleHighlightClick(event, onVocab)}
            style={ARTICLE_LEARNING_HIGHLIGHT_TEXT_STYLE}
            data-marker-id={meta.itemId}
            data-occurrence-id={meta.occurrenceId}
            data-occurrence-index={occurrenceRowIndex(meta)}
            data-range-id={`${run.start}-${run.end}`}
            className={vocabRunClassName(
              meta,
              `mx-0.5 rounded bg-emerald-100 px-0.5 font-medium text-emerald-900 underline decoration-emerald-400/60 decoration-2 underline-offset-2 transition hover:bg-emerald-200 active:scale-[0.98] active:bg-emerald-300 dark:bg-emerald-900/50 dark:text-emerald-100 dark:hover:bg-emerald-800/60 dark:active:bg-emerald-800 ${runHighlightExtraClass(meta)}`,
            )}
          >
            {text}
          </button>
          {!isMasteredVocabRun(meta) ? (
            <span
              aria-hidden
              className="invisible absolute left-1/2 top-full z-20 w-max -translate-x-1/2 pt-1 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 max-md:hidden"
              role="tooltip"
            >
              <span className="block h-2 w-full" aria-hidden />
              <span className="block rounded-lg border border-zinc-200 bg-white p-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
                <PronunciationButton text={text} size="sm" />
              </span>
            </span>
          ) : null}
        </span>
      );
    }

    if (meta.kind === "user_vocab") {
      return (
        <span
          key={`${meta.kind}-${meta.itemId}-${meta.occurrenceId}-${runIndex}`}
          className="group relative inline-block align-baseline"
        >
          <button
            type="button"
            onPointerDown={(event) =>
              handleHighlightPointerDown(event, onVocab, meta.occurrenceId)
            }
            onPointerUp={() => handleHighlightPointerUp(meta.occurrenceId)}
            onPointerCancel={() => handleHighlightPointerUp(meta.occurrenceId)}
            onClick={(event) => handleHighlightClick(event, onVocab)}
            style={ARTICLE_LEARNING_HIGHLIGHT_TEXT_STYLE}
            data-marker-id={meta.itemId}
            data-occurrence-id={meta.occurrenceId}
            data-occurrence-index={occurrenceRowIndex(meta)}
            data-range-id={`${run.start}-${run.end}`}
            className={vocabRunClassName(
              meta,
              `mx-0.5 rounded bg-amber-200 px-0.5 font-medium text-amber-950 underline decoration-amber-500/70 decoration-2 underline-offset-2 transition hover:bg-amber-300 active:scale-[0.98] active:bg-amber-400 dark:bg-amber-900/55 dark:text-amber-100 dark:hover:bg-amber-800/60 dark:active:bg-amber-800 ${runHighlightExtraClass(meta)}`,
            )}
          >
            {text}
          </button>
          {!isMasteredVocabRun(meta) ? (
            <span
              aria-hidden
              className="invisible absolute left-1/2 top-full z-20 w-max -translate-x-1/2 pt-1 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 max-md:hidden"
              role="tooltip"
            >
              <span className="block h-2 w-full" aria-hidden />
              <span className="block rounded-lg border border-amber-200 bg-white p-2 text-xs shadow-lg dark:border-amber-900/50 dark:bg-zinc-900">
                <span className="mb-1 block font-medium text-amber-800 dark:text-amber-200">
                  用户
                </span>
                <PronunciationButton text={text} size="sm" />
              </span>
            </span>
          ) : null}
        </span>
      );
    }

    if (meta.kind === "ai_grammar") {
      return (
        <span
          key={`${meta.kind}-${meta.itemId}-${meta.occurrenceId}-${runIndex}`}
          className="group relative inline-block align-baseline"
        >
          <span
            role="button"
            tabIndex={0}
            onKeyDown={(event: ReactKeyboardEvent<HTMLElement>) => {
              if (event.key !== "Enter" && event.key !== " ") return;
              event.preventDefault();
              event.stopPropagation();
              onGrammar();
            }}
            onPointerDown={(event) => {
              if (event.pointerType !== "touch" && event.pointerType !== "pen")
                return;
              setPressedOccurrenceId(meta.occurrenceId);
              setFlashOccurrenceId(meta.occurrenceId);
            }}
            onPointerUp={() => handleHighlightPointerUp(meta.occurrenceId)}
            onPointerCancel={() => handleHighlightPointerUp(meta.occurrenceId)}
            onClick={(event) => handleGrammarHighlightClick(event, onGrammar)}
            style={GRAMMAR_ARTICLE_HIGHLIGHT_STYLE}
            data-learning-highlight
            data-marker-id={meta.itemId}
            data-occurrence-id={meta.occurrenceId}
            data-occurrence-index={occurrenceRowIndex(meta)}
            data-range-id={`${run.start}-${run.end}`}
            className={`mx-0.5 cursor-pointer whitespace-pre-line rounded bg-sky-100 px-0.5 font-medium text-sky-900 underline decoration-sky-400/60 decoration-2 underline-offset-2 transition hover:bg-sky-200 active:bg-sky-200/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 focus-visible:ring-offset-1 dark:bg-sky-900/45 dark:text-sky-100 dark:hover:bg-sky-800/50 dark:active:bg-sky-800/70 dark:focus-visible:ring-sky-400 dark:focus-visible:ring-offset-zinc-950 ${runHighlightExtraClass(meta)}`}
          >
            {text}
          </span>
          <span
            aria-hidden
            className="invisible absolute left-1/2 top-full z-20 w-max max-w-xs -translate-x-1/2 pt-1 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 max-md:hidden"
            role="tooltip"
          >
            <span className="block h-2 w-full" aria-hidden />
            <span className="block rounded-lg border border-zinc-200 bg-white p-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
              <span className="mb-1 block text-zinc-500">系统语法</span>
              <p className="text-zinc-700 dark:text-zinc-300">
                {grammarById[meta.itemId]?.name_zh ?? ""}
              </p>
            </span>
          </span>
        </span>
      );
    }

    return (
      <span
        key={`${meta.kind}-${meta.itemId}-${meta.occurrenceId}-${runIndex}`}
        className="group relative inline-block align-baseline"
      >
        <span
          role="button"
          tabIndex={0}
          onKeyDown={(event: ReactKeyboardEvent<HTMLElement>) => {
            if (event.key !== "Enter" && event.key !== " ") return;
            event.preventDefault();
            event.stopPropagation();
            onGrammar();
          }}
          onPointerDown={(event) => {
            if (event.pointerType !== "touch" && event.pointerType !== "pen")
              return;
            setPressedOccurrenceId(meta.occurrenceId);
            setFlashOccurrenceId(meta.occurrenceId);
          }}
          onPointerUp={() => handleHighlightPointerUp(meta.occurrenceId)}
          onPointerCancel={() => handleHighlightPointerUp(meta.occurrenceId)}
          onClick={(event) => handleGrammarHighlightClick(event, onGrammar)}
          style={GRAMMAR_ARTICLE_HIGHLIGHT_STYLE}
          data-learning-highlight
          data-marker-id={meta.itemId}
          data-occurrence-id={meta.occurrenceId}
          data-occurrence-index={occurrenceRowIndex(meta)}
          data-range-id={`${run.start}-${run.end}`}
          className={`mx-0.5 cursor-pointer whitespace-pre-line rounded bg-violet-200 px-0.5 font-medium text-violet-950 underline decoration-violet-500/70 decoration-2 underline-offset-2 transition hover:bg-violet-300 active:bg-violet-300/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 focus-visible:ring-offset-1 dark:bg-violet-900/50 dark:text-violet-100 dark:hover:bg-violet-800/55 dark:active:bg-violet-800/70 dark:focus-visible:ring-violet-400 dark:focus-visible:ring-offset-zinc-950 ${runHighlightExtraClass(meta)}`}
        >
          {text}
        </span>
        <span
          aria-hidden
          className="invisible absolute left-1/2 top-full z-20 w-max max-w-xs -translate-x-1/2 pt-1 opacity-0 transition-opacity group-hover:visible group-hover:opacity-100 max-md:hidden"
          role="tooltip"
        >
          <span className="block h-2 w-full" aria-hidden />
          <span className="block rounded-lg border border-violet-200 bg-white p-2 text-xs shadow-lg dark:border-violet-900/50 dark:bg-zinc-900">
            <span className="mb-1 block font-medium text-violet-800 dark:text-violet-200">
              用户语法
            </span>
            <p className="text-zinc-700 dark:text-zinc-300">
              {grammarById[meta.itemId]?.name_zh ?? ""}
            </p>
          </span>
        </span>
      </span>
    );
  }

  const articleBody = (
    <div className="whitespace-pre-line leading-8 text-zinc-900 dark:text-zinc-100 [&_button]:whitespace-pre-line">
      {runs.map((run, runIndex) => renderRunContent(run, runIndex))}
    </div>
  );

  return (
    <ContentLanguageProvider language={persistLanguage}>
      {analysisToolbar ? (
        <div className="mb-4 space-y-2">{analysisToolbar}</div>
      ) : null}
      <div className="grid flex-1 gap-4 md:grid-cols-2 md:items-start">
        <Card
          ref={articleScrollRef}
          className={`relative flex min-h-[280px] flex-col overflow-y-auto md:min-h-[360px] md:max-h-[calc(100vh-100px)] ${
            showMobileSheet
              ? "max-md:max-h-[min(50dvh,calc(100dvh-220px))]"
              : "max-md:max-h-[min(72dvh,calc(100dvh-88px))]"
          } ${!showMobileSheet ? "max-h-[calc(100vh-100px)]" : ""}`}
        >
          <CardTitle className="text-base">{metaTitle}</CardTitle>
          <details className="mt-1 rounded-md border border-zinc-200/80 bg-zinc-50/50 text-xs leading-relaxed text-zinc-600 dark:border-zinc-700/80 dark:bg-zinc-900/30 dark:text-zinc-400">
            <summary className="cursor-pointer select-none px-2 py-1.5 font-medium text-zinc-700 marker:hidden dark:text-zinc-300 [&::-webkit-details-marker]:hidden">
              阅读帮助（可选）
            </summary>
            <div className="space-y-2 border-t border-zinc-200/80 px-2.5 pb-2 pt-1.5 dark:border-zinc-700/80">
              <p>拖选正文可添加词汇或标记语法；点击彩色高亮查看右侧详情。</p>
              <ul className="list-inside list-disc space-y-0.5 pl-0.5">
                <li>
                  <span className="font-medium text-emerald-800 dark:text-emerald-200">
                    绿色
                  </span>
                  ：AI <strong>词汇</strong>
                </li>
                <li>
                  <span className="font-medium text-amber-800 dark:text-amber-200">
                    琥珀色
                  </span>
                  ：手动 <strong>词汇</strong>
                </li>
                <li>
                  <span className="font-medium text-violet-800 dark:text-violet-200">
                    紫色
                  </span>
                  ：手动 <strong>语法</strong>
                </li>
              </ul>
              {readingHelpExtra ? (
                <div className="space-y-1 border-t border-zinc-200/80 pt-2 dark:border-zinc-700/80">
                  {readingHelpExtra}
                </div>
              ) : null}
            </div>
          </details>
          <article
            ref={articleRef}
            className={`article-reading-body mt-4 cursor-text select-text text-[17px] selection:bg-blue-300/80 selection:text-inherit max-md:touch-manipulation max-md:[-webkit-touch-callout:none] dark:selection:bg-blue-500/50${
              learningHighlightPassthrough
                ? " [&_[data-learning-highlight]]:pointer-events-none"
                : ""
            }`}
            onPointerDown={handleArticlePointerDown}
            onPointerMove={handleArticlePointerMove}
            onPointerUp={handleArticlePointerUp}
            onPointerCancel={handleArticlePointerUp}
          >
            {articleBody}
          </article>
          {/* 选区底色画在文章卡片里面（absolute，坐标相对卡片），和文字用同一套坐标，
              手机上页面被横向挪动 / 缩放时也不会和文字错位 */}
          {textSelectionUi?.highlightRects.map((r, i) => (
            <div
              key={`sel-hl-${i}-${r.top}`}
              className="pointer-events-none absolute z-[58] rounded-[2px] bg-blue-400/45 ring-1 ring-blue-500/55 dark:bg-blue-400/35 dark:ring-blue-400/50"
              style={{
                left: r.left,
                top: r.top,
                width: r.width,
                height: r.height,
              }}
              aria-hidden
            />
          ))}
        </Card>

        <div
          className={`flex min-h-0 flex-col md:sticky md:top-20 md:z-10 md:h-[calc(100vh-100px)] md:max-h-[calc(100vh-100px)] md:w-full md:self-start ${showMobileSheet ? "max-md:hidden" : ""}`}
        >
          <Card className="flex h-full min-h-[280px] flex-col overflow-hidden md:min-h-0">
            <div className="flex min-h-0 flex-1 flex-col">
              <Tabs
                items={tabItems}
                activeId={tab}
                onChange={(id) => setTab(id as typeof tab)}
                panelScrollRef={sidePanelScrollRef}
              />
            </div>
          </Card>
        </div>
      </div>

      {textSelectionUi ? (
        <div
          ref={selectionPopoverRef}
          role="toolbar"
          aria-label="选中文本操作"
          className="pointer-events-auto fixed z-[60] flex -translate-x-1/2 flex-col flex-nowrap items-center justify-center gap-1 rounded-lg border border-zinc-200 bg-white px-2 py-1.5 shadow-[0_4px_20px_rgba(0,0,0,0.18)] dark:border-zinc-700 dark:bg-zinc-900 dark:shadow-[0_4px_24px_rgba(0,0,0,0.45)]"
          style={{
            left: textSelectionUi.left,
            top: textSelectionUi.top,
            maxWidth: "min(100vw - 1rem, 280px)",
          }}
        >
          <p className="max-w-full truncate px-1 text-center text-[10px] font-medium text-blue-800 dark:text-blue-200 md:hidden">
            已选：{textSelectionUi.text}
          </p>
          <div className="flex flex-nowrap items-center justify-center gap-1">
            <Button
            type="button"
            variant="secondary"
            className="px-2 py-1 text-xs"
            onClick={() => {
              const phrase = (
                textSelectionUi.text ||
                selectionTextSnapshotRef.current ||
                ""
              ).trim();
              if (!phrase) return;
              addVocabFromText(phrase, cloneDomRangeInArticle());
            }}
          >
            {addVocabLabel}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="px-2 py-1 text-xs"
            onClick={() => {
              const phrase = (
                textSelectionUi.text ||
                selectionTextSnapshotRef.current ||
                ""
              ).trim();
              if (!phrase) return;
              addGrammarFromText(phrase, cloneDomRangeInArticle());
            }}
          >
            {addGrammarLabel}
          </Button>
          {persistArticleId ? (
            <Button
              type="button"
              variant="secondary"
              className="px-2 py-1 text-xs"
              disabled={grammarExplainLoading}
              onClick={() => void openGrammarExplainFromSelection()}
            >
              {grammarExplainLoading ? "解释中…" : "解释语法"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            className="px-2 py-1 text-xs"
            onClick={onPopoverSpeak}
          >
            发音
            </Button>
          </div>
        </div>
      ) : null}

      {vocabFormOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="presentation"
          onClick={() => setVocabFormOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-zinc-800 dark:bg-zinc-950"
            role="dialog"
            aria-modal="true"
            aria-labelledby="vocab-form-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="vocab-form-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-50"
            >
              手动添加单词
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              将按 normalized key 去重；若文中可匹配则记入 occurrence 并高亮。
            </p>
            <input
              value={vocabFormValue}
              onChange={(e) => setVocabFormValue(e.target.value)}
              className="mt-3 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              placeholder="z. B. angekündigt"
              autoFocus
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setVocabFormOpen(false)}
              >
                取消
              </Button>
              <Button
                type="button"
                onClick={async () => {
                  const t = vocabFormValue.trim();
                  if (!t) return;
                  const { nextItems, itemId, occurrenceId } =
                    mergeVocabFromFormText(vocabularyItems, articlePlain, t);
                  const preItem = nextItems.find((v) => v.id === itemId);
                  const preOcc = preItem?.occurrences.find(
                    (o) => o.id === occurrenceId,
                  );
                  let merged = finalizeArticleVocabularyItems(
                    nextItems,
                    articlePlain,
                  );
                  let selectItemId = itemId;
                  let selectOccId = alignVocabOccurrenceIdAfterFinalize(
                    itemId,
                    nextItems,
                    occurrenceId,
                    merged,
                  );
                  const targetMerged = merged.find((v) => v.id === itemId);
                  if (
                    persistEnabled &&
                    persistArticleId &&
                    persistUserId &&
                    targetMerged
                  ) {
                    const sb = getSupabaseBrowserClient();
                    const { item: saved, error } =
                      await persistManualVocabularyItem(sb, {
                        userId: persistUserId,
                        articleId: persistArticleId,
                        articlePlain,
                        language: persistLanguage,
                        item: targetMerged,
                        reactivateIfMastered: true,
                      });
                    if (error) {
                      emitPersistError(`词汇保存失败：${error}`);
                    } else if (saved) {
                      merged = applyPersistedVocabToLocalItems(merged, saved);
                      selectItemId = saved.id;
                      if (readAutoEnrichOnAdd()) {
                        setAutoEnrichVocabQueue((q) => enqueueUnique(q, saved.id));
                      }
                      selectOccId = alignVocabOccurrenceIdAfterPersist(
                        preOcc,
                        saved,
                        selectOccId,
                      );
                    }
                  }
                  const selectTarget = merged.find((v) => v.id === selectItemId);
                  pendingVocabSelectRef.current = selectItemId
                    ? {
                        itemId: selectItemId,
                        occurrenceId: selectOccId,
                        normalizedKey: selectTarget?.normalized_key,
                      }
                    : null;
                  setVocabularyItems(merged);
                  setVocabFormOpen(false);
                }}
              >
                保存
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {grammarFormOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="presentation"
          onClick={() => setGrammarFormOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-zinc-800 dark:bg-zinc-950"
            role="dialog"
            aria-modal="true"
            aria-labelledby="grammar-form-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="grammar-form-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-50"
            >
              手动添加语法问题
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              同一 normalized 片段去重，新位置加入 occurrences。
            </p>
            <textarea
              value={grammarFormValue}
              onChange={(e) => setGrammarFormValue(e.target.value)}
              rows={3}
              className="mt-3 w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
              placeholder={persistLanguage === "en" ? "粘贴或输入英语句子…" : "粘贴或输入德语句子…"}
            />
            <div className="mt-4 flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={() => setGrammarFormOpen(false)}
              >
                取消
              </Button>
              <Button
                type="button"
                onClick={async () => {
                  const t = grammarFormValue.trim();
                  if (!t) return;
                  const { nextItems, itemId, occurrenceId } =
                    mergeGrammarFromFormText(grammarItems, articlePlain, t);
                  let merged = dedupeGrammarItemsBySurfaceKey(
                    finalizeArticleGrammarItems(
                      expandGrammarItemsWithRepeatedSurface(
                        nextItems,
                        articlePlain,
                      ),
                      articlePlain,
                    ),
                  );
                  let selectItemId = itemId;
                  let selectOccId = occurrenceId;
                  const targetMerged = merged.find((g) => g.id === itemId);
                  const prevOccSnapshot = targetMerged?.occurrences.find(
                    (o) => o.id === occurrenceId,
                  );
                  if (
                    persistEnabled &&
                    persistArticleId &&
                    persistUserId &&
                    targetMerged
                  ) {
                    const sb = getSupabaseBrowserClient();
                    const { item: saved, error } =
                      await persistManualGrammarItem(sb, {
                        userId: persistUserId,
                        articleId: persistArticleId,
                        articlePlain,
                        language: persistLanguage,
                        item: targetMerged,
                      });
                    if (error) {
                      emitPersistError(`语法保存失败：${error}`);
                    } else if (saved) {
                      const finalizedSaved = finalizeArticleGrammarItems(
                        [saved],
                        articlePlain,
                      )[0]!;
                      merged = dedupeGrammarItemsBySurfaceKey(
                        merged.map((g) =>
                          g.normalized_key === saved.normalized_key
                            ? finalizedSaved
                            : g,
                        ),
                      );
                      selectItemId = finalizedSaved.id;
                      if (readAutoEnrichOnAdd()) {
                        setAutoEnrichGrammarQueue((q) => enqueueUnique(q, finalizedSaved.id));
                      }
                      selectOccId = prevOccSnapshot
                        ? saved.occurrences.find(
                            (o) =>
                              occurrencePositionKey(o) ===
                              occurrencePositionKey(prevOccSnapshot),
                          )?.id ??
                          saved.occurrences[0]?.id ??
                          occurrenceId
                        : occurrenceId;
                    }
                  }
                  setGrammarItems(merged);
                  setGrammarFormOpen(false);
                  if (selectItemId) {
                    selectGrammarItem(selectItemId, selectOccId, {
                      normalizedKey: targetMerged?.normalized_key,
                    });
                  }
                }}
              >
                保存
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {grammarExplainOpen ? (
        <div
          className="fixed inset-0 z-[70] flex items-end justify-center bg-black/40 p-4 sm:items-center"
          role="presentation"
          onClick={() => {
            if (!grammarExplainLoading && !grammarExplainSaving) {
              setGrammarExplainOpen(false);
            }
          }}
        >
          <div
            className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white p-4 shadow-xl dark:border-zinc-800 dark:bg-zinc-950"
            role="dialog"
            aria-modal="true"
            aria-labelledby="grammar-explain-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="grammar-explain-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-50"
            >
              语法解释
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              选区：「{grammarExplainSelectedText}」。可编辑后保存到本篇语法（写入主解释
              explanation_zh）。
            </p>
            {grammarExplainLoading ? (
              <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
                正在生成解释…
              </p>
            ) : (
              <textarea
                value={grammarExplainDraft}
                onChange={(e) => setGrammarExplainDraft(e.target.value)}
                rows={14}
                className="mt-3 w-full resize-y rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm leading-relaxed dark:border-zinc-700 dark:bg-zinc-900"
                placeholder="解释将显示在这里，可编辑…"
              />
            )}
            {grammarExplainError ? (
              <p className="mt-2 text-xs text-red-700 dark:text-red-300" role="alert">
                {grammarExplainError}
              </p>
            ) : null}
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={grammarExplainLoading || grammarExplainSaving}
                onClick={() => setGrammarExplainOpen(false)}
              >
                关闭
              </Button>
              <Button
                type="button"
                disabled={
                  grammarExplainLoading ||
                  grammarExplainSaving ||
                  !grammarExplainDraft.trim()
                }
                onClick={() => void saveGrammarExplainToArticle()}
              >
                {grammarExplainSaving ? "保存中…" : "保存到本篇语法"}
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {showMobileSheet ? (
        <div
          className="pointer-events-none fixed inset-0 z-40 bg-black/40 md:hidden"
          role="presentation"
          aria-hidden
        />
      ) : null}

      {showMobileSheet ? (
        <div
          ref={mobileSheetScrollRef}
          className="fixed inset-x-0 bottom-0 z-50 max-h-[min(360px,50dvh)] overflow-y-auto rounded-t-2xl border border-zinc-200 bg-white p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-2xl dark:border-zinc-800 dark:bg-zinc-950 md:hidden"
        >
          <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-zinc-300 dark:bg-zinc-700" />
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
              详情
            </p>
            <button
              type="button"
              className="rounded-lg px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
              onClick={() => {
                if (tab === "vocab") setVocabSelection(null);
                else if (tab === "grammar") setGrammarSelection(null);
              }}
            >
              关闭
            </button>
          </div>
          <div className="mt-2">
            {tab === "vocab"
              ? vocabDetailOnly
              : tab === "grammar"
                ? grammarDetailOnly
                : null}
          </div>
        </div>
      ) : null}
    </ContentLanguageProvider>
  );
}
