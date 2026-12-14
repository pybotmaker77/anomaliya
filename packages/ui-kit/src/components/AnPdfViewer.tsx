import React from 'react';
import { View } from 'react-native';

import { bg, layout, radius as r, spacing, text } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnSkeleton } from '../primitives/AnSkeleton';

export interface AnPdfViewerProps {
  /** Название документа в header (H4). */
  documentTitle: string;
  /** Signed URL конкретной версии договора (канон версий: contract_documents.version). */
  uri?: string | null;
  versionLabel?: string;
  loading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  onDownload?: () => void;
  onShare?: () => void;
}

/**
 * PdfViewer (03 §1.4.14) + интерфейс react-native-pdf (заглушка до D2-09a).
 * Единственная светлая поверхность приложения: «бумага» white на bg.base, текст
 * договора чёрным — подчёркивает юридическую значимость. Header 56 с кнопками
 * скачать/поделиться; пагинация Caption; loading — шейв листа; ошибка — пустое состояние.
 *
 * ЗАГЛУШКА: реальная привязка к `react-native-pdf` выполняется в задаче D2-09a
 * (владелец D2); здесь стабильный пропс-контракт, чтобы E45/E47/E55 писались против него.
 */
export function AnPdfViewer(p: AnPdfViewerProps): React.JSX.Element {
  return (
    <View style={{ flex: 1, backgroundColor: bg.base }}>
      <View
        style={{
          height: layout.headerHeight,
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: spacing.sp4,
          gap: spacing.sp3,
          borderBottomWidth: 1,
          borderBottomColor: bg.raised,
        }}
      >
        <AnText variant="h4" numberOfLines={1} style={{ flex: 1 }}>
          {p.documentTitle}
        </AnText>
        <AnText variant="caption" color="muted" onPress={p.onDownload}>
          ⬇
        </AnText>
        <AnText variant="caption" color="muted" onPress={p.onShare}>
          ⇪
        </AnText>
      </View>

      {p.loading ? (
        <View style={{ padding: spacing.sp4 }}>
          <AnSkeleton variant="line" />
          <AnSkeleton variant="line" />
          <AnSkeleton variant="line" />
        </View>
      ) : p.error ? (
        <View style={{ padding: spacing.sp5, alignItems: 'center' }}>
          <AnText variant="bodySm" color="secondary">
            Не удалось открыть документ
          </AnText>
          <AnText variant="caption" color="muted" onPress={p.onRetry}>
            Повторить
          </AnText>
        </View>
      ) : (
        <View style={{ flex: 1, padding: spacing.sp4 }}>
          {/* «Лист» бумаги — единственная светлая поверхность. */}
          <View
            style={{
              flex: 1,
              backgroundColor: bg.paper,
              borderRadius: r.sm,
              padding: spacing.sp5,
            }}
          >
            <AnText variant="bodySm" style={{ color: text.onPaper }}>
              Демонстрационный образец. Текст договора рендерится edge-функцией pdf-generate
              (шаблон loan.vN.json, сумма прописью, дисклеймер Юр-1).
            </AnText>
          </View>
          <AnText variant="caption" color="muted" style={{ textAlign: 'center', marginTop: spacing.sp2 }}>
            {p.versionLabel ?? '—'} · стр. 1 / 1
          </AnText>
        </View>
      )}
    </View>
  );
}
