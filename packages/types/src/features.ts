/**
 * G12: рантайм-носитель словаря гейтинга — ровно 14 ключей app_features.key
 * (эталон: supabase/migrations/0011_up_v_user_access_and_features_dict.sql,
 * INSERT в app_features; канон ТЗ: 02a §0 G12 / словарь C 3.2.C0.2, вердикт Б-8).
 *
 * Единственный носитель литералов списка (04 §3.1 / ESLint-правило G12):
 * потребители (packages/data-access и др.) обязаны реэкспортировать FEATURE_KEYS
 * отсюда, а не объявлять свои литералы (REZ-02 / REZ-10).
 */
import type { FeatureKey } from './schema.types';

export const FEATURE_KEYS = [
  'premium_content',
  'project_financials',
  'project_private_chat',
  'project_documents_premium',
  'contract_full_terms',
  'project_participate',
  'contract_create',
  'ten_private_stats',
  'rating_analytics',
  'certificate_paid_download',
  'business_finance',
  'profile_finance_blocks',
  'search_advanced_filters',
  'knowledge_premium_article',
] as const satisfies readonly FeatureKey[];

// Compile-time проверка полноты: если union FeatureKey шире массива — тип станет
// `never` и присваивание ниже упадёт на tsc (массив ⊆ union гарантирован satisfies).
type _AllKeysListed = FeatureKey extends (typeof FEATURE_KEYS)[number] ? true : never;
export const _featureKeysCoverUnion: _AllKeysListed = true;
