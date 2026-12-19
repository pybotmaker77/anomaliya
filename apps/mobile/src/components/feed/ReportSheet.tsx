import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { bg, gold, radius as r, spacing, stroke } from '@anomaliya/tokens';
import { AnBox, AnButton, AnInput, AnText } from '@anomaliya/ui-kit';

/** Код причины жалобы (канон для бэкенда модерации). */
export type ReportReason = 'spam' | 'scam' | 'inappropriate' | 'other';

/** Словарь причин: ключ → подпись на русском. */
export const REPORT_REASONS: ReadonlyArray<{ key: ReportReason; label: string }> = [
  { key: 'spam', label: 'Спам' },
  { key: 'scam', label: 'Мошенничество' },
  { key: 'inappropriate', label: 'Неуместно' },
  { key: 'other', label: 'Другое' },
];

/** Максимум символов в комментарии к жалобе (клиентский кап). */
const NOTE_MAX = 500;

export interface ReportSheetProps {
  /** Открыта ли модалка (управляет родитель — экран ленты). */
  visible: boolean;
  /** Закрытие: тап по скриму, кнопка «Отмена» или аппаратный back (onRequestClose). */
  onClose: () => void;
  /**
   * Отправка жалобы. Вызывается только при выбранной причине (кнопка disabled иначе).
   * `note` — обрезанный до {@link NOTE_MAX} непустой комментарий ('' если не заполнен).
   */
  onSubmit: (reason: ReportReason, note: string) => void;
}

/**
 * ReportSheet — bottom-sheet модалка жалобы на пост.
 *
 * Паттерн — scrim + нижняя панель как в `AnModalApplication` (03 §1.4): прозрачный
 * `Modal` (animationType="slide", statusBarTranslucent), затемняющий scrim-слой на
 * весь экран (тап закрывает), панель прижата к низу, скругление сверху (r.md),
 * поверхность карточки (bg.raised2 + hairline) — тот же визуальный язык, что у
 * `AnPostCard`. Примечание: исходник AnModal.application в наборе файлов сессии
 * отсутствовал, паттерн воспроизведён по описанию (scrim+панель) без изменения
 * самого компонента.
 *
 * Состав: radio-список причин ({@link REPORT_REASONS}) + multiline-комментарий +
 * кнопка отправки. Отправка заблокирована (`disabled`), пока причина не выбрана.
 * RN-safe: никаких `alert`; ошибки показывает родитель (инлайн-текст здесь не нужен —
 * серверная валидация вне компонента). Компонент контролируется снаружи по `visible`,
 * внутреннее состояние сбрасывается при каждом открытии.
 */
export function ReportSheet({ visible, onClose, onSubmit }: ReportSheetProps): React.JSX.Element {
  const [reason, setReason] = React.useState<ReportReason | null>(null);
  const [note, setNote] = React.useState('');

  // Чистое состояние при каждом открытии (sheet не должен помнить прошлую черновик-заявку).
  React.useEffect(() => {
    if (visible) {
      setReason(null);
      setNote('');
    }
  }, [visible]);

  const canSubmit = reason !== null;

  const handleSubmit = (): void => {
    if (reason === null) {
      return;
    }
    onSubmit(reason, note.trim().slice(0, NOTE_MAX));
  };

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      animationType="slide"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Scrim: затемнение через opacity слоя (hex запрещён, токен-совместимо). */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрыть"
          onPress={onClose}
          style={styles.scrim}
        />

        <View style={styles.panel}>
          <AnBox level={0} padding={spacing.sp4}>
            <AnText variant="h4">Пожаловаться</AnText>
            <AnText variant="caption" color="muted" style={{ marginBottom: spacing.sp3 }}>
              Модератор рассмотрит обращение
            </AnText>

            {REPORT_REASONS.map((item) => {
              const selected = item.key === reason;
              return (
                <Pressable
                  key={item.key}
                  accessibilityRole="radio"
                  accessibilityState={{ selected }}
                  onPress={() => setReason(item.key)}
                  hitSlop={4}
                  style={styles.radioRow}
                >
                  <View style={[styles.radioOuter, selected ? styles.radioOuterOn : null]}>
                    {selected ? <View style={styles.radioDot} /> : null}
                  </View>
                  <AnText variant="body">{item.label}</AnText>
                </Pressable>
              );
            })}

            <AnInput
              value={note}
              onChangeText={(t) => setNote(t.slice(0, NOTE_MAX))}
              placeholder="Комментарий (необязательно)"
              multiline
              style={styles.note}
            />

            <View style={styles.actions}>
              <AnButton label="Отмена" variant="secondary" onPress={onClose} style={styles.grow} />
              <AnButton
                label="Отправить"
                variant="primary"
                disabled={!canSubmit}
                onPress={handleSubmit}
                style={styles.grow}
              />
            </View>
          </AnBox>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: bg.raised2, opacity: 0.72 },
  panel: {
    marginTop: 'auto',
    backgroundColor: bg.raised2,
    borderTopLeftRadius: r.md,
    borderTopRightRadius: r.md,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: stroke.hairline,
    overflow: 'hidden',
    maxHeight: '80%',
  },
  radioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sp3,
    minHeight: 44,
  },
  radioOuter: {
    width: 20,
    height: 20,
    borderRadius: r.full,
    borderWidth: 2,
    borderColor: stroke.strong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOuterOn: { borderColor: gold.base },
  radioDot: { width: 10, height: 10, borderRadius: r.full, backgroundColor: gold.base },
  note: { minHeight: 72, marginTop: spacing.sp3, marginBottom: spacing.sp3 },
  actions: { flexDirection: 'row', gap: spacing.sp3 },
  grow: { flex: 1 },
});
