// Ratings (3 периода × десятки), challenges, challenge_progress, awards, ten_invites.
import { Ctx, uid, isoT } from './ctx.js';
import { D } from '../core.js';

export function genRatings(c: Ctx): void {
  const { sql, asOf } = c;
  const tens = (c as any).tens as Array<{ idx: number; id: string }>;
  const agg = (c as any).agg as Array<any>;
  const rows: Array<[string, string, number, Record<string, number>]> = [];
  tens.forEach((t, ti) => {
    const a = agg[ti];
    const bd = { deals: a.byKind['deal'] ?? 0, learning: a.byKind['learning'] ?? 0, activity: a.byKind['challenge'] ?? 0, revenue: 0 };
    rows.push(['season', t.id, a.total, bd], ['month', t.id, a.mpts, { ...a.mbd }], ['week', t.id, a.wpts, { ...a.wbd }]);
  });
  const out: any[] = [];
  for (const period of ['week', 'month', 'season']) {
    const sub = rows.filter((r) => r[0] === period);
    // D3-N11 tie-break: total DESC → revenue DESC → subject_id ASC (uuid стабилен при переименовании)
    sub.sort((x, y) => y[2] - x[2] || y[3].revenue - x[3].revenue || (x[1] < y[1] ? -1 : 1));
    let dense = 1; let prevKey: string | null = null;
    sub.forEach((r, pos) => {
      const key = `${r[2]}|${r[3].revenue}`;
      if (prevKey !== null && key !== prevKey) dense = pos + 1;
      prevKey = key;
      out.push({ period, subject_type: 'ten', subject_id: r[1], total_points: Math.max(r[2], 0),
        breakdown: sql.j(Object.fromEntries(Object.entries(r[3]).map(([k, v]) => [k, Math.round(v as number)]))),
        position: dense, computed_at: isoT(asOf - 600_000), _c: asOf - 600_000 });
    });
  }
  sql.insert('ratings', ['period', 'subject_type', 'subject_id', 'total_points', 'breakdown', 'position', 'computed_at'],
    out, (r) => `rating:${r['period']}:${r['subject_id']}`);
}

export function genChallenges(c: Ctx): void {
  const { sql, rng, asOf } = c;
  const tens = (c as any).tens as Array<{ idx: number; id: string }>;
  const members = (c as any).members as Record<number, any[]>;
  const agg = (c as any).agg as Array<any>;
  const specs: Array<[string, string, number, number, number]> = [
    ['Спринт сделок: неделя на максимум', 'active', 7, -3, 600],
    ['Февральский марафон знаний', 'upcoming', 21, 4, 1200],
    ['Осенний кубок выручки', 'finished', 30, -60, 1000],
    ['Челлендж нетворкинга', 'finished', 14, -35, 400]];
  const chrows: any[] = []; const meta: Array<{ cid: string; st: string; target: number }> = [];
  specs.forEach(([title, st, dur, off, target], i) => {
    const starts = asOf + off * D; const ends = starts + dur * D; const cid = uid(`challenge:${i}`);
    meta.push({ cid, st, target });
    chrows.push({ title, description: `${title}. Побеждает десятка, набравшая первой цель по результативным событиям.`,
      rules: sql.j([{ target_points: target }]), starts_at: isoT(starts), ends_at: isoT(ends),
      scoring: sql.j({ deal: 80, course: 40, post: 5, meeting: 20 }),
      prize: `Призовой фонд витрины ${rng.i(10, 30) * 10} 000 ₽ (имитация, не выплата)`, status: st, scope: 'ten', _c: starts });
  });
  sql.insert('challenges', ['title', 'description', 'rules', 'starts_at', 'ends_at', 'scoring', 'prize', 'status', 'scope'],
    chrows, (_r, i) => `challenge:${i}`);
  const prow: any[] = [];
  meta.forEach(({ cid, st, target }) => tens.forEach((t, ti) => {
    prow.push({ challenge_id: cid, ten_id: t.id, user_id: null, points: st === 'active' ? (agg[ti].byKind['challenge'] ?? 0) : rng.i(Math.round(target * .3), target), _c: asOf - 5 * D });
  }));
  const inv = c.demo['demo_investor'];   // N14: личный прогресс инвестора ≈70% цели активного челленджа
  if (inv) prow.push({ challenge_id: meta[0].cid, ten_id: tens[0].id, user_id: inv.id, points: Math.round(meta[0].target * 0.7), _c: asOf - 2 * D });
  sql.insert('challenge_progress', ['challenge_id', 'ten_id', 'user_id', 'points'], prow,
    (r) => `cp:${r['challenge_id']}:${r['ten_id']}:${r['user_id'] ?? 'team'}`);
  const aw = [1, 2, 3].map((place) => {
    const lead = [...tens].sort((x, y) => agg[y.idx].total - agg[x.idx].total || (x.id < y.id ? -1 : 1))[place - 1];
    return { season: 'S01', place, subject_type: 'ten', subject_id: lead.id, prize_title: `Золото сезона S01 — место ${place}`, _c: asOf - 45 * D };
  });
  sql.insert('awards', ['season', 'place', 'subject_type', 'subject_id', 'prize_title'], aw, (r) => `award:${r['season']}:${r['place']}`);
  const blogger = c.demo['demo_blogger'];
  const iv: any[] = [];
  if (blogger) {
    tens.filter((t) => !members[t.idx].some((m) => m.id === blogger.id)).slice(0, 2).forEach((t) => {
      iv.push({ ten_id: t.id, from_user_id: members[t.idx][0].id, to_user_id: blogger.id, status: 'pending',
        expires_at: isoT(asOf + 5 * D), responded_at: null, _c: asOf - 2 * D });
    });
  }
  sql.insert('ten_invites', ['ten_id', 'from_user_id', 'to_user_id', 'status', 'expires_at', 'responded_at'], iv,
    (r, i) => `tinv:${r['ten_id']}:${r['to_user_id']}:${i}`);
}
