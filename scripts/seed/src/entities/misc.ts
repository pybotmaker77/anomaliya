// Чаты/сообщения (≤6ч активности — A07-L05), календарь, уведомления, view_events, payments, модерация.
import { Ctx, uid, isoT } from './ctx.js';
import { MESSAGE_POOL, BOT_REPLIES_TEXT } from '../names.js';
import { FEATURES, D, H } from '../core.js';

export function genChats(c: Ctx): void {
  const { sql, rng, asOf } = c;
  const specs: Array<[string, number]> = [['direct', 15], ['group', 5], ['project', 5], ['contract', 5], ['support', 1]];
  const chats: any[] = []; const msgs: any[] = []; const mem: any[] = []; let mi = 0;
  for (const [typ, cnt] of specs) for (let ci = 0; ci < cnt; ci++) {
    let members: any[]; let title: string | null; let lp: string | null = null; let lc: string | null = null;
    if (typ === 'direct') { members = rng.sample(c.users, 2); title = null; }
    else if (typ === 'support') { members = [c.demo['demo_blogger'] ?? c.users[2], ...rng.sample(c.users, 2)]; title = 'Поддержка АномалиЯ'; }
    else {
      const base = typ === 'project' ? (c as any).projects?.[ci % Math.max(1, (c as any).projects.length)] : null;
      members = [...(base ? [base.author] : []), ...rng.sample(c.users, rng.i(3, 6))];
      const seen = new Set<string>(); members = members.filter((m) => !seen.has(m.id) && !!seen.add(m.id));
      title = base ? `Проект: ${String(base.title).slice(0, 40)}` : `Группа ${ci + 1}`;
      if (base) lp = uid(`project:${base.idx}`);
      if (typ === 'contract' && ci < 12 && c.contractIds[ci]) lc = c.contractIds[ci];
    }
    const cid = uid(`chat:${typ}:${ci}`);
    const nMsg = rng.i(6, 22);
    const lastTs = asOf - rng.i(20, 6 * 60 - 20) * 60_000;   // последний диалог ≤6 ч назад
    const step = Math.max(60_000, Math.floor((lastTs - (asOf - 9 * D)) / Math.max(nMsg, 1)));
    chats.push({ type: typ, title, avatar_url: null, linked_project_id: lp, linked_contract_id: lc,
      visibility: ['project', 'contract'].includes(typ) ? 'closed' : 'open',
      pinned_context: sql.j(lp ? { kind: 'project', title: title ?? '', amount: 0, status: 'collecting' } : {}),
      created_by: members[0].id, last_message_at: isoT(lastTs), _c: asOf - 20 * D });
    members.forEach((m, j) => mem.push({ chat_id: cid, user_id: m.id, role: j === 0 ? 'admin' : 'member', joined_at: isoT(asOf - 20 * D), muted_until: null, _c: asOf - 20 * D }));
    for (let k = 0; k < nMsg; k++) {
      const t = Math.min(lastTs - (nMsg - k) * step + rng.i(0, 40) * 60_000, lastTs);
      const sender = rng.pick(members);
      msgs.push({ chat_id: cid, sender_id: k === 0 ? null : sender.id, kind: k === 0 ? 'system' : 'text',
        body: k === 0 ? 'Группа создана' : rng.pick(MESSAGE_POOL), media_url: null,
        system_payload: sql.j(k === 0 ? { text: 'Группа создана' } : {}), read_by: members.filter(() => rng.chance(0.6)).map((m) => m.id),
        delivered_at: isoT(t + 2000), client_ref: `seed-m${mi++}`, _c: t });
    }
  }
  sql.insert('chats', ['type', 'title', 'avatar_url', 'linked_project_id', 'linked_contract_id', 'visibility', 'pinned_context', 'created_by', 'last_message_at'],
    chats, (_r, i) => `chat:${(_r['type'] as string)}:${i}`);
  sql.insert('chat_members', ['chat_id', 'user_id', 'role', 'joined_at', 'muted_until'], mem, (r) => `cm:${r['chat_id']}:${r['user_id']}`);
  sql.insert('messages', ['chat_id', 'sender_id', 'kind', 'body', 'media_url', 'system_payload', 'read_by', 'delivered_at', 'client_ref'],
    msgs, (_r, i) => `msg:${i}`);
}

export function genRest(c: Ctx): void {
  const { sql, rng, cfg, asOf } = c;
  const priceOf: Record<string, number> = { start: 3900, growth: 7900, syndicate: 14900 };
  const keysOf: Record<string, string[]> = {
    start: FEATURES.slice(0, 3).map((f) => f.key), growth: FEATURES.slice(0, 6).map((f) => f.key), syndicate: FEATURES.map((f) => f.key) };
  const er: any[] = []; const pay: any[] = [];
  for (const u of rng.sample(c.users, Math.max(10, Math.round(c.users.length / 3)))) {
    const plan = rng.pick(['start', 'growth', 'syndicate']); const st = asOf - rng.i(5, 28) * D;
    er.push({ user_id: u.id, kind: 'subscription_plan', ref_id: uid('plan:' + plan), feature_keys: keysOf[plan], status: 'active',
      starts_at: isoT(st), expires_at: isoT(st + 30 * D), granted_by: 'self_purchase', amount_snapshot: priceOf[plan], revoked_at: null, _c: st });
    pay.push({ user_id: u.id, plan_code: null, option_code: null, period: 'month', amount: priceOf[plan], status: 'simulated', simulated_at: isoT(st), _c: st });
  }
  sql.insert('entitlements', ['user_id', 'kind', 'ref_id', 'feature_keys', 'status', 'starts_at', 'expires_at', 'granted_by', 'amount_snapshot', 'revoked_at'],
    er, (_r, i) => `ent:${i}`);
  sql.insert('payments_demo', ['user_id', 'plan_code', 'option_code', 'period', 'amount', 'status', 'simulated_at'], pay, (_r, i) => `pay:${i}`);
  const screens = ['E71', 'E71', 'E71', 'E72', 'E72', 'E49', 'E43', 'E42'];   // воронка с хвостом конверсии (D3-N05)
  sql.insert('view_events', ['user_id', 'screen', 'at'],
    Array.from({ length: Math.max(300, c.users.length * 6) }, (_, i) => {
      const ts = asOf - rng.i(1, 90) * D; return { user_id: rng.pick(c.users).id, screen: rng.pick(screens), at: isoT(ts), _c: ts };
    }), (_r, i) => `ve:${i}`);
  const evr: any[] = []; const epr: any[] = [];
  for (let i = 0; i < Math.max(32, Math.round(cfg.rows * 0.6)); i++) {
    const future = i < 7;
    const ts = future ? asOf + rng.i(2, 14 * 24) * H : asOf - rng.i(1, 60) * D;
    evr.push({ owner_id: rng.pick(c.users).id, title: rng.pick(['Разбор финмодели', 'Завтрак десятка', 'Питч-вечер', 'Созвон по сделке', 'Дедлайн сбора']),
      type: rng.pick(['meeting', 'call', 'dinner', 'event', 'deadline']), starts_at: isoT(ts), ends_at: isoT(ts + rng.i(1, 3) * H), all_day: false,
      location: rng.pick(['Москва, Пресня 12', 'Онлайн', 'Казань, Кремлёвская 1']), is_online: rng.chance(0.4), description: null,
      project_id: null, business_id: null, visibility: 'public', cancelled_at: null, _c: ts });
    for (const u of rng.sample(c.users, rng.i(2, 6))) {
      const resp = rng.pick(['going', 'going', 'invited', 'not_going']);
      epr.push({ event_id: uid(`cal:${i}`), user_id: u.id, response: resp, responded_at: resp !== 'invited' ? isoT(ts - rng.i(1, 72) * H) : null, _c: ts - D });
    }
  }
  sql.insert('events_calendar', ['owner_id', 'title', 'type', 'starts_at', 'ends_at', 'all_day', 'location', 'is_online', 'description', 'project_id', 'business_id', 'visibility', 'cancelled_at'],
    evr, (_r, i) => `cal:${i}`);
  sql.insert('event_participants', ['event_id', 'user_id', 'response', 'responded_at'], epr, (r) => `ep:${r['event_id']}:${r['user_id']}`);
  const nr: any[] = [];
  for (const u of Object.values(c.demo)) for (const [tp, link] of [['like', 'E13?post='], ['comment', 'E13?post='], ['challenge', 'E51'], ['application', 'E44'], ['broadcast', 'E10']] as const) {
    nr.push({ user_id: u.id, type: tp, payload: sql.j({ deep_link: link, title: 'Событие', body: 'Откройте детали в приложении' }),
      read_at: null, actor_id: rng.pick(c.users).id, _c: asOf - rng.i(1, 72) * H });
  }
  sql.insert('notifications', ['user_id', 'type', 'payload', 'read_at', 'actor_id'], nr, (_r, i) => `notif:${i}`);
  const mq: any[] = [];
  for (let i = 0; i < 6; i++) mq.push({ item_type: 'post', item_id: uid(`post:${i}`), source: 'manual', status: 'pending', ai_verdict: null, reviewer_id: null, decision_note: null, decided_at: null, _c: asOf - rng.i(1, 5) * D });
  for (let i = 0; i < 2; i++) mq.push({ item_type: 'listing_project', item_id: uid(`project:${i}`), source: 'manual', status: 'pending', ai_verdict: null, reviewer_id: null, decision_note: null, decided_at: null, _c: asOf - rng.i(1, 5) * D });
  sql.insert('moderation_queue', ['item_type', 'item_id', 'source', 'status', 'ai_verdict', 'reviewer_id', 'decision_note', 'decided_at'], mq, (r) => `mq:${r['item_type']}:${r['item_id']}`);
  sql.insert('reports', ['reporter_id', 'target_type', 'target_id', 'reason_code', 'comment', 'status', 'resolved_by', 'resolved_at'],
    [0, 1, 2].map((i) => ({ reporter_id: rng.pick(c.users).id, target_type: 'post', target_id: uid(`post:${i}`), reason_code: rng.pick(['spam', 'misleading', 'rules_violation']), comment: null, status: 'open', resolved_by: null, resolved_at: null, _c: asOf - rng.i(1, 4) * D })),
    (_r, i) => `rep:${i}`);
  sql.insert('bot_replies', ['pattern_hint', 'reply_text', 'delay_ms', 'scope', 'active'],
    BOT_REPLIES_TEXT.map((t, i) => ({ pattern_hint: null, reply_text: t, delay_ms: rng.i(2000, 5000), scope: 'support', active: true, _c: asOf - 90 * D })),
    (_r, i) => `bot:${i}`);
}
