import React from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  TextInput,
  View,
} from 'react-native';

import { gold, spacing, stroke } from '@anomaliya/tokens';
import { AnBox, AnScreen, AnText } from '@anomaliya/ui-kit';
import {
  useChatMode,
  useRealtimeLink,
  type ChatMessage,
  type DataPort,
} from '@anomaliya/data-access';
import { useAsyncResource } from '../hooks/useAsyncResource';
import { useAppPort } from '../hooks/useAppPort';

/**
 * E21 «Диалог» (волна Ф1, D1-14/15).
 * • Чтение канона REZ-12: body (+фолбэк на deprecated text), доставка из
 *   delivered_at/read_by, дедуп эха по client_ref (АРХ-24).
 * • Оптимистичная отправка: локальный client_ref → port.sendMessage; при ошибке
 *   плашка «Не отправлено — повторить» с тем же client_ref (идемпотентность эха).
 * • Режим доставки АРХ-25: при polling плашка «обновление каждые 3 с», тихий
 *   рефреш ленты через registerSubscription('e21-room-'+chatId) как в E20.
 * • Состояния G-3 через AnScreen; разделители дней без Intl (ручной формат).
 * • AnChatBubble не использован: его пропсы вне зоны доступности этого среза
 *   репозитория — bubble собран на AnBox/AnText (допустимый фолбэк задачи).
 */

/**
 * PM-заметка: файл ../navigation/screens в текущем срезе репозитория отсутствует,
 * поэтому вместо RouteProp<RootStackParamList,'ChatRoom'> используется совместимый
 * локальный тип той же формы. При появлении 'ChatRoom' в RootStackParamList —
 * заменить ChatRoomScreenProps на NavigationProps<'ChatRoom'> и удалить тип ниже.
 */
export interface ChatRoomScreenProps {
  route: { params: { chatId: string } };
}

/* ------------------------------- утилиты дат (без Intl) ------------------------------ */

function two(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

function dayKeyOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

function dayLabelOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const target = new Date(d);
  target.setHours(0, 0, 0, 0);
  const diffDays = Math.round((today.getTime() - target.getTime()) / 86_400_000);
  if (diffDays === 0) return 'Сегодня';
  if (diffDays === 1) return 'Вчера';
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
}

function timeLabelOf(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/* ---------------------------------- домен строки ленты ------------------------------- */

/** Канон REZ-12: читаем body, фолбэк на deprecated text. */
function textOf(m: ChatMessage): string {
  return m.body ?? m.text ?? '';
}

/** Статус доставки считается из канона delivered_at/read_by (колонки delivery нет). */
function deliveryLabel(m: ChatMessage): string {
  if (Array.isArray(m.read_by) && m.read_by.length > 0) return 'Прочитано';
  if (m.delivered_at) return 'Доставлено';
  return 'Отправлено';
}

type OutStatus = 'sending' | 'failed';

interface Outgoing {
  /** локальный uuid-подобный client_ref для дедупа эха (АРХ-24). */
  clientRef: string;
  text: string;
  createdAt: string;
  status: OutStatus;
}

function makeClientRef(): string {
  const rand = Math.random().toString(36).slice(2, 10);
  const rand2 = Math.random().toString(36).slice(2, 6);
  return `local-${Date.now().toString(36)}-${rand}-${rand2}`;
}

type Row =
  | { key: string; kind: 'day'; label: string }
  | { key: string; kind: 'msg'; msg: ChatMessage }
  | { key: string; kind: 'out'; out: Outgoing };

function atMs(iso: string): number {
  const t = Date.parse(iso);
  return Number.isNaN(t) ? 0 : t;
}

/* --------------------------------------- экран ---------------------------------------- */

export function ChatRoomScreen({ route }: ChatRoomScreenProps): React.JSX.Element {
  const chatId = route.params.chatId;
  const port = useAppPort();
  const link = useRealtimeLink();
  const { mode } = useChatMode();

  const res = useAsyncResource(port, (p: DataPort) => p.messages(chatId), {
    emptyWhen: (pg) => pg.items.length === 0,
    deps: [chatId],
  });

  // Серверная лента живёт отдельным состоянием: поллинг и эх sendMessage
  // обновляют её тихо, без мигания фазой loading (G-3 нужен только на входе).
  const [serverMsgs, setServerMsgs] = React.useState<ChatMessage[]>([]);
  const [outbox, setOutbox] = React.useState<Outgoing[]>([]);
  const [uid, setUid] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState('');
  const listRef = React.useRef<FlatList<Row>>(null);

  React.useEffect(() => {
    if (res.data) setServerMsgs(res.data.items);
  }, [res.data]);

  // Сброс локального состояния при смене диалога.
  React.useEffect(() => {
    setServerMsgs([]);
    setOutbox([]);
    setDraft('');
  }, [chatId]);

  // Текущий пользователь — для определения «своих» сообщений (sender_id === uid).
  React.useEffect(() => {
    let alive = true;
    void port.auth
      .currentUser()
      .then((u) => {
        if (alive) setUid(u?.id ?? null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [port]);

  // markRead при входе в диалог (ошибку глотаем — не критично для показа).
  React.useEffect(() => {
    void port.markRead(chatId).catch(() => undefined);
  }, [port, chatId]);

  // Тихий рефреш ленты (поллинг / возврат с фона): без смены фазы AnScreen.
  const silentRefresh = React.useCallback(() => {
    void port
      .messages(chatId)
      .then((pg) => setServerMsgs(pg.items))
      .catch(() => undefined);
  }, [port, chatId]);

  // Подписка активного экрана (АРХ-21), канал как в E20: в polling provider
  // сам дёргает onPoll каждые 3 с (POLLING_INTERVAL_MS).
  React.useEffect(
    () => link.registerSubscription(`e21-room-${chatId}`, silentRefresh),
    [link, chatId, silentRefresh],
  );

  // Отправка/повтор: оптимистично держим outbox-строку до появления серверного
  // эха с тем же client_ref (АРХ-24); при ошибке — статус failed + кнопка повтора.
  const deliver = React.useCallback(
    async (o: Outgoing): Promise<void> => {
      setOutbox((prev) =>
        prev.some((x) => x.clientRef === o.clientRef)
          ? prev.map((x) => (x.clientRef === o.clientRef ? { ...o, status: 'sending' } : x))
          : [...prev, { ...o, status: 'sending' }],
      );
      try {
        const sent = await port.sendMessage(chatId, o.clientRef, o.text);
        setOutbox((prev) => prev.filter((x) => x.clientRef !== o.clientRef));
        setServerMsgs((prev) =>
          prev.some((m) => m.id === sent.id || (m.client_ref !== null && m.client_ref === sent.client_ref))
            ? prev
            : [...prev, sent],
        );
      } catch {
        setOutbox((prev) =>
          prev.map((x) => (x.clientRef === o.clientRef ? { ...x, status: 'failed' } : x)),
        );
      }
    },
    [port, chatId],
  );

  const onSend = React.useCallback((): void => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    setDraft('');
    void deliver({ clientRef: makeClientRef(), text: trimmed, createdAt: new Date().toISOString(), status: 'sending' });
  }, [draft, deliver]);

  const rows = React.useMemo<Row[]>(() => {
    const echoed = new Set<string>();
    for (const m of serverMsgs) if (m.client_ref !== null) echoed.add(m.client_ref);
    const pending = outbox.filter((o) => !echoed.has(o.clientRef));

    const entries: Array<{ at: number; row: Row }> = [];
    for (const m of serverMsgs) entries.push({ at: atMs(m.created_at), row: { key: `m-${m.id}`, kind: 'msg', msg: m } });
    for (const o of pending) entries.push({ at: atMs(o.createdAt), row: { key: `o-${o.clientRef}`, kind: 'out', out: o } });
    entries.sort((a, b) => a.at - b.at);

    const result: Row[] = [];
    let lastDay = '';
    for (const e of entries) {
      const iso = e.row.kind === 'out' ? e.row.out.createdAt : e.row.kind === 'msg' ? e.row.msg.created_at : '';
      const dk = dayKeyOf(iso);
      if (dk !== lastDay) {
        result.push({ key: `d-${dk}`, kind: 'day', label: dayLabelOf(iso) });
        lastDay = dk;
      }
      result.push(e.row);
    }
    return result;
  }, [serverMsgs, outbox]);

  const renderItem = React.useCallback(
    ({ item }: { item: Row }): React.JSX.Element => {
      if (item.kind === 'day') return <DayDivider label={item.label} />;
      if (item.kind === 'msg') {
        const mine = item.msg.sender_id !== null && item.msg.sender_id === uid;
        return (
          <Bubble
            mine={mine}
            text={textOf(item.msg)}
            time={timeLabelOf(item.msg.created_at)}
            status={mine ? deliveryLabel(item.msg) : null}
          />
        );
      }
      const o = item.out;
      return (
        <Bubble
          mine
          text={o.text}
          time={timeLabelOf(o.createdAt)}
          status={o.status === 'sending' ? 'Отправка…' : 'Не отправлено'}
          onRetry={o.status === 'failed' ? () => void deliver(o) : undefined}
        />
      );
    },
    [uid, deliver],
  );

  const canSend = draft.trim().length > 0;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <AnScreen
        phase={res.phase}
        skeleton="list"
        serverMessage={res.error?.message}
        onRetry={res.retry}
        emptyTitle="Сообщений пока нет"
        emptyCaption="Напишите первым — собеседник увидит сообщение сразу"
        header={mode === 'polling' ? <PollingPlaque /> : null}
      >
        <View style={{ flex: 1 }}>
          <FlatList<Row>
            ref={listRef}
            data={rows}
            keyExtractor={(r) => r.key}
            renderItem={renderItem}
            contentContainerStyle={{ paddingVertical: spacing.sp2 }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          />
          {/* Поле ввода: фиксированная панель под лентой, внутри KeyboardAvoidingView. */}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'flex-end',
              gap: spacing.sp2,
              padding: spacing.sp3,
              borderTopWidth: 1,
              borderTopColor: stroke.hairline,
            }}
          >
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="Сообщение…"
              placeholderTextColor={stroke.hairline}
              onSubmitEditing={onSend}
              enterKeyType="send"
              blurOnSubmit={false}
              style={{
                flex: 1,
                minHeight: 40,
                maxHeight: 96,
                borderWidth: 1,
                borderColor: stroke.hairline,
                borderRadius: spacing.sp2,
                paddingHorizontal: spacing.sp2,
                paddingVertical: spacing.sp2,
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Отправить сообщение"
              onPress={onSend}
              disabled={!canSend}
              style={{
                minWidth: 44,
                minHeight: 40,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: spacing.sp2,
                borderWidth: 1,
                borderColor: stroke.hairline,
                backgroundColor: canSend ? gold.base : undefined,
                opacity: canSend ? 1 : 0.5,
              }}
            >
              <AnText variant="bodySm">→</AnText>
            </Pressable>
          </View>
        </View>
      </AnScreen>
    </KeyboardAvoidingView>
  );
}

/* ------------------------------ мелкие презентационные части --------------------------- */

function PollingPlaque(): React.JSX.Element {
  const link = useRealtimeLink();
  return (
    <View style={{ paddingVertical: spacing.sp1, paddingHorizontal: spacing.sp3 }}>
      <AnText variant="caption" color="muted">
        {link.linkState === 'reconnecting'
          ? 'Переподключение…'
          : 'Режим демонстрации: обновление каждые 3 с'}
      </AnText>
    </View>
  );
}

function DayDivider({ label }: { label: string }): React.JSX.Element {
  return (
    <View style={{ alignItems: 'center', paddingVertical: spacing.sp2 }}>
      <AnText variant="caption" color="secondary">
        {label}
      </AnText>
    </View>
  );
}

function Bubble({
  mine,
  text,
  time,
  status,
  onRetry,
}: {
  mine: boolean;
  text: string;
  time: string;
  status: string | null;
  onRetry?: (() => void) | undefined;
}): React.JSX.Element {
  return (
    <View style={{ paddingHorizontal: spacing.sp3, paddingVertical: spacing.sp1 }}>
      <View style={{ flexDirection: 'row', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
        <AnBox
          level={mine ? 0 : 1}
          radius={spacing.sp2}
          padding={spacing.sp2}
          style={{ maxWidth: '78%', backgroundColor: mine ? gold.base : undefined }}
        >
          <AnText variant="bodySm">{text}</AnText>
          <AnText variant="caption" color="muted" style={{ alignSelf: 'flex-end', paddingTop: spacing.sp1 }}>
            {status ? `${time} · ${status}` : time}
          </AnText>
        </AnBox>
      </View>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Повторить отправку"
          onPress={onRetry}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ alignSelf: 'flex-end', paddingTop: spacing.sp1 }}
        >
          <AnText variant="caption" style={{ color: gold.base }}>
            Не отправлено — повторить
          </AnText>
        </Pressable>
      ) : null}
    </View>
  );
}
