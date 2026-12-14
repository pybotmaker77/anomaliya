import React from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { bg, radius as r, semantic, spacing, stroke } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';
import { AnButton } from '../primitives/AnButton';
import { AnInput } from '../primitives/AnInput';

export interface AnModalApplicationProps {
  visible: boolean;
  title: string;
  /** Сводка объекта: сумма/название (E44/E47). */
  summaryLines: string[];
  messagePlaceholder?: string;
  submitLabel?: string;
  submitting?: boolean;
  /** После отправки то же окно меняет контент на success-state (03 §1.4.13). */
  submitted?: boolean;
  onSubmit?: (message: string) => void;
  onCancel?: () => void;
}

/**
 * Modal.Application (03 §1.4.13): bottom-sheet (r.lg сверху, drag-indicator 32×4),
 * scrim+blur; H3 заголовок, сводка объекта, Input сообщения, CTA «Отправить заявку»,
 * вторичная «Отмена». Success-state: галочка 56 в success-подложке, H3 «Заявка отправлена».
 */
export function AnModalApplication(p: AnModalApplicationProps): React.JSX.Element {
  const [message, setMessage] = React.useState('');
  return (
    <Modal visible={p.visible} transparent animationType="slide" onRequestClose={p.onCancel}>
      <View style={{ flex: 1, backgroundColor: bg.scrim, justifyContent: 'flex-end' }}>
        <View
          style={{
            backgroundColor: bg.raised2,
            borderTopLeftRadius: r.lg,
            borderTopRightRadius: r.lg,
            padding: spacing.sp4,
            maxHeight: '85%',
            gap: spacing.sp4,
          }}
        >
          <View
            style={{
              alignSelf: 'center',
              width: 32,
              height: 4,
              borderRadius: r.full,
              backgroundColor: stroke.strong,
            }}
          />
          {p.submitted ? (
            <SuccessBody onCancel={p.onCancel} />
          ) : (
            <>
              <AnText variant="h3">{p.title}</AnText>
              <View style={{ gap: spacing.sp1 }}>
                {p.summaryLines.map((l) => (
                  <AnText key={l} variant="bodySm" color="secondary">
                    {l}
                  </AnText>
                ))}
              </View>
              <AnInput
                label="Сообщение автору"
                placeholder={p.messagePlaceholder ?? 'Пара слов о себе и своём вкладе'}
                value={message}
                onChangeText={setMessage}
                multiline
              />
              <AnButton
                label={p.submitLabel ?? 'Отправить заявку'}
                loading={p.submitting}
                onPress={() => p.onSubmit?.(message)}
              />
              <AnButton variant="secondary" label="Отмена" onPress={p.onCancel} />
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

function SuccessBody({ onCancel }: { onCancel?: () => void }): React.JSX.Element {
  return (
    <ScrollView contentContainerStyle={{ alignItems: 'center', gap: spacing.sp3, paddingVertical: spacing.sp4 }}>
      <View
        style={{
          width: 56,
          height: 56,
          borderRadius: r.full,
          backgroundColor: semantic.success.surface,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <AnText variant="h2" style={{ color: semantic.success.color }}>
          ✓
        </AnText>
      </View>
      <AnText variant="h3">Заявка отправлена</AnText>
      <AnText variant="bodySm" color="secondary">
        Автор подтвердит участие
      </AnText>
      <Pressable onPress={onCancel}>
        <AnText variant="bodySm" color="muted">
          Закрыть
        </AnText>
      </Pressable>
    </ScrollView>
  );
}
