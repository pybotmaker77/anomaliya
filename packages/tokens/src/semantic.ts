/** Семантические цвета и карта статусов займа (ФТ-46) — документ 03 §1.1. */
import { gold, text } from './colors';

export type SemanticKey = 'success' | 'warning' | 'error' | 'info';

export interface SemanticToken {
  color: string;
  /** Фон чипа/плашки. */
  surface: string;
}

export const semantic: Record<SemanticKey, SemanticToken> = {
  success: { color: '#35C98A', surface: 'rgba(53,201,138,0.14)' },
  warning: { color: '#FF9F45', surface: 'rgba(255,159,69,0.14)' },
  error: { color: '#FF5D6C', surface: 'rgba(255,93,108,0.14)' },
  info: { color: '#5FA8FF', surface: 'rgba(95,168,255,0.14)' },
} as const;

/** Статусы короткого контракта — единая карта по всему продукту (ФТ-46). */
export type LoanStatus =
  | 'draft'
  | 'proposed'
  | 'signed'
  | 'active'
  | 'completed'
  | 'overdue';

export interface StatusChipToken {
  color: string;
  surface: string;
  /** Золотая рамка «подписан» (золотая середина жизненного цикла). */
  goldBorder?: boolean;
  icon?: boolean;
}

export const loanStatus: Record<LoanStatus, StatusChipToken> = {
  draft: { color: text.muted, surface: 'transparent' },
  proposed: { color: semantic.info.color, surface: semantic.info.surface },
  signed: { color: gold.base, surface: gold.fill12, goldBorder: true },
  active: { color: semantic.success.color, surface: semantic.success.surface },
  completed: { color: semantic.success.color, surface: semantic.success.surface },
  overdue: { color: semantic.error.color, surface: semantic.error.surface, icon: true },
} as const;

/** Рейтинги и челленджи. */
export const rank = {
  one: gold.base,
  two: '#C8CEDA',
  three: '#CD8B5E',
  n: text.secondary,
  /** Фоны капсул мест — цвет места с прозрачностью 14% (03 §1.4.7). */
  oneSurface: 'rgba(230,190,90,0.14)',
  twoSurface: 'rgba(200,206,218,0.14)',
  threeSurface: 'rgba(205,139,94,0.14)',
} as const;

export const challenge = {
  track: 'rgba(255,255,255,0.08)',
  fillFrom: gold.deep,
  fillTo: gold.bright,
} as const;
