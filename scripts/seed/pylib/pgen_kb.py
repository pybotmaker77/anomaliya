# -*- coding: utf-8 -*-
"""База знаний, тесты, квалификации, сертификаты, прогресс статей."""
from pdata import POOL
from pcore import uid, D, H


def gen_knowledge(ctx):
    sql, rng, af = ctx['sql'], ctx['rng'], ctx['as_of']
    users = ctx['users']
    secs = POOL['article_sections'][:6]
    sec_ids = []
    rows = [{'title': s, 'cover_url': f"{POOL['storage_base']}/kb/sec{i}.jpg", 'description': f'Подборка материалов: {s.lower()}',
             'sort_order': (i + 1) * 10, '_c': af - 90 * D} for i, s in enumerate(secs)]
    sql.insert('knowledge_sections', ['title', 'cover_url', 'description', 'sort_order'], rows, lambda r, i: f'kbsec:{i}')
    sec_ids = [uid(f'kbsec:{i}') for i in range(len(secs))]
    titles = list(POOL['article_titles'])
    articles = []
    for i in range(14):
        kind = 'test' if i in (5, 11) else ('course' if i in (2, 7) else 'article')
        articles.append({'idx': i, 'kind': kind, 'sec': i % len(secs),
                         'title': titles[i % len(titles)] + (f' — модуль {i // len(titles) + 1}' if i >= len(titles) else ''),
                         'premium': rng.chance(0.3)})
    arows = [{'section_id': sec_ids[a['sec']], 'kind': a['kind'], 'title': a['title'],
              'cover_url': f"{POOL['storage_base']}/kb/a{a['idx']:02d}.jpg",
              'body': sql.j([{'type': 'h2', 'text': 'Суть'}, {'type': 'p', 'text': f'Материал «{a["title"]}»: практика комьюнити предпринимателей, чек-листы и шаблоны. Без обещаний доходности.'}, {'type': 'list', 'items': ['шаг 1', 'шаг 2', 'шаг 3']}]),
              'read_minutes': rng.i(4, 25), 'is_premium': a['premium'], 'qualification_requirement_id': None,
              'pass_threshold_pct': 70, 'sort_order': (i + 1) * 10, '_c': af - rng.i(20, 90) * D} for a in articles]
    sql.insert('knowledge_articles', ['section_id', 'kind', 'title', 'cover_url', 'body', 'read_minutes',
                                      'is_premium', 'qualification_requirement_id', 'pass_threshold_pct', 'sort_order'],
               arows, lambda r, i: f'kbart:{i}')
    ctx['articleIds'] = [uid(f'kbart:{i}') for i in range(len(articles))]
    ctx['testArticleIds'] = [uid(f"kbart:{a['idx']}") for a in articles if a['kind'] == 'test']
    # вопросы тестов (2 варианта минимум, CHECK 2..6)
    qrows = []
    for a in articles:
        if a['kind'] != 'test':
            continue
        for q in range(5):
            qrows.append({'article_id': uid(f"kbart:{a['idx']}"), 'question': f'{a["title"]}: вопрос {q+1} о практике применения',
                          'options': sql.j(['Верный ответ', 'Неверный вариант', 'Тоже неверный']),
                          'correct_index': q % 3, 'sort_order': q, '_c': af - 80 * D})
    sql.insert('test_questions', ['article_id', 'question', 'options', 'correct_index', 'sort_order'], qrows,
               lambda r, i: f'tq:{i}')
    # квалификации: канон 4 кодов; alt_paid_plan по УТЧ-05 (квалификация как альтернатива оплате)
    quals = [('investor_basic', 'Базовый инвестор', ['project_participate'], None, 'growth'),
             ('investor_loans', 'Инвестор займов', ['contract_create'], 'investor_basic', 'syndicate'),
             ('project_author', 'Автор проектов', ['project_financials'], None, 'growth'),
             ('community_moderator', 'Модератор сообщества', ['rating_analytics'], None, None)]
    req_map, qrows_all = {}, []
    for qi, (code, name, feats, prereq, alt) in enumerate(quals):
        sql.insert('qualifications', ['code', 'name', 'description', 'requires_qualification_id', 'alt_paid_plan', 'feature_keys', 'sort_order'],
                   [{'code': code, 'name': name, 'description': f'Трек «{name}»: материалы базы знаний и тест для открытия функций без оплаты.',
                     'requires_qualification_id': uid(f'qual:{prereq}') if prereq else None, 'alt_paid_plan': alt,
                     'feature_keys': feats, 'sort_order': (qi + 1) * 10, '_c': af - 90 * D}],
                   lambda r, _c=code: f'qual:{_c}')
        rq = []
        arts = ctx['articleIds'][:4]
        for j, (typ, label) in enumerate([('course', 'Пройти материал «Платёжный календарь»'), ('test', 'Сдать тест с порога 70%'), ('document', 'Загрузить анкету инвестора')]):
            rid = uid(f'qreq:{code}:{j}')
            rq.append({'qualification_id': uid(f'qual:{code}'), 'type': typ,
                       'ref_id': (arts[j % len(arts)] if typ in ('course', 'test') else None),
                       'label': label, 'sort_order': (j + 1) * 10, '_c': af - 90 * D})
        req_map[code] = rq
        qrows_all.extend(rq)
    def _qrkey(r, i):
        from pcore import uid as U
        # ключ детерминирован по content: qualification_id+type+label
        for code in ('investor_basic','investor_loans','project_author','community_moderator'):
            if r['qualification_id'] == U(f'qual:{code}'):
                return f"qreq:{code}:{r['label']}"
        return f'qreq:x:{i}'
    sql.insert('qualification_requirements', ['qualification_id', 'type', 'ref_id', 'label', 'sort_order'], qrows_all, _qrkey)
    ctx['req_map'] = req_map
    # прогресс статей и попытки тестов у части пользователей
    pr, at = [], []
    for u in rng.sample(users, max(12, len(users) // 4)):
        for aid in rng.sample(ctx['articleIds'], rng.i(2, 5)):
            pct = rng.pick([30, 60, 100, 100])
            pr.append({'article_id': aid, 'user_id': u['id'], 'progress_pct': pct,
                       'completed_at': ctx['iso'](af - rng.i(1, 40) * D) if pct == 100 else None, '_c': af - rng.i(5, 60) * D})
    for tid in ctx['testArticleIds']:
        for u in rng.sample(users, 8):
            sp = rng.i(55, 100)
            at.append({'test_id': tid, 'user_id': u['id'], 'score_pct': sp, 'passed': sp >= 70,
                       'answers': sql.j({}), 'attempted_at': ctx['iso'](af - rng.i(1, 45) * D), '_c': af - rng.i(1, 45) * D})
    sql.insert('article_progress', ['article_id', 'user_id', 'progress_pct', 'completed_at'], pr,
               lambda r, i: f"ap:{r['article_id']}:{r['user_id']}")
    sql.insert('test_attempts', ['test_id', 'user_id', 'score_pct', 'passed', 'answers', 'attempted_at'], at,
               lambda r, i: f"ta:{r['test_id']}:{r['user_id']}:{i}")
    # сертификаты: 15–25 шт.; 2 у демо-пользователя (КП-04); платные 2000–6000 ₽
    certs, n_cert = [], max(16, int(len(users) * 0.22))
    demo_users = list(ctx['demo'].values())
    pick_pool = demo_users[:2] + rng.sample([u for u in users if u not in demo_users], n_cert - 2)
    for i, u in enumerate(pick_pool):
        paid = rng.chance(0.35)
        certs.append({'user_id': u['id'], 'article_id': rng.choice(ctx['articleIds']), 'number': f'AN-CERT-{i+1:06d}',
                      'title': rng.choice(POOL['cert_titles']), 'issued_at': ctx['iso'](af - rng.i(2, 80) * D),
                      'is_paid': paid, 'price': rng.i(2000, 6000) if paid else None,
                      'pdf_url': f"{POOL['storage_base']}/certs/{i+1}.pdf", 'status': 'issued', '_c': af - rng.i(2, 80) * D})
    sql.insert('certificates', ['user_id', 'article_id', 'number', 'title', 'issued_at', 'is_paid', 'price', 'pdf_url', 'status'],
               certs, lambda r, i: f'cert:{i}')
    ctx['cert_total'] = len(certs)
