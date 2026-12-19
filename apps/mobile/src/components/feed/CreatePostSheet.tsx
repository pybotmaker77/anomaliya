import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Switch,
  View,
} from 'react-native';

import { bg, gold, radius as r, semantic, spacing, stroke } from '@anomaliya/tokens';
import { AnBox, AnButton, AnInput, AnText } from '@anomaliya/ui-kit';

import { MediaPicker } from './MediaPicker';

/** Payload создания поста (каркас под канон blog_posts: body + is_premium + медиа). */
export interface CreatePostPayload {
  /** Текст поста, обрезаемый клиентом до {@link TEXT_MAX}. */
  text: string;
  /** Premium-пост (гейтинг premium_content на стороне родителя/порта). */
  isPremium: boolean;
  /**
   * Локальные uri выбранных изображений (до 4 шт., порядок = порядок выбора).
   * Это ещё не загруженные URL: публикация обязана сначала залить файлы.
   */
  mediaUris: string[];
}

/** Клиентский лимит длины текста поста (ТЗ лента: 2000 символов). */
export const TEXT_MAX = 2000;

export interface CreatePostSheetProps {
  /** Открыта ли модалка (управляет родитель). */
  visible: boolean;
  /** Закрытие: scrim / «Отмена» / аппаратный back. Черновик при этом сбрасывается. */
  onClose: () => void;
  /**
   * Опубликовать. Вызывается только при непустом тексте (после inline-валидации).
   * Родитель отвечает за загрузку медиа (`mediaUris`), port-мутацию, навигацию
   * и показ ошибок сервера.
   */
  onCreate: (payload: CreatePostPayload) => void;
}

/**
 * CreatePostSheet — bottom-sheet модалка создания поста.
 *
 * Каркас тот же, что у `ReportSheet` (scrim + нижняя панель в паттерне
 * AnModalApplication): прозрачный Modal/slide, scrim-тап закрывает, панель снизу со
 * скруглением r.md и hairline. Состав:
 * - multiline-поле текста со счётчиком `N/2000` (кап на вводе);
 * - inline-валидация пустого текста: сообщение об ошибке под полем после попытки
 *   отправки или после стирания набранного (без alert — RN-safe);
 * - {@link MediaPicker} под текстом: выбор до 4 изображений из галереи;
 * - premium-переключатель (`Switch`, thumb/track в золотой палитре токенов);
 * - кнопка «Опубликовать» → `onCreate({ text, isPremium, mediaUris })`.
 * Компонент не ходит в порт, не загружает файлы и не знает о гейтинге — только форма.
 */
export function CreatePostSheet({
  visible,
  onClose,
  onCreate,
}: CreatePostSheetProps): React.JSX.Element {
  const [text, setText] = React.useState('');
  const [isPremium, setIsPremium] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  const [mediaUris, setMediaUris] = React.useState<string[]>([]);

  React.useEffect(() => {
    if (visible) {
      setText('');
      setIsPremium(false);
      setTouched(false);
      setMediaUris([]);
    }
  }, [visible]);

  const trimmed = text.trim();
  const textError = touched && trimmed.length === 0 ? 'Введите текст поста' : null;

  const handlePublish = (): void => {
    setTouched(true);
    if (trimmed.length === 0) {
      return; // inline-валидация: ошибку покажет текст под полем, alert не используется.
    }
    // TODO-MEDIA-UPLOAD: mediaUris — локальные пути, публикация с ними невозможна.
    // Когда в @anomaliya/data-access появится модуль storage, загрузку выполняет
    // родитель (порт-слой, не UI): перед этим onCreate вызвать
    //   uploadMedia(mediaUris) из '@anomaliya/data-access/storage'
    // и передать в payload уже публичные URL вместо локальных uri.
    // Сейчас загрузка в Supabase сознательно НЕ делается.
    onCreate({ text: trimmed.slice(0, TEXT_MAX), isPremium, mediaUris });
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
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Закрыть"
          onPress={onClose}
          style={styles.scrim}
        />

        <View style={styles.panel}>
          <AnBox level={0} padding={spacing.sp4}>
            <AnText variant="h4">Новый пост</AnText>

            <AnInput
              value={text}
              onChangeText={(t) => setText(t.slice(0, TEXT_MAX))}
              onBlur={() => setTouched(true)}
              placeholder="Поделитесь мыслью…"
              multiline
              style={styles.body}
            />

            <View style={styles.metaRow}>
              <AnText variant="caption" style={textError ? styles.errorText : undefined}>
                {textError ?? ''}
              </AnText>
              <AnText variant="caption" color="muted">
                {text.length}/{TEXT_MAX}
              </AnText>
            </View>

            <MediaPicker uris={mediaUris} onPick={setMediaUris} />

            <View style={styles.premiumRow}>
              <View style={styles.premiumLabels}>
                <AnText variant="body">Premium-пост</AnText>
                <AnText variant="caption" color="muted">
                  Только для подписчиков
                </AnText>
              </View>
              <Switch
                value={isPremium}
                onValueChange={setIsPremium}
                accessibilityLabel="Premium-пост"
                trackColor={{ false: stroke.strong, true: gold.line30 }}
                thumbColor={isPremium ? gold.base : bg.raised2}
              />
            </View>

            <View style={styles.actions}>
              <AnButton label="Отмена" variant="secondary" onPress={onClose} style={styles.grow} />
              <AnButton label="Опубликовать" variant="primary" onPress={handlePublish} style={styles.grow} />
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
    maxHeight: '85%',
  },
  body: { minHeight: 120, marginTop: spacing.sp3 },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 18,
    marginTop: spacing.sp2,
  },
  // Ошибка валидации — цвет из семантического токена (hex запрещён).
  errorText: { color: semantic.error.color },
  premiumRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sp3,
    minHeight: 48,
    marginBottom: spacing.sp3,
  },
  premiumLabels: { flex: 1, gap: spacing.sp2 },
  actions: { flexDirection: 'row', gap: spacing.sp3 },
  grow: { flex: 1 },
});
