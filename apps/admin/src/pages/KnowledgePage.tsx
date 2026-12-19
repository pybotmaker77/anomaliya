import { useCallback, useEffect, useState } from 'react';
import type { Row } from '../lib/supabase';
import { errText, from, insertRow, updateById } from '../lib/supabase';
import { theme, ui } from '../lib/theme';
import type { JsonValue } from '@anomaliya/types';

/**
 * Знания: knowledge_sections / knowledge_articles (НЕ kb_articles — такой таблицы в схеме нет,
 * канон типов: packages/types/src/schema.types.ts).
 * Слева секции, справа статьи выбранной секции; клик по статье → drawer-редактор
 * (title / body textarea / is_premium) → update существующей или insert новой.
 */

/**
 * knowledge_articles.body имеет тип Array<Record<string, JsonValue>> (jsonb-блоки),
 * а редактор — плоский textarea. Локальный интерфейс черновика: строковое представление
 * тела для формы; сериализация/парсинг — defensive ниже (serializeBody/parseBody).
 */
interface ArticleDraft {
  id: string | null; // null = новый документ (insert)
  title: string;
  /** Плоский текст: блоки {type:'text', text} склеиваются, остальное — JSON-дампы. */
  body: string;
  is_premium: boolean;
}

/** Текст статьи → jsonb-блоки схемы: один текстовый блок либо JSON-обёртка при мусоре. */
function serializeBody(text: string): Array<Record<string, JsonValue>> {
  return [{ type: 'text', text }];
}

/** Defensive-чтение body: склейка текстовых блоков, незнакомые блоки — их JSON. */
function parseBody(body: unknown): string {
  if (!Array.isArray(body)) return '';
  const parts: string[] = [];
  for (const block of body) {
    if (block && typeof block === 'object' && !Array.isArray(block)) {
      const rec = block as Record<string, JsonValue>;
      if (typeof rec['text'] === 'string') {
        parts.push(rec['text']);
      } else {
        try {
          parts.push(JSON.stringify(rec));
        } catch {
          /* не сериализуется — пропускаем блок */
        }
      }
    }
  }
  return parts.join('\n\n');
}

export function KnowledgePage() {
  const [sections, setSections] = useState<Array<Row<'knowledge_sections'>>>([]);
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);
  const [articles, setArticles] = useState<Array<Row<'knowledge_articles'>>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [draft, setDraft] = useState<ArticleDraft | null>(null);
  const [saving, setSaving] = useState(false);

  const loadSections = useCallback(async () => {
    setError(null);
    try {
      const { data, error: qErr } = await from('knowledge_sections').order('sort_order');
      if (qErr) throw new Error(qErr.message);
      const list = data ?? [];
      setSections(list);
      setSelectedSectionId((prev) => prev ?? list[0]?.id ?? null);
    } catch (e) {
      setError(errText(e));
    }
  }, []);

  const loadArticles = useCallback(async (sectionId: string) => {
    setLoading(true);
    setError(null);
    try {
      const { data, error: qErr } = await from('knowledge_articles')
        .eq('section_id', sectionId)
        .order('sort_order');
      if (qErr) throw new Error(qErr.message);
      setArticles(data ?? []);
    } catch (e) {
      setError(errText(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSections();
  }, [loadSections]);

  useEffect(() => {
    if (selectedSectionId) void loadArticles(selectedSectionId);
    else setArticles([]);
  }, [selectedSectionId, loadArticles]);

  function openEditor(article: Row<'knowledge_articles'> | null) {
    setDraft(
      article
        ? { id: article.id, title: article.title, body: parseBody(article.body), is_premium: article.is_premium }
        : { id: null, title: '', body: '', is_premium: false },
    );
  }

  async function saveDraft() {
    if (!draft || !selectedSectionId) return;
    setError(null);
    setSaving(true);
    try {
      if (draft.id) {
        await updateById('knowledge_articles', draft.id, {
          title: draft.title,
          body: serializeBody(draft.body),
          is_premium: draft.is_premium,
        });
      } else {
        // kind/pass_threshold_pct NOT NULL без DB-default в типе строки — дефолты задаём здесь.
        await insertRow('knowledge_articles', {
          section_id: selectedSectionId,
          kind: 'article',
          title: draft.title,
          body: serializeBody(draft.body),
          is_premium: draft.is_premium,
          pass_threshold_pct: 0,
          sort_order: articles.length,
        });
      }
      setDraft(null);
      await loadArticles(selectedSectionId);
    } catch (e) {
      setError(errText(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div style={ui.page}>
      <h1 style={ui.h1}>База знаний</h1>
      <p style={ui.subtitle}>
        knowledge_sections · knowledge_articles · редактирование в боковой панели
      </p>
      {error && <div style={ui.error}>{error}</div>}

      <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
        {/* Панель секций */}
        <div style={{ ...ui.card, width: 280, flexShrink: 0, padding: 8 }}>
          <div style={{ ...ui.muted, padding: '4px 8px 8px' }}>Секции</div>
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setSelectedSectionId(s.id)}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '10px 12px',
                marginBottom: 4,
                borderRadius: 8,
                border: 'none',
                cursor: 'pointer',
                fontFamily: theme.font,
                fontSize: 14,
                background: s.id === selectedSectionId ? theme.accent : 'transparent',
                color: s.id === selectedSectionId ? theme.accentText : theme.text,
              }}
            >
              {s.title}
              <span style={{ display: 'block', fontSize: 11, opacity: 0.7 }}>порядок {s.sort_order}</span>
            </button>
          ))}
          {sections.length === 0 && <div style={{ ...ui.muted, padding: 8 }}>Секций нет</div>}
        </div>

        {/* Панель статей */}
        <div style={{ ...ui.card, flex: 1, minWidth: 0, padding: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', padding: '12px 16px', borderBottom: `1px solid ${theme.border}` }}>
            <span style={ui.muted}>
              Статьи {selectedSectionId ? `(${articles.length})` : '— выберите секцию'}
            </span>
            {selectedSectionId && (
              <button type="button" style={{ ...ui.btn, marginLeft: 'auto' }} onClick={() => openEditor(null)}>
                + Новая статья
              </button>
            )}
          </div>
          <table style={ui.table}>
            <thead>
              <tr>
                <th style={ui.th}>Заголовок</th>
                <th style={ui.th}>Тип</th>
                <th style={ui.th}>Premium</th>
                <th style={ui.th}></th>
              </tr>
            </thead>
            <tbody>
              {articles.map((a) => (
                <tr key={a.id}>
                  <td style={ui.td}>{a.title}</td>
                  <td style={ui.td}>
                    <span style={ui.badge}>{a.kind}</span>
                  </td>
                  <td style={ui.td}>{a.is_premium ? 'да' : 'нет'}</td>
                  <td style={{ ...ui.td, textAlign: 'right' }}>
                    <button type="button" style={ui.btnGhost} onClick={() => openEditor(a)}>
                      Редактировать
                    </button>
                  </td>
                </tr>
              ))}
              {!loading && selectedSectionId && articles.length === 0 && (
                <tr>
                  <td style={{ ...ui.td, color: theme.textMuted }} colSpan={4}>
                    В секции пока нет статей
                  </td>
                </tr>
              )}
            </tbody>
          </table>
          {loading && <div style={{ ...ui.muted, padding: 12 }}>Загрузка…</div>}
        </div>
      </div>

      {/* Drawer-редактор статьи */}
      {draft && (
        <>
          <div
            onClick={() => setDraft(null)}
            style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.5)', zIndex: 40 }}
          />
          <aside
            style={{
              position: 'fixed',
              top: 0,
              right: 0,
              bottom: 0,
              width: 'min(480px, 92vw)',
              background: theme.panel,
              borderLeft: `1px solid ${theme.border}`,
              zIndex: 41,
              padding: 20,
              overflowY: 'auto',
              fontFamily: theme.font,
              display: 'flex',
              flexDirection: 'column',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <h2 style={{ margin: 0, fontSize: 17, color: theme.text }}>
                {draft.id ? 'Статья' : 'Новая статья'}
              </h2>
              <button
                type="button"
                style={{ ...ui.btnGhost, marginLeft: 'auto', padding: '4px 10px' }}
                onClick={() => setDraft(null)}
              >
                ✕
              </button>
            </div>

            <label style={{ ...ui.muted, display: 'flex', flexDirection: 'column', gap: 6 }}>
              title
              <input
                style={ui.input}
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              />
            </label>

            <label style={{ ...ui.muted, display: 'flex', flexDirection: 'column', gap: 6 }}>
              body (текст; хранится как jsonb-блоки)
              <textarea
                style={{ ...ui.input, minHeight: 320, resize: 'vertical', fontFamily: theme.font }}
                value={draft.body}
                onChange={(e) => setDraft({ ...draft, body: e.target.value })}
              />
            </label>

            <label style={{ ...ui.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
              <input
                type="checkbox"
                checked={draft.is_premium}
                onChange={(e) => setDraft({ ...draft, is_premium: e.target.checked })}
              />
              is_premium
            </label>

            <div style={{ display: 'flex', gap: 12, marginTop: 'auto' }}>
              <button
                type="button"
                style={ui.btn}
                disabled={saving || !draft.title.trim()}
                onClick={() => void saveDraft()}
              >
                {saving ? 'Сохранение…' : 'Сохранить'}
              </button>
              <button type="button" style={ui.btnGhost} onClick={() => setDraft(null)} disabled={saving}>
                Отмена
              </button>
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
