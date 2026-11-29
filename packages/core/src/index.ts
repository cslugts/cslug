/**
 * @cslug/core: application, container and `@inject`, service providers, ambient context, config and env,
 * typed errors, Clock, Money, events, logger, i18n, and the Cache/Lock/RateLimiter/SessionStore/Tracer/Metrics
 * contracts.
 */

/** Re-exported: `v` and `ValidationError` for config/env.ts; `sniffType` and `parseSize` for @cslug/storage. */
export { parseSize, sniffType, ValidationError, v } from '@cslug/validation'
export { Application, type ApplicationOptions, sortProviders } from './application'
export { Clock, FakeClock } from './clock'
export {
  ArgSpec,
  type ArgsSpec,
  arg,
  COMMANDS,
  Command,
  type CommandClass,
  ConsoleIO,
  DESCRIBE,
  type DescribeSection,
  defineGenerator,
  flag,
  type GeneratedFile,
  kebab,
  type Names,
  names,
  parseArgs,
  UsageError,
} from './command'
export {
  type Config,
  type ConfigPath,
  type ConfigValue,
  config,
  defineConfig,
  defineEnv,
  EnvError,
  secretKeys,
  type Typed,
} from './config'
export { Container, type Factory } from './container'
export {
  afterCommit,
  type Context,
  currentApp,
  currentContext,
  resolve,
  runInContext,
  type TransactionHooks,
} from './context'
export {
  type AuthUser,
  Cache,
  Lock,
  type LockHandle,
  LockTimeoutError,
  MemoryCache,
  MemoryLock,
  MemoryPubSub,
  MemoryRateLimiter,
  MemorySessionStore,
  PubSub,
  type PubSubHandler,
  parseRate,
  type RateLimit,
  RateLimiter,
  type RateLimitResult,
  type SessionData,
  SessionStore,
} from './contracts'
export { type Duration, parseDuration } from './duration'
export { Encrypter, hmac, parseKeys, safeEqual } from './encrypter'
export {
  AppError,
  BadRequestError,
  BindingNotFoundError,
  CircularDependencyError,
  ConflictError,
  CslugError,
  ForbiddenError,
  HttpError,
  NotFoundError,
  ProviderError,
  ScopeViolationError,
  TooManyRequestsError,
  UnauthorizedError,
} from './errors'
export {
  type AnyEventClass,
  Event,
  EventBus,
  type EventClass,
  type EventHandler,
  type EventInstance,
  type ListenerOptions,
  listener,
  loadListeners,
  type QueuedListenerDispatcher,
  registeredListeners,
} from './events'
export { HEALTH_CHECKS, type HealthCheck, healthCheck } from './health'
export {
  currentLocale,
  formatDate,
  formatMoney,
  type I18nConfig,
  Translator,
  t,
  tr,
  validationTranslator,
  withLocale,
} from './i18n'
export { inject, type Lifetime } from './inject'
export {
  Instrumentation,
  type Observation,
  type ObservationBatch,
  type ObservationKind,
} from './instrumentation'
export {
  DEFAULT_REDACT,
  type LogFields,
  type LogFormat,
  Logger,
  type LoggerOptions,
  type LogLevel,
  type LogTarget,
} from './logger'
export {
  handleMcpMessage,
  MCP_VERSIONS,
  type McpMessage,
  type McpReply,
  type McpServerInfo,
  type McpTool,
  serveMcpStdio,
} from './mcp'
export { Money, minorDigits } from './money'
export { type ProviderClass, type ProviderHooks, ServiceProvider } from './provider'
export { type StateChange, type StateHook, type StateMachine, type StatesOptions, states } from './states'
export {
  type Attributes,
  BasicMetrics,
  BasicTracer,
  DEFAULT_BUCKETS,
  type MetricPoint,
  Metrics,
  NoopMetrics,
  NoopTracer,
  parseTraceparent,
  RecordedSpan,
  type Span,
  type SpanKind,
  type SpanOptions,
  Tracer,
} from './telemetry'
export { type Class, InjectionToken, type Resolved, type Token, token } from './token'
