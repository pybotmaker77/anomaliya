/** STATUS mock-only до смены на DataPort. */
/**
 * data-access/ext/knowledge — мок домена «БИБЛИОТЕКА ЗНАНИЙ» (экран E90).
 *
 * ВНИМАНИЕ (сверка с источниками, 2026-12-19):
 * Таблиц `kb_articles`, `kb_files`, `saved_posts` НЕТ в каноне `@anomaliya/types`
 * (schema.types.ts, ТЗ-АН1v2-DDL) — там домен знания описан таблицами
 * `knowledge_sections` / `knowledge_articles`. Grep `CREATE TABLE kb` по доступным
 * источникам (сессия + воркспейс) ничего не вернул: DDL этих таблиц в репозитории
 * отсутствует. Поэтому Row-типы ниже объявлены ЛОКАЛЬНО (общие файлы по задаче не
 * правятся) и повторяют контракт `RowBase` из schema.types.ts (G0):
 * id / created_at / updated_at / is_seed. Типы помечены provisional — при появлении
 * миграции их владелец (D2) перенесёт их в schema.types.ts, а мок переключится.
 *
 * Гейтинг премиум-статей на реальном бэкенде идёт через FeatureKey
 * 'knowledge_premium_article' (словарь 02d §3.2.C0.2); здесь — флаг is_premium.
 */

/** Локальное зеркало RowBase (G0, schema.types.ts) — общий файл не трогаем. */
export interface KbRowBase {
  id: string;
  created_at: string;
  updated_at: string;
  is_seed: boolean;
}

/** Категории библиотеки (машинные коды; человекочитаемые метки — KB_CATEGORY_LABELS). */
export type KbCategoryCode = 'finance' | 'marketing' | 'legal' | 'scaling';

export const KB_CATEGORY_LABELS: Readonly<Record<KbCategoryCode, string>> = {
  finance: 'Финансы',
  marketing: 'Маркетинг',
  legal: 'Право',
  scaling: 'Масштабирование',
};

/** Блок текста статьи (структура как body у knowledge_articles: массив блоков). */
export interface KbBodyBlock {
  readonly kind: 'h' | 'p';
  readonly text: string;
}

/** Таблица `kb_articles` (provisional, см. шапку файла). */
export interface KbArticlesRow extends KbRowBase {
  category: KbCategoryCode;
  title: string;
  excerpt: string;
  body: KbBodyBlock[];
  tags: string[];
  views: number;
  is_premium: boolean;
  read_minutes: number | null;
}

/** Таблица `kb_files` (provisional): PDF-приложения к статьям. */
export interface KbFilesRow extends KbRowBase {
  article_id: string;
  title: string;
  /** Путь к PDF внутри storage-баucketа kb-files (мокрый url). */
  url: string;
  size_bytes: number;
  pages: number;
}

/** Таблица `saved_posts` (provisional): закладки пользователя на посты ленты (E13). */
export interface SavedPostsRow extends KbRowBase {
  post_id: string;
  author_name: string;
  excerpt: string;
  saved_at: string;
}

// ---------------------------------------------------------------------------
// Сиды
// ---------------------------------------------------------------------------

const SEED_TS = '2026-11-01T09:00:00Z';

function base(id: string, offsetDays: number): KbRowBase {
  const iso = new Date(Date.parse(SEED_TS) + offsetDays * 86_400_000).toISOString();
  return { id, created_at: iso, updated_at: iso, is_seed: true };
}

const ARTICLES: KbArticlesRow[] = [
  {
    ...base('kb-art-01', 0),
    category: 'finance',
    title: 'Как считать unit-экономику перед раундом',
    excerpt: 'CAC, LTV, маржинальность на юнит: что реально смотрят инвесторы в цифрах вашего питча.',
    body: [
      { kind: 'h', text: 'Зачем инвестору юнит, а не выручка' },
      { kind: 'p', text: 'Выручка показывает масштаб, юнит-экономика — повторяемость. Инвестер проверяет, что каждый привлечённый клиент приносит больше, чем стоит.' },
      { kind: 'h', text: 'Минимальный набор метрик' },
      { kind: 'p', text: 'CAC по каналам, валовая маржа с юнита, LTV за горизонт удержания, срок окупаемости CAC. Если окупаемость больше 12 месяцев — раунд будет дорогим.' },
    ],
    tags: ['unit-экономика', 'раунд', 'метрики'],
    views: 4820,
    is_premium: false,
    read_minutes: 7,
  },
  {
    ...base('kb-art-02', 1),
    category: 'finance',
    title: 'Кассовые разрывы: диагностика и страховка',
    excerpt: 'Модель движения денег на 13 недель, Buffer-правило и инструменты перекрытия разрыва.',
    body: [
      { kind: 'h', text: 'Прибыль есть, денег нет' },
      { kind: 'p', text: 'Разрыв — это не про убытки, а про график платежей. 13-недельная модель cash flow ловит яму за месяц до того, как она случится.' },
      { kind: 'h', text: 'Практика: правило Buffer' },
      { kind: 'p', text: 'Держите резерв на 4 недели постоянных расходов. Перекрытие разрыва: факторинг, овердрафт, договорные авансы — сравните стоимость денег.' },
    ],
    tags: ['cash-flow', 'разрывы', 'резервы'],
    views: 3110,
    is_premium: true,
    read_minutes: 9,
  },
  {
    ...base('kb-art-03', 2),
    category: 'finance',
    title: 'Финмодель за вечер: шаблон P&L',
    excerpt: 'Простая структура отчёта о прибылях и убытках для собственника, который считает сам.',
    body: [
      { kind: 'h', text: 'Три среза P&L' },
      { kind: 'p', text: 'Валовая прибыль, операционная, чистая. Не смешивайте EBITDA и деньги на счёте — между ними капex и оборотный капитал.' },
      { kind: 'h', text: 'Сценарии' },
      { kind: 'p', text: 'Пессимистичный / базовый / оптимистичный, минимум на 12 месяцев вперёд. Шаблон PDF — во вложении к статье.' },
    ],
    tags: ['P&L', 'финмодель', 'шаблон'],
    views: 6740,
    is_premium: false,
    read_minutes: 6,
  },
  {
    ...base('kb-art-04', 3),
    category: 'marketing',
    title: 'Воронка продаж: от охвата до сделки',
    excerpt: 'Где теряются лиды и какие конверсии считаются нормой на малом бизнесе.',
    body: [
      { kind: 'h', text: 'Пять этапов, четыре конверсии' },
      { kind: 'p', text: 'Охват → клик → заявка → квалификацию → сделка. Ищите этап с провалом относительно бенчмарка — там и лежат ваши деньги.' },
      { kind: 'h', text: 'Скорость ответа' },
      { kind: 'p', text: 'Ответ на заявку в первые 5 минут увеличивает конверсию в контакт в разы. Это самый дешёвый рычаг воронки.' },
    ],
    tags: ['воронка', 'конверсии', 'лиды'],
    views: 5230,
    is_premium: false,
    read_minutes: 8,
  },
  {
    ...base('kb-art-05', 4),
    category: 'marketing',
    title: 'Партнёрский маркетинг: как платить за результат',
    excerpt: 'CPA-модели, агентские договоры и защита от накрутки при оплате за лид.',
    body: [
      { kind: 'h', text: 'Модели оплаты' },
      { kind: 'p', text: 'За клик, за лид, за продажу. Для дорогого B2B фиксируйте оплату за квалифицированную заявку с критериями квалификации в договоре.' },
      { kind: 'h', text: 'Антифрод' },
      { kind: 'p', text: 'Сквозная аналитика, whitelist источников, право на аудит звонков. Без этих пунктов CPA превращается в спонсорство накрутчиков.' },
    ],
    tags: ['CPA', 'партнёрка', 'антифрод'],
    views: 2890,
    is_premium: true,
    read_minutes: 10,
  },
  {
    ...base('kb-art-06', 5),
    category: 'marketing',
    title: 'Контент-план для собственника',
    excerpt: 'Личный бренд основателя без агентства: ритм, рубрики, делегирование.',
    body: [
      { kind: 'h', text: 'Ритм важнее объёма' },
      { kind: 'p', text: 'Два поста в неделю весь год сильнее, чем ежедневный марафон две недели. Рубрики: закулисье, цифры, кейсы клиентов, команда.' },
      { kind: 'h', text: 'Делегирование' },
      { kind: 'p', text: 'Собственник диктует — ассистент собирает, редактор шлифует. Ваше время — только смыслы и публикация.' },
    ],
    tags: ['личный бренд', 'контент', 'делегирование'],
    views: 3960,
    is_premium: false,
    read_minutes: 5,
  },
  {
    ...base('kb-art-07', 6),
    category: 'legal',
    title: 'Договор займа: 10 пунктов безопасности',
    excerpt: 'Что проверить в договоре займа между физлицами и ООО до подписания.',
    body: [
      { kind: 'h', text: 'Существенные условия' },
      { kind: 'p', text: 'Сумма прописью, срок, ставка, порядок возврата, ответственность. Отсутствие срока возврата — законные сюрпризы для обеих сторон.' },
      { kind: 'h', text: 'Чек-лист' },
      { kind: 'p', text: 'Полный чек-лист из 10 пунктов с формулировками — PDF во вложении. Используйте перед каждой передачей денег.' },
    ],
    tags: ['займ', 'договор', 'чек-лист'],
    views: 7410,
    is_premium: false,
    read_minutes: 11,
  },
  {
    ...base('kb-art-08', 7),
    category: 'legal',
    title: 'Защита интеллектуальной собственности в партнёрстве',
    excerpt: 'Кому принадлежат товарный знак, код и клиентская база при совместном проекте.',
    body: [
      { kind: 'h', text: 'Фиксируйте на входе' },
      { kind: 'p', text: 'Споры о правах всплывают при выходе партнёра или продаже бизнеса. Распределение долей в ИС фиксируется корпоративным договором до старта.' },
      { kind: 'h', text: 'Практические механизмы' },
      { kind: 'p', text: 'Регистрация ТЗ на компанию, перевод кода по акту, NNN-соглашения, опцион на долю уходящего партнёра.' },
    ],
    tags: ['ИС', 'партнёрство', 'товарный знак'],
    views: 2540,
    is_premium: true,
    read_minutes: 12,
  },
  {
    ...base('kb-art-09', 8),
    category: 'legal',
    title: 'Оферта и чек-лист согласия инвестора',
    excerpt: 'Как оформить публичное предложение доли так, чтобы потом не расторгать сделки.',
    body: [
      { kind: 'h', text: 'Оферта — это не лендинг' },
      { kind: 'p', text: 'Существенные условия, риски, порядок акцепта. Расхождение сайта и договора — основание признать сделку незаключённой.' },
      { kind: 'h', text: 'Шаблон' },
      { kind: 'p', text: 'Типовая структура оферты и согласие инвестора — PDF во вложении к статье.' },
    ],
    tags: ['оферта', 'инвесторы', 'риски'],
    views: 1980,
    is_premium: true,
    read_minutes: 9,
  },
  {
    ...base('kb-art-10', 9),
    category: 'scaling',
    title: 'Найм первого РОПа: профиль и тесты',
    excerpt: 'Как выбрать руководителя отдела продаж, когда у вас до него не было отдела.',
    body: [
      { kind: 'h', text: 'Играющий тренер' },
      { kind: 'p', text: 'Первому РОПу нужно строить процесс руками, а не «масштабировать». Ищите опыт 0→1, а не управление отделом на 50 человек.' },
      { kind: 'h', text: 'Испытательный проект' },
      { kind: 'p', text: 'Платный пилот на 2–4 недели с измеримым заданием: аудит текущей воронки и план на квартал. Так видно мышление, а не резюме.' },
    ],
    tags: ['найм', 'РОП', 'продажи'],
    views: 4370,
    is_premium: false,
    read_minutes: 8,
  },
  {
    ...base('kb-art-11', 10),
    category: 'scaling',
    title: 'Франшиза или сеть: сравнение моделей',
    excerpt: 'Юнит-экономика собственной точки против паушального платежа и роялти.',
    body: [
      { kind: 'h', text: 'Чья скорость, чей капитал' },
      { kind: 'p', text: 'Сеть растёт вашим капиталом и вашей скоростью; франшиза — чужим капиталом и чужой дисциплиной. Сравните вклад в прибыль на вложенный рубль.' },
      { kind: 'h', text: 'Математика сравнения' },
      { kind: 'p', text: 'Расчёт на трёх годах с учётом стоимости контроля качества — таблица в PDF-приложении.' },
    ],
    tags: ['франшиза', 'сеть', 'юнит-экономика'],
    views: 3320,
    is_premium: true,
    read_minutes: 13,
  },
  {
    ...base('kb-art-12', 11),
    category: 'scaling',
    title: 'Выход в новый регион: чек-лист запуска',
    excerpt: 'Локальная команда, логистика, адаптация продукта и точка выхода из пилота.',
    body: [
      { kind: 'h', text: 'Пилот с критериями' },
      { kind: 'p', text: 'Регион открывается пилотом на 3 месяца с заранее записанными метриками успеха и ценой выхода. Без этого пилот превращается в пожирателя маржи.' },
      { kind: 'h', text: 'Команда на месте' },
      { kind: 'p', text: 'Наёмный управленец из региона работает лучше командированного: свои связи, своя стоимость жизни, меньше токсичности «москвичей».' },
    ],
    tags: ['регионы', 'экспансия', 'пилот'],
    views: 2110,
    is_premium: true,
    read_minutes: 10,
  },
];

const FILES: KbFilesRow[] = [
  {
    ...base('kb-file-01', 2),
    article_id: 'kb-art-03',
    title: 'Шаблон P&L (xlsx-каркас в PDF)',
    url: 'kb-files/pl-template-v1.pdf',
    size_bytes: 412_144,
    pages: 4,
  },
  {
    ...base('kb-file-02', 6),
    article_id: 'kb-art-07',
    title: 'Чек-лист договора займа, 10 пунктов',
    url: 'kb-files/loan-checklist-v2.pdf',
    size_bytes: 288_320,
    pages: 3,
  },
  {
    ...base('kb-file-03', 1),
    article_id: 'kb-art-02',
    title: 'Модель cash flow на 13 недель',
    url: 'kb-files/cashflow-13w-v1.pdf',
    size_bytes: 501_760,
    pages: 6,
  },
  {
    ...base('kb-file-04', 10),
    article_id: 'kb-art-11',
    title: 'Сравнение моделей: сеть vs франшиза',
    url: 'kb-files/franchise-vs-chain-v1.pdf',
    size_bytes: 356_864,
    pages: 5,
  },
  {
    ...base('kb-file-05', 8),
    article_id: 'kb-art-09',
    title: 'Типовая оферта и согласие инвестора',
    url: 'kb-files/offer-template-v3.pdf',
    size_bytes: 640_512,
    pages: 8,
  },
];

interface PostCatalogEntry {
  readonly author_name: string;
  readonly excerpt: string;
}

/** Каталог постов, которые можно сохранять в закладки (для toggleSave новых). */
const POST_101: PostCatalogEntry = { author_name: 'Марина К.', excerpt: 'Как мы закрывали кассовый разрыв за 9 дней через факторинг — цифры и договор.' };
const POST_102: PostCatalogEntry = { author_name: 'Игорь Д.', excerpt: 'Нанял РОПа по платному пилоту. Рассказываю задание, которое всё решило.' };
const POST_103: PostCatalogEntry = { author_name: 'Аня В.', excerpt: 'Личный бренд собственника: 40 заявок с двух постов за неделю. Разбор.' };
const POST_104: PostCatalogEntry = { author_name: 'Тимур С.', excerpt: 'Посчитал франшизу vs свою точку. Выводы неприятные, но настоящие.' };
const POST_105: PostCatalogEntry = { author_name: 'Ольга М.', excerpt: 'Инвестор потребовал изменить оферту. Показываю, где был подводный камень.' };
const POST_106: PostCatalogEntry = { author_name: 'Павел Р.', excerpt: 'Первый регион: что сломалось в логистике на второй месяц пилота.' };

const POST_CATALOG: ReadonlyMap<string, PostCatalogEntry> = new Map<string, PostCatalogEntry>([
  ['post-101', POST_101],
  ['post-102', POST_102],
  ['post-103', POST_103],
  ['post-104', POST_104],
  ['post-105', POST_105],
  ['post-106', POST_106],
]);

function seedSaved(id: string, postId: string, entry: PostCatalogEntry, savedAt: string): SavedPostsRow {
  return { ...base(id, 12), post_id: postId, author_name: entry.author_name, excerpt: entry.excerpt, saved_at: savedAt };
}

let savedPosts: SavedPostsRow[] = [
  seedSaved('sp-01', 'post-101', POST_101, '2026-12-02T14:20:00Z'),
  seedSaved('sp-02', 'post-103', POST_103, '2026-12-05T08:11:00Z'),
  seedSaved('sp-03', 'post-104', POST_104, '2026-12-09T19:42:00Z'),
  seedSaved('sp-04', 'post-105', POST_105, '2026-12-15T11:03:00Z'),
];

// ---------------------------------------------------------------------------
// API мока (все функции async — контракт как у реального порта)
// ---------------------------------------------------------------------------

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

/** Список статей с фильтрами по категории и тексту (заголовок/теги, без регистра). */
export async function getArticles(
  category?: KbCategoryCode,
  query?: string,
): Promise<KbArticlesRow[]> {
  await delay(120);
  const q = (query ?? '').trim().toLowerCase();
  return ARTICLES.filter((a) => (category === undefined || a.category === category))
    .filter(
      (a) =>
        q.length === 0 ||
        a.title.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q) ||
        a.tags.some((t) => t.toLowerCase().includes(q)),
    )
    .slice()
    .sort((l, r) => r.views - l.views);
}

/** Статья по id; null — если не найдена. */
export async function getArticleById(id: string): Promise<KbArticlesRow | null> {
  await delay(80);
  return ARTICLES.find((a) => a.id === id) ?? null;
}

/** PDF-приложения статьи (пустой массив, если вложений нет). */
export async function getArticleFiles(articleId: string): Promise<KbFilesRow[]> {
  await delay(60);
  return FILES.filter((f) => f.article_id === articleId);
}

/** Текущие закладки пользователя, свежие сверху. */
export async function getSavedPosts(): Promise<SavedPostsRow[]> {
  await delay(80);
  return savedPosts
    .slice()
    .sort((l, r) => Date.parse(r.saved_at) - Date.parse(l.saved_at));
}

/**
 * Добавить/убрать закладку поста. Возвращает итоговое состояние
 * (saved=true — добавлена, false — удалена).
 */
export async function toggleSave(postId: string): Promise<{ postId: string; saved: boolean }> {
  await delay(60);
  const idx = savedPosts.findIndex((s) => s.post_id === postId);
  if (idx >= 0) {
    savedPosts.splice(idx, 1);
    return { postId, saved: false };
  }
  const meta = POST_CATALOG.get(postId);
  if (meta === undefined) {
    throw new Error(`toggleSave: неизвестный пост ${postId}`);
  }
  const now = new Date().toISOString();
  savedPosts.push({
    id: `sp-${Date.now().toString(36)}-${postId}`,
    created_at: now,
    updated_at: now,
    is_seed: false,
    post_id: postId,
    author_name: meta.author_name,
    excerpt: meta.excerpt,
    saved_at: now,
  });
  return { postId, saved: true };
}
