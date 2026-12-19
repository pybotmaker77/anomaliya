import React from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';

import * as ImagePicker from 'expo-image-picker';

import { bg, radius as r, semantic, spacing, stroke } from '@anomaliya/tokens';
import { AnButton, AnText } from '@anomaliya/ui-kit';

/** Максимум изображений в одном посте (ТЗ: selectionLimit 4). */
export const MAX_MEDIA_COUNT = 4;

/** Качество сжатия для launchImageLibraryAsync (шкала 0..1). */
const PICKER_QUALITY = 0.8;

export interface MediaPickerProps {
  /**
   * Управляемый список локальных uri выбранных изображений — владеет родитель,
   * поэтому черновик сбрасывается вместе с модалкой и превью не «протекают»
   * между открытиями CreatePostSheet.
   */
  uris: readonly string[];
  /**
   * Список изменился (добавили через системный пикер или удалили крестиком):
   * передаётся полный новый массив uri.
   */
  onPick: (uris: string[]) => void;
}

/**
 * MediaPicker — выбор изображений для поста.
 *
 * Состав: горизонтальный ряд превью уже выбранных uri + кнопка «Фото».
 * Пикер: `ImagePicker.launchImageLibraryAsync` c allowsMultipleSelection,
 * selectionLimit {@link MAX_MEDIA_COUNT}, quality {@link PICKER_QUALITY};
 * только изображения (`mediaTypes: ['images']`). Запрос прав на медиатеку
 * выполняется внутри компонента перед запуском пикера; отказ показывается
 * inline-текстом под рядом (без `Alert` — RN-safe требование).
 * Удаление превью — тап по крестику поверх плитки.
 *
 * Компонент ничего не загружает на сервер: только локальные uri наверх
 * через {@link MediaPickerProps.onPick}.
 * TODO-MEDIA-UPLOAD: загрузку в Supabase Storage выполняет не этот компонент
 * (см. комментарий в CreatePostSheet.handlePublish).
 */
export function MediaPicker({ uris, onPick }: MediaPickerProps): React.JSX.Element {
  const [error, setError] = React.useState<string | null>(null);
  const canAddMore = uris.length < MAX_MEDIA_COUNT;

  const handleRemove = (index: number): void => {
    setError(null);
    onPick(uris.filter((_, i) => i !== index));
  };

  const handlePick = async (): Promise<void> => {
    setError(null);
    try {
      // Права запрашиваем здесь же; iOS «ограниченный доступ» приходит с
      // granted === true, отдельной ветки не требует.
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) {
        // Отказ в правах — inline-текст, без alert (RN-safe).
        setError('Нет доступа к фотогалерее. Разрешите доступ в настройках приложения.');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: MAX_MEDIA_COUNT,
        quality: PICKER_QUALITY,
      });
      if (result.canceled) {
        return; // Отмена пользователем — не ошибка, состояние не трогаем.
      }
      const picked = result.assets
        .map((asset) => asset.uri)
        .filter((uri) => !uris.includes(uri));
      if (picked.length === 0) {
        return;
      }
      onPick([...uris, ...picked].slice(0, MAX_MEDIA_COUNT));
    } catch {
      setError('Не удалось открыть галерею. Попробуйте ещё раз.');
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.row}>
        {canAddMore ? (
          <AnButton
            label="Фото"
            variant="secondary"
            onPress={() => {
              void handlePick();
            }}
          />
        ) : null}

        {uris.map((uri, index) => (
          <View key={uri} style={styles.thumbWrapper}>
            <Image
              source={{ uri }}
              style={styles.thumb}
              resizeMode="cover"
              accessibilityLabel={`Изображение ${index + 1} из ${uris.length}`}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Удалить изображение ${index + 1}`}
              hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
              onPress={() => handleRemove(index)}
              style={styles.removeButton}
            >
              <AnText variant="caption">✕</AnText>
            </Pressable>
          </View>
        ))}
      </View>

      {error !== null ? (
        <AnText variant="caption" style={styles.errorText}>
          {error}
        </AnText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { marginTop: spacing.sp3 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: spacing.sp2,
  },
  thumbWrapper: {
    width: 72,
    height: 72,
  },
  thumb: {
    width: 72,
    height: 72,
    borderRadius: r.md,
    borderWidth: 1,
    borderColor: stroke.hairline,
    backgroundColor: bg.raised2,
  },
  removeButton: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: bg.raised2,
    borderWidth: 1,
    borderColor: stroke.strong,
  },
  // Ошибка (отказ прав / сбой пикера) — цвет из семантического токена (hex запрещён).
  errorText: { color: semantic.error.color, marginTop: spacing.sp2 },
});
