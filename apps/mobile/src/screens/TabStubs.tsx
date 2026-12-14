import React from 'react';

import { ComingSoon } from '../navigation/screens';

/**
 * Стартовые экраны табов до своих задач волны Ф1/F2 (единый паттерн-заглушка,
 * чтобы навигация R0 была полной и кликабельной):
 *  E30 «Календарь»   — сетка месяца AnCalendarCell + список дня (D3-08, трансфер E30 → D1);
 *  E40 «Подписки»    — плиточный хаб десятков/сертификатов (D3-28);
 *  E60 «Мой бизнес»  — витрина бизнеса (E61-фин вырезан реестром C4 до решения по LNN).
 */

export function CalendarScreen(): React.JSX.Element {
  return <ComingSoon code="E30" title="Календарь" />;
}

export function SubscriptionsScreen(): React.JSX.Element {
  return <ComingSoon code="E40" title="Подписки" />;
}

export function MyBusinessScreen(): React.JSX.Element {
  return <ComingSoon code="E60" title="Мой бизнес" />;
}
