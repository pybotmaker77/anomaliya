// Проекты (+участники/метрики/документы) и займы (+отклики/события). Суммы в CHECK-диапазонах канона.
import { Ctx, uid, isoT, dDate } from './ctx.js';
import { NUM, D, H } from '../core.js';
import { PROJECT_TITLES, PURPOSES, RISK_POOL, INDUSTRIES } from '../names.js';

export function genProjects(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const n = Math.max(12, Math.min(15, Math.round(cfg.rows / 4)));
  const statuses = ['collecting', 'collecting', 'collecting', 'collecting', 'collecting', 'collecting', 'collecting',
    'collecting', 'collecting', 'funded', 'running', 'completed', 'moderating', 'rejected'];
  const authorDemo = c.demo['demo_author'] ?? c.users[1];
  const titles = rng.shuffle([...PROJECT_TITLES]);
  const projects: any[] = [];
  for (let i = 0; i < n; i++) {
    const status = statuses[i % statuses.length];
    const author = i === 0 ? authorDemo : rng.pick(c.users);
    const raise = rng.i(NUM.raiseMin / 50000, NUM.raiseMax / 50000) * 50000;
    const ticket = rng.i(NUM.ticketMin / 10000, Math.max(1, Math.floor(Math.min(NUM.ticketMax, raise / 5) / 10000))) * 10000;
    const listed = asOf - rng.i(1, 25) * D;
    const raised = ['moderating', 'rejected'].includes(status) ? 0
      : ['funded', 'running', 'completed'].includes(status) ? raise : rng.i(Math.round(raise * .2), Math.round(raise * .85));
    projects.push({ idx: i, status, author, raise, raised, ticket, title: titles[i % titles.length], listed,
      term: rng.i(...NUM.termMonths), ret: +rng.float(...NUM.returnPct).toFixed(2) });
  }
  sql.insert('projects', ['author_id', 'business_id', 'title', 'cover_url', 'description', 'sector', 'raise_amount',
    'raised_amount', 'min_ticket', 'term_months', 'expected_return_pct', 'risks', 'collateral', 'slots_total', 'status', 'reject_reason', 'listed_at'],
    projects.map((p) => ({ author_id: p.author.id, business_id: null, title: p.title,
      cover_url: `https://cdn.anomaliya.demo/covers/p${p.idx}.jpg`,
      description: `${p.title}. Привлекаем ${p.raise} ₽ на ${p.term} мес. Ожидаемая доходность ${p.ret}% годовых — расчётный показатель автора, не гарантия. Целевое использование: ${rng.pick(PURPOSES).toLowerCase()}.`,
      sector: rng.pick([...INDUSTRIES]), raise_amount: p.raise, raised_amount: p.raised, min_ticket: p.ticket,
      term_months: p.term, expected_return_pct: p.ret, risks: sql.j(rng.sample(RISK_POOL, 2)),
      collateral: rng.pick([null, 'Оборудование в залоге', 'Поручительство участников']), slots_total: rng.i(5, 10),
      status: p.status, reject_reason: p.status === 'rejected' ? 'Недостаточно данных о юнит-экономике' : null,
      listed_at: p.status === 'moderating' ? null : isoT(p.listed), _c: p.listed })),
    (_r, i) => `project:${i}`);
  c.projectIds = projects.map((p) => uid(`project:${p.idx}`));
  (c as any).projects = projects;
  const prows: any[] = []; let reqLeft = 2 + rng.i(0, 1);
  for (const p of projects) {
    const pid = uid(`project:${p.idx}`);
    prows.push({ project_id: pid, user_id: p.author.id, role: 'author', amount: 0, share_pct: null, status: 'signed',
      decision_note: null, decided_by: null, decided_at: isoT(p.listed), signed_at: isoT(p.listed), _c: p.listed });
    let shareUsed = 0;
    if (['moderating', 'rejected'].includes(p.status)) continue;
    for (const u of rng.sample(c.users.filter((x) => x.id !== p.author.id), rng.i(2, 5))) {
      const requested = reqLeft > 0 && p.status === 'collecting' && rng.chance(0.3);
      if (requested) reqLeft--;
      const st = requested ? 'requested' : rng.pick(['approved', 'signed', 'signed', 'topped_up']);
      const amt = rng.i(Math.max(1, p.ticket / 10000), Math.max(1, Math.floor(p.raise / 200000))) * 10000;
      const share = +Math.min(rng.float(2, 12), 100 - shareUsed).toFixed(2); shareUsed += share;
      prows.push({ project_id: pid, user_id: u.id, role: 'investor', amount: amt, share_pct: share, status: st,
        decision_note: null, decided_by: st === 'requested' ? null : p.author.id,
        decided_at: st === 'requested' ? null : isoT(p.listed + rng.i(1, 72) * H),
        signed_at: ['signed', 'topped_up'].includes(st) ? isoT(p.listed + rng.i(24, 120) * H) : null, _c: p.listed + rng.i(1, 72) * H });
    }
  }
  sql.insert('project_participants', ['project_id', 'user_id', 'role', 'amount', 'share_pct', 'status', 'decision_note', 'decided_by', 'decided_at', 'signed_at'],
    prows, (r) => `pp:${r['project_id']}:${r['user_id']}`);
  const drows: any[] = [];
  for (const p of projects.slice(0, 10)) {
    const pid = uid(`project:${p.idx}`);
    (['offer|Оферта участия', 'agreement|Договор инвестиций', 'report|Отчёт за квартал'] as const).forEach(([dt, ttl], s) => {
      if (dt === 'report' && !['running', 'completed'].includes(p.status)) return;
      drows.push({ project_id: pid, doc_type: dt, title: `${ttl} — ${p.title.slice(0, 40)}`,
        file_url: `https://cdn.anomaliya.demo/docs/${p.idx}-${dt}.pdf`, size_bytes: rng.i(80_000, 4_000_000),
        is_premium: s > 0, for_user_id: null, _c: p.listed });
    });
  }
  sql.insert('project_documents', ['project_id', 'doc_type', 'title', 'file_url', 'size_bytes', 'is_premium', 'for_user_id'],
    drows, (r) => `pd:${r['project_id']}:${r['title']}`);
}

export function genContracts(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const n = Math.max(12, Math.min(15, Math.round(cfg.rows / 4)));
  const sts = ['draft', 'proposed', 'proposed', 'signed', 'signed', 'active', 'active', 'active', 'completed', 'completed', 'overdue', 'proposed'];
  const demoAuthor = c.demo['demo_author'] ?? c.users[1];
  const rows: any[] = []; const offers: any[] = []; const evs: any[] = []; const pubTs: number[] = [];
  for (let i = 0; i < n; i++) {
    const st = sts[i % sts.length];
    const borrower = st === 'draft' || i === 0 ? demoAuthor : rng.pick(c.users);
    const lender = ['draft', 'proposed'].includes(st) ? null : rng.pick(c.users.filter((u) => u.id !== borrower.id));
    const amt = rng.i(NUM.loanMin / 10000, NUM.loanMax / 10000) * 10000;
    const days = rng.i(15, 180);
    const rate = +rng.float(NUM.rateMin, NUM.rateMax).toFixed(2);
    const overpay = Math.round(amt * rate / 100 * days / 365);
    const coll = rng.pick(['none', 'none', 'surety', 'pledge', 'personal'] as const);
    const guar = coll !== 'surety' ? null : rng.pick(c.users.filter((u) => u.id !== borrower.id && u.id !== lender?.id));
    const pub = asOf - rng.i(2, 40) * D; pubTs.push(pub);
    const sb = ['draft', 'proposed'].includes(st) ? null : isoT(pub + rng.i(24, 96) * H);
    const sl = ['draft', 'proposed'].includes(st) ? null : isoT(pub + rng.i(97, 140) * H);
    rows.push({ code: `AN-2026-${String(i + 1).padStart(3, '0')}`, borrower_id: borrower.id, lender_id: lender?.id ?? null,
      guarantor_id: guar?.id ?? null, amount: amt, term_days: days, rate_pct: rate, overpay, total_due: amt + overpay,
      schedule: rng.pick(['end_of_term', 'end_of_term', 'monthly'] as const), purpose: rng.pick(PURPOSES), conditions: null,
      collateral_type: coll, collateral_detail: coll === 'pledge' ? 'Оборудование цеха по акту' : null,
      due_date: dDate(pub + (days + (st === 'overdue' ? 120 : 0)) * D), status: st, is_public: st === 'proposed',
      signed_at_borrower: sb, signed_at_lender: sl, borrower_rating: +rng.float(3.2, 5.0).toFixed(2), published_at: isoT(pub), _c: pub });
    const seq: Array<[string, string]> = [['draft', 'proposed'],
      ...(!['draft', 'proposed'].includes(st) ? [['proposed', 'signed']] : []),
      ...(['active', 'completed', 'overdue'].includes(st) ? [['signed', 'active']] : []),
      ...(['completed', 'overdue'].includes(st) ? [['active', st]] : [])] as any;
    let ts = pub;
    for (const [a, b] of seq) {
      ts += rng.i(24, 240) * H;
      evs.push({ contract_id: uid(`contract:${i}`), from_status: a, to_status: b, actor_id: borrower.id, note: 'Переход по регламенту сделки', event_date: isoT(ts), _c: ts });
    }
  }
  sql.insert('contracts', ['code', 'borrower_id', 'lender_id', 'guarantor_id', 'amount', 'term_days', 'rate_pct', 'overpay',
    'total_due', 'schedule', 'purpose', 'conditions', 'collateral_type', 'collateral_detail', 'due_date', 'status',
    'is_public', 'signed_at_borrower', 'signed_at_lender', 'borrower_rating', 'published_at'], rows, (_r, i) => `contract:${i}`);
  c.contractIds = rows.map((_r, i) => uid(`contract:${i}`));
  rows.forEach((r, i) => {
    const st = sts[i % sts.length];
    if (st === 'draft') return;
    rng.sample(c.users, rng.i(1, 2)).forEach((u, j) => {
      const accepted = st !== 'proposed' && j === 0;
      offers.push({ contract_id: uid(`contract:${i}`), lender_id: u.id, amount_offered: r.amount, message: 'Готов профинансировать по вашим условиям',
        status: accepted ? 'accepted' : 'pending', decided_at: accepted ? r.published_at : null, _c: pubTs[i] });
    });
  });
  sql.insert('contract_offers', ['contract_id', 'lender_id', 'amount_offered', 'message', 'status', 'decided_at'],
    offers, (r) => `co:${r['contract_id']}:${r['lender_id']}`);
  sql.insert('contract_events', ['contract_id', 'from_status', 'to_status', 'actor_id', 'note', 'event_date'],
    evs, (r, i) => `ce:${r['contract_id']}:${r['to_status']}:${i}`);
}
