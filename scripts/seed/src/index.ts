// index.ts — точка входа D3-сида (TS-зеркало оркестрации py_fallback.build()).
// Здесь закреплён КАНОНический FK-порядок стадий генерации (F6): любой новый gen_*
// обязан вставать в этот список, иначе порядок блоков в дампе рассогласуется с FK.
// Проверку фактического порядка в готовом SQL выполняет checkFkOrder() — её вызывает
// CI после генерации (аналог проверки в tools/pvalidate.py).

export interface Stage { name: string; tables: string[] }

/** Порядок == FK-порядок. Не переставлять без сверки с supabase/migrations. */
export const PIPELINE: Stage[] = [
  { name: 'gen_dicts',      tables: ['app_features', 'subscription_plans', 'plan_options', 'community_profile', 'app_settings'] },
  { name: 'gen_users',      tables: ['users', 'profiles'] },
  { name: 'gen_businesses', tables: ['businesses'] },
  { name: 'gen_projects',   tables: ['projects', 'project_participants', 'project_metrics', 'project_documents'] },
  { name: 'gen_feed',       tables: ['blog_posts', 'comments', 'likes', 'stories', 'follows'] },
  { name: 'gen_contracts',  tables: ['contracts', 'contract_offers', 'contract_events'] },
  { name: 'gen_tens',       tables: ['tens', 'ten_members', 'ten_events'] },
  { name: 'gen_ratings',    tables: ['ratings', 'challenges', 'challenge_progress', 'awards', 'ten_invites'] },
  { name: 'gen_knowledge',  tables: ['knowledge_sections', 'knowledge_articles', 'test_questions',
                                     'qualifications', 'qualification_requirements', 'article_progress',
                                     'test_attempts', 'certificates'] },
  { name: 'gen_chats',      tables: ['chats', 'chat_members', 'messages'] },
  { name: 'gen_rest',       tables: ['entitlements', 'payments_demo', 'view_events', 'events_calendar',
                                     'event_participants', 'notifications', 'moderation_queue', 'reports', 'bot_replies'] },
];

/** Колонка → таблица-цель (для статической проверки порядка по тексту дампа). */
export const FK_TARGETS: Record<string, string> = {
  user_id: 'users', owner_id: 'users', author_id: 'users', borrower_id: 'users', lender_id: 'users',
  guarantor_id: 'users', captain_user_id: 'users', actor_id: 'users', sender_id: 'users',
  created_by: 'users', reporter_id: 'users', granted_by: 'users', follower_id: 'users',
  project_id: 'projects', post_id: 'blog_posts', contract_id: 'contracts', ten_id: 'tens',
  challenge_id: 'challenges', chat_id: 'chats', event_id: 'events_calendar',
  section_id: 'knowledge_sections', article_id: 'knowledge_articles',
  qualification_id: 'qualifications', subject_id: 'tens',
};

const INSERT_RE = /^INSERT INTO ([a-z_]+) /gm;

/** Позиция первой строки каждой таблицы в тексте дампа. */
function positions(sql: string): Map<string, number> {
  const pos = new Map<string, number>();
  let m: RegExpExecArray | null;
  INSERT_RE.lastIndex = 0;
  while ((m = INSERT_RE.exec(sql))) if (!pos.has(m[1])) pos.set(m[1], m.index);
  return pos;
}

/** Возвращает список нарушений: «таблица X ссылается на Y, блок Y идёт позже». */
export function checkFkOrder(sql: string): string[] {
  const pos = positions(sql);
  const bad: string[] = [];
  for (const [table, at] of pos) {
    const blockStart = at;
    const nextInsert = sql.indexOf('\nINSERT INTO ', blockStart + 1);
    const block = sql.slice(blockStart, nextInsert < 0 ? sql.length : nextInsert);
    const header = block.split('VALUES')[0];
    const cols = header.slice(header.indexOf('(') + 1, header.indexOf(')')).split(',').map(c => c.trim());
    for (const [col, target] of Object.entries(FK_TARGETS)) {
      const idx = cols.indexOf(col);
      if (idx < 0) continue;
      // ссылка опасна, только если в колонке есть не-NULL значения (NULL FK законны всегда)
      const hasValue = /\bNOT NULL\b/.test(block) || blockIncludesNonNull(block, idx);
      if (!hasValue) continue;
      const tPos = pos.get(target);
      if (tPos === undefined) { bad.push(`${table}: нет блока ${target}`); continue; }
      if (tPos > at) bad.push(`${table} вставляется раньше ${target}`);
    }
  }
  return bad;
}

/true — эвристика: в позиции idx встречается литерал, отличный от NULL/'' (для сида
// достаточно проверить, что блок содержит хотя бы одну кавычку до первой запятой строки).
function blockIncludesNonNull(block: string, idx: number): boolean {
  const rowsPart = block.slice(block.indexOf('VALUES'));
  const firstRow = rowsPart.slice(rowsPart.indexOf('(') + 1);
  let depth = 0, k = 0, col = 0, inq = false, start = -1;
  while (k < firstRow.length) {
    const ch = firstRow[k];
    if (ch === "'") { if (!inq && col === idx) start = k; inq = !inq; k++; continue; }
    if (!inq && ch === ',' && depth === 0) {
      if (col === idx) { start = start < 0 ? k : start; break; }
      col++; k++; start = -1; continue;
    }
    if (!inq && (ch === '(' || ch === '[')) depth++;
    if (!inq && (ch === ')' || ch === ']')) { if (depth === 0) { if (col === idx) { start = start < 0 ? k : start; break; } depth--; } else depth--; }
    if (start < 0 && col === idx && !inq) start = k;
    k++;
  }
  if (start < 0) return false;
  return firstRow.slice(start, start + 4) !== 'NULL';
}

/** Сверка состава таблиц дампа с реестром PIPELINE (ловит «забыли новую таблицу»). */
export function checkCoverage(sql: string): { missing: string[]; extra: string[] } {
  const planned = new Set(PIPELINE.flatMap(s => s.tables));
  const found = new Set(positions(sql).keys());
  return {
    missing: [...planned].filter(t => !found.has(t)),
    extra: [...found].filter(t => !planned.has(t)),
  };
}
