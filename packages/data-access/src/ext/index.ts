/**
 * data-access/ext — внутренний barrel доменных ext-модулей волн Ф1 (моки вне канонического DataPort).
 * Синхронизирован с src/index.ts: тот же список, тот же порядок. При добавлении ext-модуля
 * править оба barrel'а одновременно.
 */
export * from './calendar';
export * from './subscriptions';
export * from './business';
export * from './projects';
export * from './contracts';
export * from './tens';
export * from './knowledge';
export * from './notifications';
export * from './onboarding';
