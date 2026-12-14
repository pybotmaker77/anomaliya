import React from 'react';
import { Image, View } from 'react-native';

import { bg, gold, radius as r, spacing, stroke } from '@anomaliya/tokens';
import { AnText } from '../primitives/AnText';

export type ChatDelivery = 'sending' | 'sent' | 'delivered' | 'read';

export interface AnChatBubbleProps {
  mine: boolean;
  text?: string;
  /** Время HH:MM в мета пузыря. */
  time: string;
  delivery?: ChatDelivery;
  photoUri?: string | null;
  authorName?: string;
}

/**
 * ChatBubble (03 §1.4.10): max-width 78%, padding 10/14, r.md, угол со стороны
 * отправителя r.xs. Входящий bg.raised+hairline; исходящий gold.fill12 + border
 * gold.line30. Мета: время + галочки (доставлено muted, прочитано золото).
 */
export function AnChatBubble(p: AnChatBubbleProps): React.JSX.Element {
  const wrapStyle = {
    maxWidth: '78%',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: r.md,
    borderTopRightRadius: p.mine ? r.xs : r.md,
    borderTopLeftRadius: p.mine ? r.md : r.xs,
    backgroundColor: p.mine ? gold.fill12 : bg.raised,
    borderWidth: 1,
    borderColor: p.mine ? gold.line30 : stroke.hairline,
    alignSelf: (p.mine ? 'flex-end' : 'flex-start') as const,
  };
  return (
    <View style={wrapStyle}>
      {!p.mine && p.authorName ? (
        <AnText variant="caption" color="secondary" style={{ marginBottom: 2 }}>
          {p.authorName}
        </AnText>
      ) : null}
      {p.photoUri ? (
        <Image
          source={{ uri: p.photoUri }}
          style={{ width: 240, height: 160, borderRadius: r.sm, marginBottom: spacing.sp2 }}
          resizeMode="cover"
        />
      ) : null}
      {p.text ? <AnText variant="bodySm">{p.text}</AnText> : null}
      <View style={{ flexDirection: 'row', gap: 4, justifyContent: 'flex-end', marginTop: 2 }}>
        <AnText variant="caption" color="muted">
          {p.time}
        </AnText>
        {p.mine ? <DeliveryTicks delivery={p.delivery ?? 'sent'} /> : null}
      </View>
    </View>
  );
}

function DeliveryTicks({ delivery }: { delivery: ChatDelivery }): React.JSX.Element | null {
  if (delivery === 'sending') return <AnText variant="caption" color="muted">🕓</AnText>;
  if (delivery === 'sent') return <AnText variant="caption" color="muted">✓</AnText>;
  if (delivery === 'delivered') return <AnText variant="caption" color="muted">✓✓</AnText>;
  return (
    <AnText variant="caption" style={{ color: gold.base }}>
      ✓✓
    </AnText>
  );
}
