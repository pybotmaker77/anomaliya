import { ui } from '../lib/theme';

interface PaginationProps {
  page: number; // 0-based
  pageSize: number;
  total: number | null;
  onPageChange: (page: number) => void;
}

/** Навигация по страницам поверх PostgREST `.range(from, to)` (см. хуки страниц). */
export function Pagination({ page, pageSize, total, onPageChange }: PaginationProps) {
  const knownTotal = total != null ? Math.max(1, Math.ceil(total / pageSize)) : null;
  const from = total == null ? 0 : page * pageSize + 1;
  const to = total == null ? 0 : Math.min(total, (page + 1) * pageSize);

  return (
    <div style={ui.pager}>
      <button type="button" style={ui.btnGhost} disabled={page === 0} onClick={() => onPageChange(page - 1)}>
        ← Назад
      </button>
      <span style={ui.pagerInfo}>
        {total == null
          ? `Страница ${page + 1}`
          : `Стр. ${page + 1}${knownTotal ? ` из ${knownTotal}` : ''} · записи ${from}–${to} из ${total}`}
      </span>
      <button
        type="button"
        style={ui.btnGhost}
        disabled={knownTotal != null && page + 1 >= knownTotal}
        onClick={() => onPageChange(page + 1)}
      >
        Вперёд →
      </button>
    </div>
  );
}
