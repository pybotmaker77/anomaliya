// Ядро генератора: конфиг, окна свежести (ТЗ-A07-L05), справочники-константы.
// Значения сумм/процентов — из ТЗ §3.5.3; правки заказчика без кода допустимы через numbers.yaml (см. demo-mode.md).
export interface SeedConfig {
  rows: number;          // масштаб: число пользователей (норматив 50–100)
  seed: number;          // детерминированный PRNG-ключ (ТЗ-SEED-02)
  asOfMs: number;        // «now» показа: все даты = asOf − offset (ТЗ-SYN-04)
  scale: number;         // множитель объёмов относительно норматива §3.5.1
}

export const DEFAULTS = { rows: 60, seed: 20261213 };

// ── Нормативы §3.5.1 (минимумы приёмки) ─────────────────────────────────────
export const NORM = {
  users: [50, 100], businesses: [60, 120], blog_posts: 200, comments: 300, likes: 1200,
  stories_active: [12, 20], follows: 400, chats: [25, 35], messages: 400, projects: [10, 15],
  project_participants: [40, 60], contracts: [10, 15], contract_offers: [6, 10],
  tens: [5, 7], ten_members: [40, 60], ten_invites: [4, 6], challenges: [3, 4],
  knowledge_articles: 12, certificates: [15, 25], events_calendar: [30, 45],
} as const;

// ── Цифровые ориентиры §3.5.3 ───────────────────────────────────────────────
export const NUM = {
  plans: [{ code: 'start', name: 'Старт', price: 3900 }, { code: 'growth', name: 'Рост', price: 7900 }, { code: 'syndicate', name: 'Синдикат', price: 14900 }] as const,
  options: [{ code: 'invest_radar', name: 'Инвестиционный радар', price: 1900 }, { code: 'boosted_profile', name: 'Усиленный профиль', price: 900 },
            { code: 'second_business', name: 'Второй бизнес', price: 1200 }, { code: 'early_challenges', name: 'Ранний доступ к челленджам', price: 1500 }] as const,
  raiseMin: 300_000, raiseMax: 5_000_000,           // CHECK БД шире: 100 тыс…50 млн (вердикт DDL-1)
  ticketMin: 50_000, ticketMax: 300_000, returnPct: [20, 45], termMonths: [3, 24],
  loanMin: 50_000, loanMax: 500_000,                 // CHECK БД: 10 тыс…1 млн
  rateMin: 15, rateMax: 25, loanDays: [15, 365],
  tenPointsSeason: [500, 5000], prizeFund: [100_000, 300_000], certPrice: [2_000, 6_000],
} as const;

// ── Окна свежести (ТЗ-A07-L05) ───────────────────────────────────────────────
export const H = 3_600_000, D = 86_400_000;
export const FRESH = { postHot: 24 * H, postWarm: 72 * H, postWindow: 14 * D, postTail: 30 * D,
                       chatMax: 6 * H, storyTtl: 24 * D, upcomingDays: 14 } as const;

// 14 ключей гейтинга — словарь 3.2.C0.2 (G12); порядок = sort для сверки с features.ts
export const FEATURES: Array<{ key: string; title: string; kyc?: boolean; membership?: boolean; lock: string; target: string; screen: string }> = [
  { key: 'premium_content', title: 'Премиум-контент ленты', lock: 'lock-blur-feed', target: 'E71', screen: 'E10' },
  { key: 'project_financials', title: 'Финансы проекта', lock: 'lock-card', target: 'E71', screen: 'E43' },
  { key: 'project_private_chat', title: 'Приватный чат проекта', membership: true, lock: 'lock-inline', target: 'E71', screen: 'E20' },
  { key: 'project_documents_premium', title: 'Документы проекта', lock: 'lock-inline', target: 'E71', screen: 'E43' },
  { key: 'contract_full_terms', title: 'Полные условия договора', lock: 'lock-card', target: 'E71', screen: 'E47' },
  { key: 'project_participate', title: 'Участие в проекте', kyc: true, lock: 'lock-banner', target: 'E71', screen: 'E44' },
  { key: 'contract_create', title: 'Создание займа', kyc: true, lock: 'lock-banner', target: 'E71', screen: 'E48' },
  { key: 'ten_private_stats', title: 'Статистика десятки', membership: true, lock: 'lock-card', target: 'E71', screen: 'E49' },
  { key: 'rating_analytics', title: 'Аналитика рейтинга', lock: 'lock-inline', target: 'E71', screen: 'E50' },
  { key: 'certificate_paid_download', title: 'Платный сертификат', lock: 'lock-card', target: 'E71', screen: 'E55' },
  { key: 'business_finance', title: 'Финансы бизнеса', lock: 'lock-card', target: 'E71', screen: 'E61' },
  { key: 'profile_finance_blocks', title: 'Финансовые блоки профиля', lock: 'lock-inline', target: 'E71', screen: 'E70' },
  { key: 'search_advanced_filters', title: 'Расширенные фильтры поиска', lock: 'lock-empty', target: 'E71', screen: 'E12' },
  { key: 'knowledge_premium_article', title: 'Премиум-материалы базы знаний', lock: 'lock-blur-feed', target: 'E71', screen: 'E53' },
];

export const DEMO_ACCOUNTS = [
  { slug: 'demo_investor', role: 'инвестор', gender: 'm', first: 'Артём', last: 'Ковалёв' },
  { slug: 'demo_author', role: 'автор проекта', gender: 'm', first: 'Дмитрий', last: 'Соколов' },
  { slug: 'demo_blogger', role: 'блогер', gender: 'f', first: 'Анна', last: 'Морозова' },
  { slug: 'demo_admin', role: 'админ-демо', gender: 'f', first: 'Елена', last: 'Лебедева' },
] as const;

export const HOUR = H;
