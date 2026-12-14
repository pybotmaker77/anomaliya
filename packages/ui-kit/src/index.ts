/**
 * @anomaliya/ui-kit — слой компонентов An* (АРХ-03). Экраны импортируют ТОЛЬКО отсюда;
 * Tamagui и RN-примитивы за этой границей не видны (ESLint no-restricted-imports).
 */
export { AnText } from './primitives/AnText';
export type { AnTextProps } from './primitives/AnText';
export { AnBox } from './primitives/AnBox';
export type { AnBoxProps, AnSurfaceLevel } from './primitives/AnBox';
export { AnButton } from './primitives/AnButton';
export type { AnButtonProps, AnButtonVariant } from './primitives/AnButton';
export { AnInput } from './primitives/AnInput';
export type { AnInputProps } from './primitives/AnInput';
export { AnSkeleton } from './primitives/AnSkeleton';
export type { AnSkeletonProps, SkeletonVariant } from './primitives/AnSkeleton';

export { AnPostCard, AnAvatar, AnStatusChip } from './components/AnCard.post';
export type { AnPostCardProps, CardStatusTone } from './components/AnCard.post';
export { AnProjectCard, ProgressBarThin } from './components/AnCard.project';
export type { AnProjectCardProps, MetricCell } from './components/AnCard.project';
export { AnLoanCard } from './components/AnCard.loan';
export type { AnLoanCardProps } from './components/AnCard.loan';
export { AnTeammate, AnTeammateSlot } from './components/AnCard.teammate';
export type { AnTeammateProps, AnTeammateSlotProps } from './components/AnCard.teammate';

export { AnGateBadge } from './components/AnGateBadge';
export type { AnGateBadgeProps, GateBadgeVariant } from './components/AnGateBadge';
export { AnProgressBarChallenge } from './components/AnProgressBar.challenge';
export type { AnProgressBarChallengeProps } from './components/AnProgressBar.challenge';
export { AnBadgeRank } from './components/AnBadge.rank';
export type { AnBadgeRankProps } from './components/AnBadge.rank';
export { AnStoriesRing } from './components/AnStoriesRing';
export type { AnStoriesRingProps, StoryItem } from './components/AnStoriesRing';
export { AnChatBubble } from './components/AnChatBubble';
export type { AnChatBubbleProps, ChatDelivery } from './components/AnChatBubble';
export { AnCalendarCell, AnCalendarDayRow } from './components/AnCalendarCell';
export type { CalendarCellProps, CalendarDayRowProps, CalendarEventKind } from './components/AnCalendarCell';
export { AnModalApplication } from './components/AnModal.application';
export type { AnModalApplicationProps } from './components/AnModal.application';
export { AnPdfViewer } from './components/AnPdfViewer';
export type { AnPdfViewerProps } from './components/AnPdfViewer';
export { AnEmptyState } from './components/AnEmptyState';
export type { AnEmptyStateProps } from './components/AnEmptyState';
export { AnScreen } from './components/AnScreen';
export type { AnScreenProps, ScreenPhase } from './components/AnScreen';

export { formatMoney } from './components/AnCard.project';
export { tamaguiConfig } from './tamagui.config';
