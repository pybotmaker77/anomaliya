import type { CSSProperties } from 'react';

/**
 * Тёмная тема админки — все цвета только отсюда (инлайн-стили, без CSS-файлов).
 * Фон #0B0B10 допустим: это web-приложение вне RN-токенов (@anomaliya/tokens).
 */
export const theme = {
  bg: '#0B0B10',
  panel: '#14141C',
  panelAlt: '#1B1B26',
  border: '#2A2A38',
  text: '#E8E8F0',
  textMuted: '#9A9AAE',
  accent: '#7C5CFF',
  accentText: '#FFFFFF',
  success: '#2FBF71',
  danger: '#E5484D',
  warning: '#F5A524',
  radius: 10,
  font: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
} as const;

export const ui: Record<string, CSSProperties> = {
  page: { padding: '24px 28px', maxWidth: 1200 },
  h1: { margin: '0 0 4px', fontSize: 22, color: theme.text, fontFamily: theme.font },
  subtitle: { margin: '0 0 20px', fontSize: 13, color: theme.textMuted, fontFamily: theme.font },
  card: {
    background: theme.panel,
    border: `1px solid ${theme.border}`,
    borderRadius: theme.radius,
    padding: 16,
  },
  toolbar: { display: 'flex', gap: 12, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' },
  input: {
    background: theme.panelAlt,
    border: `1px solid ${theme.border}`,
    borderRadius: 8,
    color: theme.text,
    padding: '8px 12px',
    fontSize: 14,
    fontFamily: theme.font,
    outline: 'none',
    minWidth: 220,
  },
  select: {
    background: theme.panelAlt,
    border: `1px solid ${theme.border}`,
    borderRadius: 8,
    color: theme.text,
    padding: '8px 12px',
    fontSize: 14,
    fontFamily: theme.font,
  },
  btn: {
    background: theme.accent,
    color: theme.accentText,
    border: 'none',
    borderRadius: 8,
    padding: '8px 14px',
    fontSize: 14,
    cursor: 'pointer',
    fontFamily: theme.font,
  },
  btnGhost: {
    background: 'transparent',
    color: theme.text,
    border: `1px solid ${theme.border}`,
    borderRadius: 8,
    padding: '8px 14px',
    fontSize: 14,
    cursor: 'pointer',
    fontFamily: theme.font,
  },
  btnDanger: {
    background: theme.danger,
    color: theme.accentText,
    border: 'none',
    borderRadius: 8,
    padding: '8px 14px',
    fontSize: 14,
    cursor: 'pointer',
    fontFamily: theme.font,
  },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 14, fontFamily: theme.font },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    color: theme.textMuted,
    borderBottom: `1px solid ${theme.border}`,
    fontWeight: 600,
    whiteSpace: 'nowrap',
  },
  td: {
    padding: '10px 12px',
    color: theme.text,
    borderBottom: `1px solid ${theme.border}`,
    verticalAlign: 'top',
  },
  badge: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 999,
    fontSize: 12,
    border: `1px solid ${theme.border}`,
    background: theme.panelAlt,
    color: theme.text,
    fontFamily: theme.font,
  },
  pager: { display: 'flex', gap: 12, alignItems: 'center', marginTop: 16, fontFamily: theme.font },
  pagerInfo: { color: theme.textMuted, fontSize: 13 },
  error: {
    background: 'rgba(229,72,77,0.12)',
    border: `1px solid ${theme.danger}`,
    color: theme.text,
    borderRadius: theme.radius,
    padding: 12,
    fontSize: 14,
    marginBottom: 16,
    fontFamily: theme.font,
  },
  muted: { color: theme.textMuted, fontSize: 13, fontFamily: theme.font },
};

export function badgeColor(status: string): string {
  switch (status) {
    case 'active':
    case 'approved_human':
    case 'approved_auto':
    case 'completed':
    case 'signed':
      return theme.success;
    case 'blocked':
    case 'removed':
    case 'overdue':
    case 'revoked':
    case 'expired':
      return theme.danger;
    case 'pending':
    case 'pending_ai':
    case 'flagged_ai':
    case 'proposed':
    case 'draft':
      return theme.warning;
    default:
      return theme.textMuted;
  }
}
