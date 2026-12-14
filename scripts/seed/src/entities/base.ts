// Справочники, пользователи, профили (порядок FK ТЗ-SEED-03).
import { Ctx, uid } from './ctx.js';
import { FEATURES, DEMO_ACCOUNTS, D, H } from '../core.js';
import { MALE_FIRST, FEMALE_FIRST, MALE_LAST, CITIES, DIRECTIONS, INTERESTS, AVATAR_BASE } from '../names.js';

const fem = (l: string) => l.endsWith('ов') || l.endsWith('ев') || l.endsWith('ин') ? l + 'а' : l;

export function genDicts(c: Ctx): void {
  const { sql, rng, asOf } = c;
  sql.insert('app_features',
    ['key', 'title', 'benefit_text', 'lock_variant', 'target_screen', 'alt_target_screen', 'kyc_required', 'membership_only', 'screen_hint', 'active'],
    FEATURES.map((f) => ({ key: f.key, title: f.title, benefit_text: 'Только для подписчиков', lock_variant: f.lock,
      target_screen: f.target, alt_target_screen: f.kyc ? 'E02' : 'E72', kyc_required: !!f.kyc, membership_only: !!f.membership,
      screen_hint: f.screen, active: true, _c: asOf - 90 * D })),
    (r) => 'feature:' + r['key']);
  const keys = FEATURES.map((f) => f.key);
  const planFk: Record<string, string[]> = { start: keys.slice(0, 3), growth: keys.slice(0, 6), syndicate: keys };
  const plans = [['start', 'Старт', 3900], ['growth', 'Рост', 7900], ['syndicate', 'Синдикат', 14900]] as const;
  sql.insert('subscription_plans',
    ['code', 'name', 'price_month', 'price_year', 'features', 'feature_keys', 'highlight', 'sort_order', 'active'],
    plans.map(([code, name, p], i) => ({ code, name, price_month: p, price_year: p * 10,
      features: sql.j(['Все точки ленты', 'Витрина проектов', 'Десятки и рейтинг', 'База знаний', 'Чаты и календарь']),
      feature_keys: planFk[code], highlight: code === 'growth', sort_order: 10 * (i + 1), active: true, _c: asOf - 90 * D })),
    (r) => 'plan:' + r['code']);
  const opts: Array<[string, string, number, string, string[]]> = [
    ['invest_radar', 'Инвестиционный радар', 1900, 'rating_analytics', ['growth', 'syndicate']],
    ['boosted_profile', 'Усиленный профиль', 900, 'profile_finance_blocks', ['start', 'growth', 'syndicate']],
    ['second_business', 'Второй бизнес', 1200, 'business_finance', ['syndicate']],
    ['early_challenges', 'Ранний доступ к челленджам', 1500, 'premium_content', ['growth', 'syndicate']]];
  sql.insert('plan_options', ['code', 'name', 'price_month', 'feature_key', 'available_in', 'active', 'sort_order'],
    opts.map(([code, name, p, fk, av], i) => ({ code, name, price_month: p, feature_key: fk, available_in: av, active: true, sort_order: 10 * (i + 1), _c: asOf - 90 * D })),
    (r) => 'plan_option:' + r['code']);
  sql.insert('community_profile', ['single_row_guard', 'name', 'tagline', 'logo_url', 'theme_overrides', 'support_chat_id', 'legal_disclaimer_invest'],
    [{ single_row_guard: true, name: 'АномалиЯ', tagline: 'Закрытое сообщество предпринимателей', logo_url: null,
       theme_overrides: sql.j({}), support_chat_id: null,
       legal_disclaimer_invest: 'Платформа не является инвестиционной платформой и не гарантирует доходность. Расчёты участники производят напрямую между собой',
       _c: asOf - 90 * D }], () => 'community:single');
  sql.insert('app_settings', ['single_row_guard', 'demo_premium_mode', 'show_demo_panel', 'auto_moderate_listings', 'bot_replies_enabled', 'season_starts_at', 'updated_by'],
    [{ single_row_guard: true, demo_premium_mode: false, show_demo_panel: false, auto_moderate_listings: true,
       bot_replies_enabled: true, season_starts_at: new Date(asOf - 120 * D).toISOString(), updated_by: null, _c: asOf - 90 * D }], () => 'settings:single');
}

export function genUsers(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const used = new Set<string>();
  const users: Ctx['users'] = [];
  for (let i = 0; i < cfg.rows; i++) {
    let slug: string, name: string, gender: 'm' | 'f';
    if (i < DEMO_ACCOUNTS.length) {
      const d = DEMO_ACCOUNTS[i]; slug = d.slug; gender = d.gender as 'm' | 'f'; name = `${d.last} ${d.first}`;
    } else {
      gender = rng.chance(0.45) ? 'f' : 'm';
      const first = rng.pick(gender === 'f' ? FEMALE_FIRST : MALE_FIRST);
      const last0 = rng.pick(MALE_LAST);
      const last = gender === 'f' ? fem(last0) : last0;
      name = `${last} ${first}`; slug = `u${first.toLowerCase()}${String(i)}`;
      if (used.has(name)) continue;
    }
    used.add(name);
    const u = { id: uid(`user:${slug}`), idx: users.length, phone: `+7900${String(users.length + 1).padStart(8, '0')}`,
      name, slug, gender, city: rng.pick(CITIES), dir: rng.pick(DIRECTIONS), ...(i < DEMO_ACCOUNTS.length ? { demo: DEMO_ACCOUNTS[i].slug } : {}) };
    users.push(u as any);
    if (i < DEMO_ACCOUNTS.length) c.demo[DEMO_ACCOUNTS[i].slug] = u as any;
  }
  sql.insert('users', ['phone', 'display_name', 'avatar_url', 'role_set', 'status', 'blocked_reason', 'last_seen_at', 'deleted_at'],
    users.map((u) => ({ phone: u.phone, display_name: u.name, avatar_url: `${AVATAR_BASE}/p${u.idx}.jpg`,
      role_set: u.slug === 'demo_admin' ? ['R4'] : ['R3'], status: 'active', blocked_reason: null,
      last_seen_at: new Date(asOf - rng.i(1, 40) * H).toISOString(), deleted_at: null, _c: asOf - rng.i(30, 200) * D })),
    (_r, i) => 'user:' + users[i].slug);
  sql.insert('profiles', ['user_id', 'bio', 'city', 'gender', 'direction', 'interests', 'links', 'onboarding_completed', 'onboarding_step', 'kyc_status', 'kyc_steps', 'kyc_provider_ref', 'verified_at', 'feed_filter_presets', 'notification_prefs', 'privacy'],
    users.map((u) => ({ user_id: u.id, bio: `${u.dir}. ${u.city}. Ищу партнёров и здоровые сделки.`, city: u.city, gender: u.gender,
      direction: u.dir, interests: rng.sample(INTERESTS, rng.i(3, 8)), links: sql.j([{ type: 'telegram', url: `https://t.me/${u.slug}` }]),
      onboarding_completed: true, onboarding_step: 3, kyc_status: ['demo_investor', 'demo_author'].includes(u.slug!) ? 'verified' : rng.pick(['none', 'in_progress', 'verified', 'verified']),
      kyc_steps: sql.j({ passport: 'done', photo: 'done', selfie: 'done', system: 'done' }), kyc_provider_ref: null,
      verified_at: new Date(asOf - 60 * D).toISOString(), feed_filter_presets: sql.j({}),
      notification_prefs: sql.j({ likes_comments: true, chats: true, challenges: true, broadcast: true }),
      privacy: sql.j({ profile_visibility: 'all', calendar_visibility: 'all' }), _c: asOf - rng.i(30, 200) * D })),
    (_r, i) => 'profile:' + users[i].slug);
  c.users = users;
}
