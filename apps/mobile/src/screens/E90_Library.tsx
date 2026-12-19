import React from 'react';
import { FlatList, Modal, Pressable, ScrollView, View } from 'react-native';

import { spacing } from '@anomaliya/tokens';
import {
  AnBox,
  AnEmptyState,
  AnGateBadge,
  AnInput,
  AnPdfViewer,
  AnScreen,
  AnText,
} from '@anomaliya/ui-kit';
import {
  getSavedPosts,
  KB_CATEGORY_LABELS,
  toggleSave,
  type KbCategoryCode,
  type SavedPostsRow,
} from '@anomaliya/data-access/src/ext/knowledge';
import { useAppPort } from '../hooks/useAppPort';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useEntitlement } from '../hooks/useEntitlement';

/**
 * E90 — БИБЛИОТЕКА ЗНАНИЙ (порт на DataPort).
 * Состав: поиск (AnInput), горизонтальные чипы категорий, лента статей,
 * раздел «Мои закладки», модалка деталей статьи.
 *
 * Данные: каталог и детали статей идут через DataPort —
 * `knowledgeArticles(category?)` / `knowledgeArticleById(id)` (параллельная
 * ветка адаптера). Фильтр категории — серверный (параметр порта, перезагрузка
 * useAsyncResource по deps); поиск по строке остаётся клиентским useMemo по
 * уже загруженной пачке. Открытие статьи рендерится из элемента списка:
 * KnowledgeArticleView несёт `body` прямо в каталоге, второй запрос
 * (knowledgeArticleById) не требуется — он зарезервирован под глубокую ссылку.
 *
 * Раздел «Мои закладки» сознательно остался на ext-моке: saved_posts в контракт
 * DataPort параллельной веткой не добавлялся (вне объёма этого порта).
 * Словарь подписей категорий KB_CATEGORY_LABELS — статический словарь, не
 * данные; тоже оставлен на ext до его переезда в канон.
 *
 * Гейтинг: премиум-статьи закрыты (AnGateBadge); тап по такой статье при
 * отсутствии права `premium_content` НЕ открывает текст, а уводит пользователя
 * на экран тарифов через проп-колбэк `onUpgrade` (FeatureKey
 * 'knowledge_premium_article', словарь 02d §3.2.C0.2).
 *
 * Стилизация: токены (@anomaliya/tokens) и компоненты An*, hex нет.
 */

/* ---------------------------------------------------------------------------
 * SINK(E13_PostFull): ВРЕМЕННОЕ ЗЕРКАЛО контракта знаний.
 * Параллельный агент добавляет в DataPort методы knowledgeArticles/
 * knowledgeArticleById и тип KnowledgeArticleView в
 * packages/data-access/src/types.ts. На момент этой правки их в port.ts /
 * types.ts нет (проверено чтением), поэтому экран объявляет структурную копию
 * и снимает её с порта узким срезом. После мержа ветки порта:
 *   1) удалить весь этот блок;
 *   2) импортировать KnowledgeArticleView из '@anomaliya/data-access/src/types';
 *   3) zвать методы напрямую с порта (канон шире зеркала по типам UUID/ISO —
 *      структурная совместимость сохранится).
 * Поля зеркала соответствуют согласованному контракту View:
 * {id,title,excerpt,body,is_premium,views,read_minutes,tags,category,created_at}.
 * ------------------------------------------------------------------------- */
interface KnowledgeArticleView {
  readonly id: string;
  readonly title: string;
  readonly excerpt: string;
  /** Непрозрачные jsonb-блоки; рендерер извлекает строку `text` и флаг `kind==='h'`. */
  readonly body: readonly Readonly<Record<string, unknown>>[];
  readonly is_premium: boolean;
  readonly views: number;
  readonly read_minutes: number | null;
  readonly tags: readonly string[];
  /** Код категории; широкая строка — канал знаний ещё не зафиксирован как enum. */
  readonly category: string;
  readonly created_at: string;
}

/** Узкий срез DataPort по домену «знания» — SINK(E13_PostFull), см. выше. */
interface KnowledgePortSlice {
  /** Каталог статей; category === undefined — все категории. */
  knowledgeArticles(category?: string): Promise<readonly KnowledgeArticleView[]>;
  /**
   * Резерв под глубокую ссылку/шеринг: в обычном потоке не зовётся —
   * body приходит в элементе каталога, модалка рендерится из него.
   */
  knowledgeArticleById(id: string): Promise<KnowledgeArticleView | null>;
}

/** SINK(E13_PostFull): каст через unknown — порт ещё не объявил методы. */
function asKnowledgePort(port: unknown): KnowledgePortSlice {
  return port as KnowledgePortSlice;
}
/* --------------------------- конец SINK-блока ---------------------------- */

/** Порядок чипов категорий. */
const CATEGORY_ORDER: readonly KbCategoryCode[] = ['finance', 'marketing', 'legal', 'scaling'];

type CategoryFilter = KbCategoryCode | 'all';

/**
 * Подпись категории из словаря ext (словарь — не данные, вне объёма порта).
 * Категория View — широкая строка: неизвестный код показываем как есть.
 */
function categoryLabel(code: string): string {
  const labels: Readonly<Record<string, string | undefined>> = KB_CATEGORY_LABELS;
  return labels[code] ?? code;
}

/** Форматирование числа просмотров без Intl (Hermes-safe). */
function formatViews(n: number): string {
  return Math.trunc(n)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}

/** Текст одного блока body (jsonb непрозрачен: извлекаем строку `text`). */
function blockText(block: Readonly<Record<string, unknown>>): string {
  return typeof block['text'] === 'string' ? block['text'] : '';
}

/** Заголовок ли блок: канон мок-блоков `kind: 'h'`. */
function blockIsHeading(block: Readonly<Record<string, unknown>>): boolean {
  return block['kind'] === 'h';
}

export interface E90LibraryProps {
  /** Переход на экран тарифов (E71) по требованию апгрейда. */
  onUpgrade: (featureKey: string) => void;
}

export function E90_Library({ onUpgrade }: E90LibraryProps): React.JSX.Element {
  const port = useAppPort();
  const kb = asKnowledgePort(port);
  const premiumContent = useEntitlement('premium_content');

  const [query, setQuery] = React.useState('');
  const [category, setCategory] = React.useState<CategoryFilter>('all');
  // Открытая статья держим целиком: body приходит в элементе каталога,
  // повторный запрос порта при открытии не нужен.
  const [openArticle, setOpenArticle] = React.useState<KnowledgeArticleView | null>(null);

  // Категория — серверный фильтр порта: смена чипа перезагружает каталог по deps.
  const catalogRes = useAsyncResource(
    port,
    () => kb.knowledgeArticles(category === 'all' ? undefined : category),
    [category],
  );

  const visible = React.useMemo<readonly KnowledgeArticleView[]>(() => {
    const q = query.trim().toLowerCase();
    return (catalogRes.data ?? []).filter(
      (a) =>
        q.length === 0 ||
        a.title.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)),
    );
  }, [catalogRes.data, query]);

  const handleOpenArticle = React.useCallback(
    (article: KnowledgeArticleView): void => {
      if (article.is_premium && !premiumContent.hasAccess) {
        onUpgrade('knowledge_premium_article');
        return;
      }
      setOpenArticle(article);
    },
    [onUpgrade, premiumContent.hasAccess],
  );

  return (
    <AnScreen
      phase={catalogRes.phase}
      skeleton="list"
      serverMessage={catalogRes.error?.message}
      onRetry={catalogRes.retry}
    >
      <View style={{ gap: spacing.sp3 }}>
        <AnInput
          value={query}
          onChangeText={setQuery}
          placeholder="Поиск по статьям и тегам"
          autoCorrect={false}
        />

        <CategoryChips value={category} onChange={setCategory} />

        <FlatList
          data={visible}
          keyExtractor={(a) => a.id}
          scrollEnabled={false}
          contentContainerStyle={{ gap: spacing.sp2 }}
          ListEmptyComponent={<AnEmptyState glyph="📚" />}
          renderItem={({ item }) => (
            <ArticleCard article={item} onPress={() => handleOpenArticle(item)} />
          )}
        />

        <SavedPostsSection />
      </View>

      {/* Синхронный рендер из элемента каталога: отдельной загрузки нет. */}
      {openArticle !== null ? (
        <ArticleDetailModal article={openArticle} onClose={() => setOpenArticle(null)} />
      ) : null}
    </AnScreen>
  );
}

// ---------------------------------------------------------------------------
// Чипы категорий
// ---------------------------------------------------------------------------

function CategoryChips(props: {
  value: CategoryFilter;
  onChange: (next: CategoryFilter) => void;
}): React.JSX.Element {
  const chips: ReadonlyArray<{ code: CategoryFilter; label: string }> = [
    { code: 'all', label: 'Все' },
    ...CATEGORY_ORDER.map((code) => ({ code, label: categoryLabel(code) })),
  ];
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
      <View style={{ gap: spacing.sp2, flexDirection: 'row' }}>
        {chips.map((chip) => {
          const active = chip.code === props.value;
          return (
            <Pressable
              key={chip.code}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              onPress={() => props.onChange(chip.code)}
            >
              {/* Выделение активного чипа — весом текста и цветом из токенов AnText, без hex. */}
              <AnBox padding={spacing.sp2}>
                <AnText variant="bodySm" color={active ? 'secondary' : 'muted'}>
                  {active ? `■ ${chip.label}` : chip.label}
                </AnText>
              </AnBox>
            </Pressable>
          );
        })}
      </View>
    </ScrollView>
  );
}

// ---------------------------------------------------------------------------
// Карточка статьи
// ---------------------------------------------------------------------------

function ArticleCard(props: {
  article: KnowledgeArticleView;
  onPress: () => void;
}): React.JSX.Element {
  const { article } = props;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={article.title}
      onPress={props.onPress}
    >
      <AnBox padding={spacing.sp4} style={{ gap: spacing.sp2 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sp2 }}>
          <AnText variant="overline" color="secondary">
            {categoryLabel(article.category)}
          </AnText>
          {article.is_premium ? <AnGateBadge /> : null}
        </View>
        <AnText variant="h4">{article.title}</AnText>
        <AnText variant="bodySm" color="secondary">
          {article.is_premium ? 'Статья доступна по подписке' : article.excerpt}
        </AnText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sp2 }}>
          {article.tags.map((tag) => (
            <AnText key={tag} variant="caption" color="muted">
              #{tag}
            </AnText>
          ))}
        </View>
        <AnText variant="caption" color="muted">
          👁 {formatViews(article.views)}
          {article.read_minutes !== null ? ` · ${article.read_minutes} мин` : ''}
        </AnText>
      </AnBox>
    </Pressable>
  );
}

// ---------------------------------------------------------------------------
// Мои закладки
// ---------------------------------------------------------------------------

function SavedPostsSection(): React.JSX.Element {
  const [items, setItems] = React.useState<readonly SavedPostsRow[] | null>(null);
  const [failed, setFailed] = React.useState(false);

  const load = React.useCallback((): void => {
    setFailed(false);
    getSavedPosts()
      .then(setItems)
      .catch(() => setFailed(true));
  }, []);

  React.useEffect(() => {
    load();
  }, [load]);

  const handleRemove = React.useCallback(
    (postId: string): void => {
      void toggleSave(postId).then(load);
    },
    [load],
  );

  return (
    <View style={{ gap: spacing.sp2 }}>
      <AnText variant="h4">Мои закладки</AnText>
      {failed ? (
        <AnText variant="bodySm" color="secondary">
          Не удалось загрузить закладки.
        </AnText>
      ) : null}
      {(items ?? []).map((sp) => (
        <SavedPostCard key={sp.id} saved={sp} onRemove={() => handleRemove(sp.post_id)} />
      ))}
      {items !== null && items.length === 0 && !failed ? (
        <AnText variant="bodySm" color="muted">
          Пока пусто — сохраняйте полезные посты из ленты.
        </AnText>
      ) : null}
    </View>
  );
}

function SavedPostCard(props: {
  saved: SavedPostsRow;
  onRemove: () => void;
}): React.JSX.Element {
  return (
    <AnBox padding={spacing.sp3} style={{ gap: spacing.sp2 }}>
      <AnText variant="bodySm">{props.saved.author_name}</AnText>
      <AnText variant="bodySm" color="secondary">
        {props.saved.excerpt}
      </AnText>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Убрать закладку"
        onPress={props.onRemove}
      >
        <AnText variant="caption" color="muted">
          Убрать закладку
        </AnText>
      </Pressable>
    </AnBox>
  );
}

// ---------------------------------------------------------------------------
// Детали статьи — модалка: синхронный рендер из элемента каталога
// ---------------------------------------------------------------------------

function ArticleDetailModal(props: {
  article: KnowledgeArticleView;
  onClose: () => void;
}): React.JSX.Element {
  const { article } = props;

  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={props.onClose}
    >
      <AnScreen phase="ready">
        <ScrollView contentContainerStyle={{ gap: spacing.sp3, paddingBottom: spacing.sp5 }}>
          <View style={{ gap: spacing.sp2 }}>
            <AnText variant="h2">{article.title}</AnText>
            <AnText variant="caption" color="muted">
              {categoryLabel(article.category)} · 👁 {formatViews(article.views)}
            </AnText>
            {article.body.map((block, idx) => {
              const text = blockText(block);
              if (text.length === 0) {
                return null;
              }
              const heading = blockIsHeading(block);
              return (
                <AnText
                  key={`${heading ? 'h' : 'p'}-${idx.toString()}`}
                  variant={heading ? 'h4' : 'body'}
                >
                  {text}
                </AnText>
              );
            })}

            {/*
              TODO(SINK/DataPort): KnowledgeArticleView не несёт вложений
              (раньше — getArticleFiles/KbFilesRow из ext). Секция оставлена
              заглушкой, чтобы не менять визуал; вернуть per-file рендер
              AnPdfViewer после добавления файлов в проекцию порта.
            */}
            <AnText variant="h4">Приложения (PDF)</AnText>
            <AnPdfViewer
              documentTitle="Приложение к статье"
              versionLabel="—"
              loading={false}
            />

            <Pressable accessibilityRole="button" onPress={props.onClose}>
              <AnText variant="bodySm" color="secondary">
                Закрыть
              </AnText>
            </Pressable>
          </View>
        </ScrollView>
      </AnScreen>
    </Modal>
  );
}

export default E90_Library;
