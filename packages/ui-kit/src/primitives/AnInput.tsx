import React, { useState } from 'react';
import { TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';

import {
  bg,
  radius as r,
  spacing,
  stroke,
  text as t,
  gold,
  semantic,
} from '@anomaliya/tokens';
import { AnText } from './AnText';

export interface AnInputProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string | null;
  /** Суффикс единицы внутри поля справа: «₽», «%», мес. (числовые поля денег). */
  suffix?: string;
  disabled?: boolean;
}

/**
 * Input (03 §1.4.12): высота 52, bg.input («утоплено»), hairline-рамка, focus — золото
 * 1.5px, error — красная рамка + текст Caption снизу, disabled opacity 0.5.
 */
export function AnInput({
  label,
  error,
  suffix,
  disabled,
  keyboardType,
  value,
  ...rest
}: AnInputProps): React.JSX.Element {
  const [focused, setFocused] = useState(false);

  const field: ViewStyle = {
    minHeight: 52,
    backgroundColor: bg.input,
    borderRadius: r.sm,
    borderWidth: focused ? 1.5 : 1,
    borderColor: error ? semantic.error.color : focused ? gold.base : stroke.hairline,
    paddingHorizontal: spacing.sp4,
    flexDirection: 'row',
    alignItems: 'center',
    opacity: disabled ? 0.5 : 1,
  };

  const numeric = keyboardType === 'numeric' || keyboardType === 'decimal-pad';

  return (
    <View style={{ gap: spacing.sp1, opacity: disabled ? 0.5 : 1 }}>
      {label ? (
        <AnText variant="caption" color="secondary">
          {label}
        </AnText>
      ) : null}
      <View style={field}>
        <TextInput
          accessibilityLabel={label ?? rest.placeholder ?? 'поле ввода'}
          value={value}
          editable={!disabled}
          keyboardType={keyboardType}
          // tabular для сумм: RN принимает fontVariant у TextInput на iOS/Android 31+
          {...(numeric ? { style: { fontVariant: ['tabular-nums'] as never } } : null)}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          placeholderTextColor={t.muted}
          {...rest}
          style={{
            flex: 1,
            color: t.primary,
            fontSize: 16,
            lineHeight: 24,
            paddingVertical: 12,
            ...(numeric ? { fontVariant: ['tabular-nums'] as never } : null),
          }}
        />
        {suffix ? (
          <AnText variant="bodySm" color="muted" style={{ marginLeft: spacing.sp2 }}>
            {suffix}
          </AnText>
        ) : null}
      </View>
      {error ? (
        <AnText variant="caption" style={{ color: semantic.error.color }}>
          {error}
        </AnText>
      ) : null}
    </View>
  );
}
