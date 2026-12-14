// База знаний: разделы, статьи/курсы/тесты, вопросы, квалификации, прогресс, сертификаты.
import { Ctx, uid, isoT } from './ctx.js';
import { ARTICLE_SECTIONS, ARTICLE_TITLES, CERT_TITLES } from '../names.js';
import { D } from '../core.js';

export function genKnowledge(c: Ctx): void {
  const { sql, rng, asOf } = c;
  const secs = ARTICLE_SECTIONS.slice(0, 6);
  sql.insert('knowledge_sections', ['title', 'cover_url', 'description', 'sort_order'],
    secs.map((t, i) => ({ title: t, cover_url: `https://cdn.anomaliya.demo/kb/sec${i}.jpg`, description: `Подборка материалов: ${t.toLowerCase()}`, sort_order: (i + 1) * 10, _c: asOf - 90 * D })),
    (_r, i) => `kbsec:${i}`);
  const secIds = secs.map((_s, i) => uid(`kbsec:${i}`));
  const arts = Array.from({ length: 14 }, (_, i) => ({ idx: i, kind: [5, 11].includes(i) ? 'test' : [2, 7].includes(i) ? 'course' : 'article', sec: i % secs.length, title: ARTICLE_TITLES[i % ARTICLE_TITLES.length], premium: rng.chance(0.3) }));
  sql.insert('knowledge_articles', ['section_id', 'kind', 'title', 'cover_url', 'body', 'read_minutes', 'is_premium', 'qualification_requirement_id', 'pass_threshold_pct', 'sort_order'],
    arts.map((a, i) => ({ section_id: secIds[a.sec], kind: a.kind, title: a.title, cover_url: `https://cdn.anomaliya.demo/kb/a${i}.jpg`,
      body: sql.j([{ type: 'h2', text: 'Суть' }, { type: 'p', text: `Материал «${a.title}»: практика комьюнити предпринимателей, чек-листы и шаблоны.` }]),
      read_minutes: rng.i(4, 25), is_premium: a.premium, qualification_requirement_id: null, pass_threshold_pct: 70, sort_order: (i + 1) * 10, _c: asOf - rng.i(20, 90) * D })),
    (_r, i) => `kbart:${i}`);
  c.articleIds = arts.map((a) => uid(`kbart:${a.idx}`));
  c.testArticleIds = arts.filter((a) => a.kind === 'test').map((a) => uid(`kbart:${a.idx}`));
  const qrows: any[] = []; let qi = 0;
  for (const a of arts) if (a.kind === 'test') for (let q = 0; q < 5; q++) {
    qrows.push({ article_id: uid(`kbart:${a.idx}`), question: `${a.title}: вопрос ${q + 1} о практике применения`,
      options: sql.j(['Верный ответ', 'Неверный вариант', 'Тоже неверный']), correct_index: q % 3, sort_order: q, _c: asOf - 80 * D }); qi++;
  }
  sql.insert('test_questions', ['article_id', 'question', 'options', 'correct_index', 'sort_order'], qrows, (_r, i) => `tq:${i}`);
  const quals: Array<[string, string, string[], string | null, string | null]> = [
    ['investor_basic', 'Базовый инвестор', ['project_participate'], null, 'growth'],
    ['investor_loans', 'Инвестор займов', ['contract_create'], 'investor_basic', 'syndicate'],
    ['project_author', 'Автор проектов', ['project_financials'], null, 'growth'],
    ['community_moderator', 'Модератор сообщества', ['rating_analytics'], null, null]];
  sql.insert('qualifications', ['code', 'name', 'description', 'requires_qualification_id', 'alt_paid_plan', 'feature_keys', 'sort_order'],
    quals.map(([code, name, fk, prereq, alt], i) => ({ code, name, description: `Трек «${name}»: материалы базы знаний и тест для открытия функций без оплаты.`,
      requires_qualification_id: prereq ? uid(`qual:${prereq}`) : null, alt_paid_plan: alt, feature_keys: fk, sort_order: (i + 1) * 10, _c: asOf - 90 * D })),
    (r) => `qual:${r['code']}`);
  const qreq: any[] = [];
  for (const [code] of quals) {
    ([['course', 'Пройти материал «Платёжный календарь»'], ['test', 'Сдать тест с порога 70%'], ['document', 'Загрузить анкету инвестора']] as const).forEach(([typ, label], j) => {
      qreq.push({ qualification_id: uid(`qual:${code}`), type: typ, ref_id: ['course', 'test'].includes(typ) ? c.articleIds[j % c.articleIds.length] : null, label, sort_order: (j + 1) * 10, _c: asOf - 90 * D });
    });
  }
  sql.insert('qualification_requirements', ['qualification_id', 'type', 'ref_id', 'label', 'sort_order'], qreq,
    (r, i) => `qreq:${r['qualification_id']}:${i}`);
  const pr: any[] = [];
  for (const u of rng.sample(c.users, Math.max(12, Math.round(c.users.length / 4)))) {
    for (const aid of rng.sample(c.articleIds, rng.i(2, 5))) {
      const pct = rng.pick([30, 60, 100, 100]);
      pr.push({ article_id: aid, user_id: u.id, progress_pct: pct, completed_at: pct === 100 ? isoT(asOf - rng.i(1, 40) * D) : null, _c: asOf - rng.i(5, 60) * D });
    }
  }
  sql.insert('article_progress', ['article_id', 'user_id', 'progress_pct', 'completed_at'], pr, (r) => `ap:${r['article_id']}:${r['user_id']}`);
  const at: any[] = [];
  for (const tid of c.testArticleIds) for (const u of rng.sample(c.users, 8)) {
    const sp = rng.i(55, 100);
    at.push({ test_id: tid, user_id: u.id, score_pct: sp, passed: sp >= 70, answers: sql.j({}), attempted_at: isoT(asOf - rng.i(1, 45) * D), _c: asOf - rng.i(1, 45) * D });
  }
  sql.insert('test_attempts', ['test_id', 'user_id', 'score_pct', 'passed', 'answers', 'attempted_at'], at, (r, i) => `ta:${r['test_id']}:${r['user_id']}:${i}`);
  const demoList = Object.values(c.demo);
  const pool = [...demoList.slice(0, 2), ...rng.sample(c.users.filter((u) => !demoList.includes(u)), Math.max(16, Math.round(c.users.length * 0.22)) - 2)];
  sql.insert('certificates', ['user_id', 'article_id', 'number', 'title', 'issued_at', 'is_paid', 'price', 'pdf_url', 'status'],
    pool.map((u, i) => {
      const paid = rng.chance(0.35);
      return { user_id: u.id, article_id: rng.pick(c.articleIds), number: `AN-CERT-${String(i + 1).padStart(6, '0')}`,
        title: rng.pick(CERT_TITLES), issued_at: isoT(asOf - rng.i(2, 80) * D), is_paid: paid, price: paid ? rng.i(2000, 6000) : null,
        pdf_url: `https://cdn.anomaliya.demo/certs/${i + 1}.pdf`, status: 'issued', _c: asOf - rng.i(2, 80) * D };
    }), (_r, i) => `cert:${i}`);
}
