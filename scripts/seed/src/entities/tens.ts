// Десятки → составы → ten_events → агрегаты → ratings. R-1: баллы ТОЛЬКО из ten_events (D3-N04).
// D3-N06: витринные десятки ≥8 результативных событий за 7 суток, ≥20 за 30.
// D3-N11: tie-break рейтинга total DESC → revenue DESC → subject_id (uuid стабилен).
import { Ctx, uid, isoT } from './ctx.js';
import { TEN_NAMES } from '../names.js';
import { D, H } from '../core.js';

const KIND_PTS: Record<string, number | null> = { deal: 80, learning: 40, challenge: 40, member_join: null };
const KIND_TITLE: Record<string, string> = { deal: 'Сделка закрыта участником', learning: 'Курс пройден до конца',
  challenge: 'Выполнение челленджа', member_join: 'Участник присоединился' };

export function genTens(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const nTen = Math.max(5, Math.min(7, Math.round(cfg.rows / 10) + 4));
  const colors = ['#C9A227', '#3E7BFA', '#2FBF71', '#B14BE0', '#E05B4B', '#2AA8C4', '#D97BC4'];
  const tens = TEN_NAMES.slice(0, nTen).map((name, i) => ({ idx: i, name, id: uid(`ten:${i}`), color: colors[i % colors.length] }));
  const pool = c.users.filter((u) => u.slug !== 'demo_admin');
  const cap = Math.max(4, pool.length);
  const quotas = [Math.min(10, cap), Math.min(7, Math.max(4, cap - 2)), ...Array.from({ length: Math.max(0, nTen - 2) }, () => rng.i(Math.min(4, cap), Math.min(9, cap)))];
  const demoSlots: Record<string, number> = { demo_investor: 0, demo_author: 1, demo_blogger: 2 }; // N14: инвестор и автор в разных десятках
  const members: Record<number, any[]> = {}; let cursor = 0;
  quotas.forEach((q, ti) => {
    const ms: any[] = [];
    for (const [slug, tix] of Object.entries(demoSlots)) if (tix === ti && c.demo[slug]) ms.push(c.demo[slug]);
    let guard = 0;
    while (ms.length < Math.min(q, pool.length) && guard++ < pool.length * 3) {
      const u = pool[cursor++ % pool.length];
      if (!ms.some((m) => m.id === u.id)) ms.push(u);
    }
    members[ti] = ms;
  });
  type Agg = { total: number; byKind: Record<string, number>; perUser: Record<string, number>; wpts: number; mpts: number;
               wbd: Record<string, number>; mbd: Record<string, number> };
  const agg: Agg[] = tens.map(() => ({ total: 0, byKind: {}, perUser: {}, wpts: 0, mpts: 0,
    wbd: { deals: 0, learning: 0, activity: 0, revenue: 0 }, mbd: { deals: 0, learning: 0, activity: 0, revenue: 0 } }));
  const evs: any[] = [];
  tens.forEach((t, ti) => {
    const showcase = ti < 2;
    const nEv = rng.i(showcase ? 34 : 12, showcase ? 44 : 26);
    const [fw, fm] = showcase ? [8, 22] : [2, 6];
    for (let e = 0; e < nEv; e++) {
      const kind = rng.pick(['deal', 'deal', 'learning', 'learning', 'challenge', 'member_join']);
      const pts = KIND_PTS[kind] ?? null;
      const ts = e < fw ? asOf - rng.i(1, 7 * 24 - 1) * H : e < fm ? asOf - rng.i(7 * 24 + 1, 30 * 24) * H : asOf - rng.i(31, 120) * D;
      const who = rng.pick(members[ti]);
      evs.push({ ten_id: t.id, kind, title: `${KIND_TITLE[kind]} — ${who.name}`, points_delta: pts, user_id: who.id, event_date: isoT(ts), _c: ts, _ts: ts, _k: kind, _p: pts, _ti: ti });
    }
  });
  const bucket = (k: string) => ({ deal: 'deals', learning: 'learning', challenge: 'activity' } as Record<string, string>)[k];
  for (const r of evs) {
    const a = agg[r._ti];
    if (r._p) { a.total += r._p; a.byKind[r._k] = (a.byKind[r._k] ?? 0) + r._p; a.perUser[r.user_id] = (a.perUser[r.user_id] ?? 0) + r._p; }
    if (r._ts > asOf - 7 * D) { if (r._p) { a.wpts += r._p; a.wbd[bucket(r._k)] += r._p; } }
    if (r._ts > asOf - 30 * D) { if (r._p) { a.mpts += r._p; a.mbd[bucket(r._k)] += r._p; } }
  }
  sql.insert('tens', ['name', 'emblem_url', 'color', 'clan_id', 'bio', 'season_points', 'metrics', 'is_private_stats', 'captain_user_id'],
    tens.map((t) => ({ name: t.name, emblem_url: `https://cdn.anomaliya.demo/emblems/t${t.idx}.png`, color: t.color, clan_id: null,
      bio: `Десяток «${t.name}»: вместе закрываем сделки и растим выручку.`, season_points: agg[t.idx].total,
      metrics: sql.j({ revenue: rng.i(4, 42) * 100_000, deals: rng.i(3, 18), learning: rng.i(4, 25), followers_growth: rng.i(2, 14) }),
      is_private_stats: true, captain_user_id: members[t.idx][0].id, _c: asOf - rng.i(60, 180) * D })), (_r, i) => `ten:${i}`);
  const mrows: any[] = [];
  tens.forEach((t, ti) => members[ti].forEach((u, k) => {
    const jt = asOf - rng.i(30, 150) * D;
    mrows.push({ ten_id: t.id, user_id: u.id, joined_at: isoT(jt), left_at: null, personal_points: agg[ti].perUser[u.id] ?? 0, role: k === 0 ? 'captain' : 'member', _c: jt });
  }));
  sql.insert('ten_members', ['ten_id', 'user_id', 'joined_at', 'left_at', 'personal_points', 'role'], mrows, (r) => `tm:${r['ten_id']}:${r['user_id']}`);
  sql.insert('ten_events', ['ten_id', 'kind', 'title', 'points_delta', 'user_id', 'event_date'],
    evs.map(({ _c, _ts, _k, _p, _ti, ...r }) => r), (_r, i) => `tev:${i}`);
  (c as any).agg = agg; (c as any).tens = tens; (c as any).members = members;
}
