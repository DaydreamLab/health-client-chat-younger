<template>
  <div class="flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-default">
    <header class="flex shrink-0 flex-wrap items-center gap-3 px-4 py-4 sm:px-6">
      <div class="min-w-0 flex-1">
        <h1 class="flex items-center gap-2 text-lg font-semibold text-highlighted">
          <span>{{ $t(readonly ? 'chat.viewOnlyTitle' : (isStandardFlow ? 'nav.chatAi' : 'chat.title')) }}</span>
          <span
            v-if="isStandardFlow && !readonly"
            class="app-badge app-badge-pending"
            data-testid="chat-flow-standard"
          >
            {{ $t('chat.standard') }}
          </span>
        </h1>
        <p
          v-if="escalated && !readonly"
          class="mt-1 text-sm text-muted"
        >
          {{ $t('chat.escalatedBody') }}
        </p>
        <p
          v-else-if="readonly"
          class="mt-1 text-sm text-muted"
          data-testid="chat-readonly"
        >
          {{ $t('chat.viewOnlyBody') }}
        </p>
      </div>
      <div
        v-if="!readonly"
        class="flex shrink-0 flex-wrap items-center gap-2"
      >
        <AppButton
          variant="ghost"
          data-testid="chat-reset"
          :disabled="resetting"
          @click="resetConversation"
        >
          {{ $t('chat.reset') }}
        </AppButton>
        <AppButton
          v-if="!escalated && !isAgentV2"
          variant="outline"
          data-testid="chat-escalate"
          @click="escalate"
        >
          {{ $t('chat.escalate') }}
        </AppButton>
      </div>
    </header>

    <div
      v-if="escalated && !readonly && !isAgentV2"
      class="shrink-0 px-4 py-3 sm:px-6"
      data-testid="chat-escalated"
    >
      <div class="mx-auto w-full max-w-3xl">
        <p class="text-sm font-medium text-highlighted">
          {{ $t('chat.escalatedTitle') }}
        </p>
        <p class="mt-1 text-sm text-muted">
          {{ $t('chat.escalatedLocked') }}
        </p>
      </div>
    </div>

    <div
      v-if="selectedPackage && !readonly && !isAgentV2"
      class="shrink-0 px-4 py-3 sm:px-6"
      data-testid="chat-selected-plan"
    >
      <div class="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-3">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-medium text-highlighted">
            {{ selectedPackage.name_zh }}
            <span class="text-muted">（{{ selectedPackage.package_plan_code }}）</span>
            <span class="text-muted">／ {{ $t('chat.packagePricePerMonth', { price: selectedPackage.price }) }}</span>
          </p>
          <p class="mt-0.5 text-xs text-muted">
            {{ packageConfirmed ? $t('chat.packageConfirmed') : $t('chat.packagePending') }}
          </p>
        </div>
        <AppButton
          v-if="!packageConfirmed"
          size="sm"
          data-testid="chat-confirm-package"
          :disabled="pending"
          @click="confirmPackage"
        >
          {{ $t('chat.confirmPackage') }}
        </AppButton>
      </div>
    </div>

    <div class="relative min-h-0 flex-1">
      <div
        v-if="showReportStatusBanner"
        class="absolute left-1/2 top-3 z-20 flex w-[min(48rem,calc(100%-2rem))] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-default bg-elevated shadow-lg sm:w-[min(48rem,calc(100%-3rem))]"
        data-testid="chat-report-status-banner"
      >
        <div
          class="flex items-center justify-between gap-3 px-4 py-3 sm:px-5"
          :data-testid="reportInFlight ? 'chat-report-loading' : undefined"
        >
          <div class="flex min-w-0 items-center gap-2.5">
            <AssistantMark
              v-if="reportInFlight"
              state="thinking"
            />
            <span
              v-else
              class="flex size-8 shrink-0 items-center justify-center rounded-full bg-error/10 text-error ring-1 ring-error/20"
            >
              <UIcon
                name="i-lucide-triangle-alert"
                class="size-4"
              />
            </span>
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold text-highlighted">
                {{ reportPollFailed ? $t('chat.reportStatusBannerFailedTitle') : $t('chat.reportStatusBannerTitle') }}
              </p>
              <p
                class="truncate text-xs text-muted"
                data-testid="chat-report-status-label"
              >
                {{ $t('chat.reportStatusBannerHint', { status: reportStatusLabel }) }}
              </p>
            </div>
          </div>
          <AppButton
            v-if="reportPollFailed && (reportRetryId || journey.reportId)"
            variant="outline"
            class="report-status-retry"
            data-testid="chat-report-retry"
            :disabled="reportInFlight"
            @click="retryReport"
          >
            {{ $t('chat.reportRetry') }}
          </AppButton>
        </div>
      </div>
      <ReportDataDock
        :open="reportDockVisible"
        :collapsed="showEmptyReportBar ? true : journey.reportDockCollapsed"
        :prompt="showEmptyReportBar"
        :results="reportResults"
        :report-id="journey.reportId"
        :show-interpret="reportDockBar.showExplainHighlights"
        :interpret-disabled="reportDockBar.explainHighlightsDisabled"
        :show-want-more-tests="reportDockBar.showWantMoreTestsLink"
        @update:collapsed="onReportDockCollapsed"
        @updated="onReportResultsUpdated"
        @interpret="askInterpret"
        @upload="openAttachMenu"
      />
      <div
        ref="transcriptEl"
        data-testid="chat-transcript"
        class="absolute inset-0 overflow-y-auto px-4 py-4 [scrollbar-width:none] [-ms-overflow-style:none] sm:px-6 [&::-webkit-scrollbar]:hidden"
        :class="{ 'pt-20': transcriptNeedsDockPad }"
      >
        <div class="mx-auto w-full max-w-3xl">
          <article
            v-for="message in messages"
            :key="message.id"
            class="flex gap-3 pb-8"
            :class="[
              message.role === 'user' ? 'justify-end items-end' : 'justify-start items-start'
            ]"
          >
            <ChatAssistantMark
              v-if="message.role === 'assistant'"
              :state="assistantMarkState(message)"
            />
            <div
              class="text-sm leading-relaxed"
              :class="message.role === 'user'
                ? 'max-w-[75%] overflow-hidden rounded-lg bg-elevated px-4 py-3 text-highlighted'
                : 'min-w-0 flex-1 text-default'"
              :data-testid="message.id === lastAssistantId ? 'chat-last-reply' : undefined"
            >
              <ChatMarkdown
                v-if="!isLiveEmptyAssistant(message)"
                :text="displayMessageText(message)"
                :streaming="isLiveStreamingAssistant(message)"
              />
              <ChatTypingEllipsis
                v-else
                class="text-muted"
              />
              <ul
                v-if="message.agentV2Citations?.length"
                class="mt-3 space-y-2 border-t border-default/40 pt-3 text-xs text-muted"
                data-testid="agent-v2-citations"
              >
                <li class="font-medium text-default">
                  {{ $t('agentV2.citationsTitle') }}
                </li>
                <li
                  v-for="(cite, citeIdx) in message.agentV2Citations"
                  :key="`${message.id}-cite-${citeIdx}`"
                  data-testid="agent-v2-citation"
                >
                  <a
                    v-if="cite.source_url"
                    :href="cite.source_url"
                    class="underline underline-offset-2"
                    target="_blank"
                    rel="noopener noreferrer"
                  >{{ cite.excerpt }}</a>
                  <span v-else>{{ cite.excerpt }}</span>
                </li>
              </ul>
              <p
                v-if="fileName(message)"
                class="mt-2 inline-flex items-center gap-1 rounded-lg bg-elevated px-2 py-1 text-xs text-muted"
              >
                <UIcon
                  name="i-lucide-paperclip"
                  class="size-3.5"
                />
                {{ fileName(message) }}
              </p>
              <TurnActions
                v-if="message.role === 'assistant'"
                :choices="choicesFor(message)"
                :selected-codes="selectedCodesFor(message)"
                :show-confirm="showConfirmFor(message)"
                :confirm-disabled="confirmDisabled"
                :show-upload="showUploadCta(message)"
                :upload-disabled="!canOfferUpload"
                :show-checkup="showCheckupCta(message)"
                :checkup-url="checkupUrlFor(message)"
                :show-full-test="showFullTestCta(message)"
                :full-test-url="fullTestUrlFor(message)"
                :full-test-label="fullTestLabelFor(message)"
                :full-test-copy="fullTestCopyFor(message)"
                :full-test-marker-count="fullTestMarkerCountFor(message)"
                :show-expert-booking="showExpertBookingCta(message)"
                :expert-booking-label="expertBookingLabelFor(message)"
                :show-want-more-tests="showWantMoreTestsCta(message)"
                :want-more-tests-url="checkupLinkUrl"
                :show-view-recommend="showViewRecommendCta(message)"
                :view-recommend-status="viewRecommendStatusFor(message)"
                :view-recommend-label="viewRecommendLabelFor(message)"
                :show-retry="showRetryCta(message)"
                :retry-label="retryLabelFor(message)"
                :pending="pending"
                :flow="isStandardFlow ? 'standard' : undefined"
                :vitals-fields="vitalsFieldsFor(message)"
                :vitals-disabled="pending || readonly || escalated || message.id !== lastAssistantId"
                :vitals-status="vitalsStatusFor(message)"
                :vitals-has-stored-value="vitalsHasStoredValueFor(message)"
                :vitals-stored-value="vitalsStoredValueFor(message)"
                :confirm-status="confirmStatusFor(message)"
                :round-status="roundStatusFor(message)"
                :composer-typing="composerTyping && message.id === lastAssistantId"
                @choice="option => onChoice(option, message)"
                @confirm="confirmMultiSelection"
                @upload="openAttachMenu"
                @recommend="goViewRecommend"
                @expert-booking="goExpertBooking"
                @retry="onRetryCta(message)"
                @continue-consult="onContinueConsult"
                @vitals-submit="onVitalsSubmit"
              />
            </div>
          </article>
          <p
            v-if="pending && !reportInFlight && !liveAssistantId"
            class="flex items-center gap-2 pb-8 text-sm text-muted"
            data-testid="chat-thinking"
          >
            <AssistantMark state="thinking" />
            <span class="inline-flex items-center gap-2">
              <span>{{ $t('chat.thinking') }}</span>
              <ChatTypingEllipsis class="text-muted" />
            </span>
          </p>
        </div>
      </div>
    </div>

    <div
      v-if="!readonly"
      class="shrink-0 px-4 pb-4 sm:px-6 sm:pb-6"
    >
      <ChatPhotoTray
        v-if="photoTrayOpen && !escalated"
        :items="photoTrayItems"
        :busy="photoTrayBusy"
        :error="photoTrayError"
        @camera="pickCamera"
        @gallery="pickGallery"
        @remove="removePhotoTrayItem"
        @confirm="confirmPhotoTray"
        @cancel="closePhotoTray"
      />
      <form
        v-if="!escalated"
        class="mx-auto flex w-full max-w-3xl items-end gap-2 rounded-xl border border-default bg-default p-2"
        @submit.prevent="onSubmit"
      >
        <input
          ref="pdfInput"
          type="file"
          accept=".pdf,application/pdf"
          class="hidden"
          data-testid="chat-upload-input"
          @change="onFile"
        >
        <input
          ref="cameraInput"
          type="file"
          accept="image/*"
          capture="environment"
          class="hidden"
          data-testid="chat-camera-input"
          @change="onCameraFile"
        >
        <input
          ref="galleryInput"
          type="file"
          accept="image/*"
          multiple
          class="hidden"
          data-testid="chat-gallery-input"
          @change="onGalleryFiles"
        >
        <div
          ref="attachMenuRoot"
          class="relative shrink-0"
        >
          <button
            type="button"
            class="app-btn app-btn-ghost size-10 shrink-0 px-0"
            :disabled="!canOfferUpload"
            data-testid="chat-upload"
            :aria-label="$t('chat.upload')"
            :aria-expanded="attachMenuOpen"
            aria-haspopup="menu"
            @click="toggleAttachMenu"
          >
            <UIcon
              name="i-lucide-plus"
              class="size-4"
            />
          </button>
          <div
            v-if="attachMenuOpen"
            role="menu"
            class="absolute bottom-full left-0 z-30 mb-2 min-w-40 overflow-hidden rounded-xl border border-default bg-elevated py-1 shadow-lg"
            data-testid="chat-attach-menu"
          >
            <button
              type="button"
              role="menuitem"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-highlighted hover:bg-default"
              data-testid="chat-attach-pdf"
              @click="pickPdf"
            >
              <UIcon
                name="i-lucide-file-text"
                class="size-4 shrink-0 text-muted"
              />
              {{ $t('chat.attachPdf') }}
            </button>
            <button
              type="button"
              role="menuitem"
              class="flex w-full items-center gap-2 px-3 py-2 text-left text-sm text-highlighted hover:bg-default"
              data-testid="chat-attach-image"
              @click="pickImagesFromMenu"
            >
              <UIcon
                name="i-lucide-image"
                class="size-4 shrink-0 text-muted"
              />
              {{ $t('chat.attachImage') }}
            </button>
          </div>
        </div>
        <textarea
          ref="chatInput"
          v-model="input"
          rows="1"
          class="max-h-32 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-sm text-highlighted outline-none placeholder:text-muted"
          :placeholder="composerPlaceholder"
          :disabled="inputLocked"
          :readonly="pending"
          data-testid="chat-input"
          @compositionstart="onCompositionStart"
          @compositionend="onCompositionEnd"
          @keydown.enter.exact="onComposerEnter"
        />
        <AppButton
          type="submit"
          :disabled="!canType"
          data-testid="chat-send"
        >
          {{ $t('chat.send') }}
        </AppButton>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { PhotoTrayItem } from '~/components/ChatPhotoTray.vue'
import type {
  ConversationGreeting,
  GreetingOption,
  HealthReport,
  HealthReportResult,
  ProfileAnswerType,
  ProfileAnswerNeedsClarification,
  ProfileNext
} from '~/utils/candor-api'
import { CandorApiError } from '~/utils/candor-api'
import {
  isStaleCtaError,
  resolveEntryPathSwitchResolution,
  resolveReplyActionsAsHistorical,
  selectedCodesFromReplyActions
} from '~/utils/cta-interaction'
import {
  CompressReportImagesError,
  REPORT_IMAGE_MAX_COUNT,
  compressReportImages,
  tryLoadImageFile
} from '~/utils/compress-report-images'
import { IME_CONFIRM_ENTER_MS, shouldIgnoreComposerEnter } from '~/utils/composer-enter'
import { planPathEntrySubmit } from '~/utils/path-entry-submit'
import type { ChatMessage } from '~/utils/first-order'
import {
  assistantStillAsking,
  goalsClarificationOpen,
  inferClarifyingGoalLabels,
  stripFinishedQuizGuide
} from '~/utils/first-order'
import {
  decideBasicQuestionHost,
  shouldWriteBankPromptToHost
} from '~/utils/basic-question-host'
import { isDecisionDrivenIntakeAsk } from '~/utils/intake-ask-adapter'
import { findIntakeAssistantMessage } from '~/utils/chat-intake'
import {
  buildTurnActionsVisibility,
  type ChatTurnUiContext,
  reportDockBarVisibility,
  resolveEffectiveGoalOptions
} from '~/utils/chat-turn-actions'
import { defaultConsultationGoalOptions } from '~/utils/consultation-goal-defaults'
import {
  isRequiredBasicGapCode,
  normalizeConversationPath,
  pathAfterReportUpload,
  shouldOpenGoalsFromCachedOptions,
  toApiConversationPath,
  type ConversationPath
} from '~/utils/path-contract'
import {
  askVitalsPayload,
  chooseOptionPayload,
  detectPathRuleCopyKind,
  hasAskReportAction,
  hasCtaInteractionMeta,
  hasReplyActionsColumn,
  hasReportRequiredAsk,
  CONTINUE_CONSULT_I18N_KEY,
  isContinueChatOption,
  isContinueConsultationOption,
  isPathSwitchOptionCode,
  isUsableReplyActions,
  isOfferExpertBookingAction,
  NON_GAP_CHOOSE_OPTION_KINDS,
  normalizeChooseOptionMapsTo,
  offerRecommendPayload,
  parseReplyActions,
  resolvePathSwitchChoiceLabels,
  shouldSkipFollowUpStream,
  type ReplyActions,
  type VitalsField
} from '~/utils/reply-actions'
import { vitalsGapCodeForField } from '~/utils/vitals-input'
import {
  historyMessageToChatMessage,
  mergeServerHistoryWithLocalUserMessages,
  parseConversationMessagesResult
} from '~/utils/chat-history'
import {
  clearChatMessageActions,
  keepFailedFollowUpAssistant
} from '~/utils/flow-prompt-actions'
import { expertReviewUiStatusFromRow } from '~/utils/expert-review'
import {
  STREAM_INTENT_AFTER_ANSWER,
  resolveAskInterpretI18nKey
} from '~/utils/stream-message'
import {
  AGENT_V2_ASK_GOALS_KEY,
  AGENT_V2_ASK_VITALS_KEY,
  AGENT_V2_BOUND_REPORT_STORAGE_KEY,
  AGENT_V2_CHOOSE_OPTION_KEY,
  AGENT_V2_CONFIRM_REPORT_DATE_KEY,
  AGENT_V2_CONVERSATION_QUERY_KEY,
  AGENT_V2_CONVERSATION_STORAGE_KEY,
  AGENT_V2_EXPLAIN_HIGHLIGHTS_KEY,
  AGENT_V2_RECOMMENDATIONS_PATH,
  agentV2ActionsToReplyActions,
  boundReportIdForConversation,
  buildAgentV2ProfileChoiceCtaBody,
  clearBoundReportForConversation,
  extractAgentV2Citations,
  hydrateAgentV2Messages,
  isAgentV2ProfileCtaChooseOption,
  isConfirmReportDateAction,
  parseAgentV2BoundReportMap,
  pickReadyHealthReportId,
  resolveAgentV2ProfileCtaGapCode,
  setBoundReportForConversation,
  type AgentV2ConversationBundle,
  type AgentV2CtaAnswer,
  type AgentV2TurnResult
} from '~/utils/agent-v2'
import { storeToRefs } from 'pinia'

const props = defineProps<{
  flow?: 'standard'
  /** Agent v2: same ChatPanel chrome, `/api/v2` non-streaming backend. */
  mode?: 'v2'
}>()

const POLL_INTERVAL_MS = 2000

const { t } = useI18n()
const localePath = useLocalePath()
const route = useRoute()
const config = useRuntimeConfig()
const auth = useAuthStore()
const journey = useJourneyStore()
const {
  quizActive,
  goalSelectActive,
  reportAskActive,
  activeQuestion,
  goalOptions,
  selectedCodes,
  selectedPackage,
  packageConfirmed,
  postQuizGuided,
  profileGaps,
  conversationPath
} = storeToRefs(journey)
const ordersApi = useFirstOrderApi()
const candor = useCandorApi()
const agentV2Api = useAgentV2Api()

const isStandardFlow = computed(() =>
  props.flow === 'standard' || route.meta.flow === 'standard'
)
const isAgentV2 = computed(() => props.mode === 'v2')

/** Path contract feature flag (`nuxt.config` public.pathContract). */
const pathContractEnabled = computed(() => config.public.pathContract !== false)

const input = ref('')
const composing = ref(false)
let compositionEndedAt = 0
let composingTimer: ReturnType<typeof setTimeout> | undefined
/** Design B: current-round CTAs grey while the user is typing a free-text answer. */
const composerTyping = computed(() => input.value.trim().length > 0)
const pending = ref(false)
const liveAssistantId = ref<string | null>(null)
const resetting = ref(false)
const reportInFlight = ref(false)
const reportPollStatus = ref<string | null>(null)
const escalated = ref(false)
const pendingUserContent = ref<string | null>(null)
const pendingIntent = ref<string | null>(null)
const resolvedCheckupUrl = ref('')
const checkupUrlLoaded = ref(false)
const reportRetryId = ref<string | null>(null)
const reportResults = ref<HealthReportResult[]>([])
const transcriptEl = useTemplateRef<HTMLElement>('transcriptEl')
const pdfInput = useTemplateRef<HTMLInputElement>('pdfInput')
const cameraInput = useTemplateRef<HTMLInputElement>('cameraInput')
const galleryInput = useTemplateRef<HTMLInputElement>('galleryInput')
const attachMenuRoot = useTemplateRef<HTMLElement>('attachMenuRoot')

type PhotoTrayEntry = PhotoTrayItem & { file: File }

const photoTrayOpen = ref(false)
const photoTrayBusy = ref(false)
const photoTrayError = ref('')
const photoTrayEntries = ref<PhotoTrayEntry[]>([])
const photoTrayItems = computed(() =>
  photoTrayEntries.value.map(({ id, previewUrl, name }) => ({ id, previewUrl, name }))
)
const attachMenuOpen = ref(false)
const chatInput = useTemplateRef<HTMLTextAreaElement>('chatInput')
const viewMessages = ref<ChatMessage[]>([])
/** Isolated transcript for `mode="v2"` (never touches journey store). */
const agentV2Messages = ref<ChatMessage[]>([])
const agentV2ConversationId = ref<string | null>(null)
/**
 * Session-bound report for the *current* v2 conversation only.
 * Set on upload handoff; cleared on fresh conversation. Never seeded from
 * journey.reportId alone (dock may still show a prior report).
 */
const agentV2BoundReportId = ref<string | null>(null)
let pollGeneration = 0
/**
 * Bumps on agent-v2 reset accept so an in-flight send／stream cannot apply a
 * stale turn onto the fresh conversation or leave `pending` stuck after the
 * reset path already cleared it.
 */
let agentV2SendGeneration = 0

function focusChatInput() {
  void nextTick(() => {
    const el = chatInput.value
    if (!el || el.disabled) {
      return
    }
    el.focus({ preventScroll: true })
  })
}

function queryValue(value: unknown) {
  const raw = Array.isArray(value) ? value[0] : value
  return typeof raw === 'string' ? raw : ''
}

function queryPackageCode(value: unknown): string | undefined {
  const raw = queryValue(value).trim()
  return raw !== '' ? raw : undefined
}

function queryGoalCodes(value: unknown): string[] {
  const raw = Array.isArray(value) ? value : value == null ? [] : [value]
  const codes: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string') {
      continue
    }
    const code = item.trim()
    if (code !== '' && !codes.includes(code)) {
      codes.push(code)
    }
  }
  return codes
}

function queryOrderId(value: unknown) {
  return queryValue(value)
}

const orderId = computed(() => queryOrderId(route.query.orderId))
const readonly = computed(() => Boolean(orderId.value))
/** Upload CTA／composer attach: allowed on /chat and /chat/v2 (member gate via canUpload). */
const canOfferUpload = computed(() =>
  !readonly.value
  && !escalated.value
  && !reportInFlight.value
)
const canUpload = computed(() => canOfferUpload.value && auth.isMember)
const reportPollFailed = computed(() => reportPollStatus.value === 'failed' && !reportInFlight.value)
const showReportStatusBanner = computed(() =>
  !readonly.value && (reportInFlight.value || reportPollFailed.value)
)
/** Top bar when this conversation has no ready report yet (not persisted as reportDockOpen). */
const showEmptyReportBar = computed(() =>
  !readonly.value
  && !escalated.value
  && !showReportStatusBanner.value
  // Only a bound report counts as analysis; visiting recommendations must not hide this bar.
  && !(journey.hasAnalysis && journey.reportId)
)
const reportDockVisible = computed(() =>
  showEmptyReportBar.value || journey.reportDockOpen
)
const transcriptNeedsDockPad = computed(() =>
  showEmptyReportBar.value
  || showReportStatusBanner.value
  || (journey.reportDockOpen && journey.reportDockCollapsed)
)
const checkupLinkUrl = computed(() => resolvedCheckupUrl.value.trim())
const reportStatusLabel = computed(() => {
  const status = reportPollStatus.value
    ?? (reportInFlight.value ? 'extracting' : '')
  if (!status) {
    return ''
  }
  const key = `member.reportStatus.${status}`
  const label = t(key)
  return label === key ? status : label
})
const composerPlaceholder = computed(() =>
  goalSelectActive.value ? t('chat.placeholderGoals') : t('chat.placeholder')
)
const inputLocked = computed(() => readonly.value || escalated.value)
const canType = computed(() => {
  if (inputLocked.value || pending.value) {
    return false
  }
  return true
})

const selectedPackageCodeFromQuery = computed(() => queryPackageCode(route.query.package))

const messages = computed(() => {
  if (isAgentV2.value) {
    return agentV2Messages.value
  }
  return readonly.value ? viewMessages.value : journey.messages
})

/**
 * Waiting for 進站三選 on a core greeting (path still null).
 * Conversation already exists (POST /conversations without path); chips come from
 * greeting.reply_actions path_switch. Legacy／hydrate with user turns → no overlay.
 */
const pathEntryPending = computed(() =>
  // v2 has no A／B／C entry path; do not treat a path-less greeting as
  // path-entry (that would suppress ask_report bubble upload).
  !isAgentV2.value
  && pathContractEnabled.value
  && !readonly.value
  && !isStandardFlow.value
  && conversationPath.value == null
  && messages.value.some(m => m.role === 'assistant')
  && !messages.value.some(m => m.role === 'user')
)

const labReportQuizActive = computed(() => {
  // v2 report bank paints ask_report upload + lab_report chips together (same
  // dual-action shape as core); do not suppress upload the way path-contract
  // v1 does while the quiz is open. v1 /chat behavior stays unchanged.
  if (isAgentV2.value) {
    return false
  }
  if (!pathContractEnabled.value || !reportAskActive.value) {
    return false
  }
  // Only suppress bubble upload／checkup while lab_report choose_option is active.
  const last = [...messages.value].reverse().find(m => m.role === 'assistant')
  const ra = last?.replyActions
  if (!isUsableReplyActions(ra)) {
    return false
  }
  return ra!.actions.some((action) => {
    if (action.type !== 'choose_option') {
      return false
    }
    const payload = chooseOptionPayload(action)
    return payload.kind === 'lab_report' || payload.gap_code === 'lab_report'
  })
})

const choiceOptions = computed((): GreetingOption[] => {
  if (goalSelectActive.value) {
    const last = messages.value.find(message => message.id === lastAssistantId.value)
    return resolveEffectiveGoalOptions({
      goalSelectActive: true,
      goalOptions: goalOptions.value,
      intake: intakeMessage.value,
      message: last,
      fallbackOptions: defaultConsultationGoalOptions(code => t(`homeGoals.${code}`))
    })
  }
  return intakeMessage.value?.options ?? []
})

const lastAssistantProfile = computed(() => {
  const message = intakeMessage.value
  if (!message || message.turnType !== 'profile' || !message.profileQuestion) {
    return null
  }
  return message.profileQuestion
})

const needsMultiConfirm = computed(() => {
  if (goalSelectActive.value) {
    return true
  }
  // profile enum (incl. lab_report / checkup / blood_test) = single-tap submit;
  // only multi_enum needs confirm (reply_actions v0.1).
  return lastAssistantProfile.value?.answer_type === 'multi_enum'
})

/** consultation_goals／ask_goals payload.min (default 1). */
const goalsMinSelected = computed(() => {
  const host = isAgentV2.value
    ? [...agentV2Messages.value].reverse().find(message => message.role === 'assistant')
    : intakeMessage.value
  if (!host) {
    return 1
  }
  const min = turnActionsFor(host).replyProjection?.chooseOption?.min
  return typeof min === 'number' && min >= 1 ? min : 1
})

const confirmDisabled = computed(() =>
  pending.value
  || selectedCodes.value.length === 0
  || (goalSelectActive.value && selectedCodes.value.length < goalsMinSelected.value)
)

const turnUiContext = computed((): ChatTurnUiContext => ({
  readonlyMode: readonly.value,
  escalated: escalated.value,
  pending: pending.value,
  goalSelectActive: goalSelectActive.value,
  reportAskActive: reportAskActive.value,
  hasReportAnalysis: journey.hasAnalysis,
  reportRetry: Boolean(reportRetryId.value),
  checkupLinkReady: checkupLinkUrl.value !== '',
  lastAssistantId: lastAssistantId.value,
  conversationPath: pathContractEnabled.value ? conversationPath.value : null,
  openProfileGaps: profileGaps.value,
  labReportQuizActive: labReportQuizActive.value,
  pathEntryPending: pathEntryPending.value
}))

function turnActionsFor(message: ChatMessage) {
  // Failed stream bubble: only the error tip + retry CTA (no goals／chips bleed).
  if (message.streamFailed) {
    return {
      choices: [],
      showConfirm: false,
      showUpload: false,
      showCheckup: false,
      showFullTest: false,
      showExpertBooking: false,
      showWantMoreTests: false,
      showRecommend: false,
      showSubmitReview: false,
      showViewRecommend: false,
      showRetry: true,
      vitalsFields: [] as VitalsField[],
      vitalsGapCode: null,
      vitalsStatus: null,
      vitalsHasStoredValue: false,
      vitalsStoredValue: null,
      confirmStatus: null,
      viewRecommendStatus: null,
      roundStatus: null,
      checkupUrlOverride: null,
      fullTestUrlOverride: null,
      fullTestLabelOverride: null,
      fullTestCopyOverride: null,
      fullTestMarkerCount: null,
      expertBookingPathOverride: null,
      expertBookingLabelOverride: null,
      fromReplyActions: false,
      exclusiveCodes: [] as string[],
      replyProjection: null
    }
  }
  return buildTurnActionsVisibility({
    message,
    ctx: turnUiContext.value,
    intake: intakeMessage.value,
    goalOptions: goalOptions.value,
    needsMultiConfirm: needsMultiConfirm.value,
    expertReviewStatus: journey.expertReviewStatus,
    flow: isStandardFlow.value ? 'standard' : undefined
  })
}

/**
 * Entry three-choice chips come only from core greeting.reply_actions path_switch
 * (candor-core #133). No local PATH_ENTRY_OPTIONS fallback.
 */
function pathEntryChoices(message?: ChatMessage): GreetingOption[] {
  if (!message) {
    return []
  }
  return localizePathSwitchChoices(message, turnActionsFor(message).choices)
}

function isPathSwitchChoice(option: GreetingOption): boolean {
  // Only the latest assistant path_switch counts — older guide CTAs must not
  // keep intercepting unrelated chips (e.g. code `b`) after A→B.
  const last = [...messages.value].reverse().find(message => message.role === 'assistant')
  if (!last) {
    return false
  }
  return isPathSwitchOptionCode(last.replyActions, option.code)
}

/** Lock path-rule guide CTAs after the user has already switched path (grey retain). */
function clearPathRuleGuideCtas(selectedPathCode?: string) {
  for (const message of journey.messages) {
    if (message.role !== 'assistant' || !detectPathRuleCopyKind(message.replyActions)) {
      continue
    }
    retainOrClearHostActions(message, {
      outcome: 'option_selected',
      selectedCodes: selectedPathCode ? [selectedPathCode] : []
    })
  }
}

/** @deprecated flow v2: assistant copy comes from core `content`. */
function applyPathRuleCopy(_message: ChatMessage | undefined) {
  // No-op — PR5+ 上限／引導文案由 conversation_copies 回傳。
}

function appendCoreAssistantTurn(turn: ConversationGreeting) {
  const msg = makeMessage(
    'assistant',
    turn.content,
    turn.message_id || crypto.randomUUID()
  )
  const ra = parseReplyActions(turn.reply_actions)
  if (ra) {
    msg.replyActions = ra
    applyReplyActionsInteraction(msg, ra)
  }
  journey.messages.push(msg)
  greyRetainUnstampedPriorAssistants(msg.id)
  return msg
}

function localizePathSwitchChoices(
  message: ChatMessage,
  choices: GreetingOption[]
): GreetingOption[] {
  return resolvePathSwitchChoiceLabels(
    message.replyActions,
    choices,
    key => t(key)
  )
}

function choicesFor(message: ChatMessage): GreetingOption[] {
  if (pathEntryPending.value && message.id === lastAssistantId.value) {
    return pathEntryChoices(message)
  }
  return localizePathSwitchChoices(message, turnActionsFor(message).choices)
}

/** Live multi-select uses journey.selectedCodes; historical uses hydrated option.status. */
function selectedCodesFor(message: ChatMessage): string[] {
  const actions = turnActionsFor(message)
  if (actions.roundStatus === 'historical') {
    const fromStatus = selectedCodesFromReplyActions(message.replyActions)
    if (fromStatus.length) {
      return fromStatus
    }
  }
  if (message.id === lastAssistantId.value) {
    return selectedCodes.value
  }
  return selectedCodesFromReplyActions(message.replyActions)
}

function showConfirmFor(message: ChatMessage) {
  // v2 has no path-entry A／B／C overlay — do not hide goals confirm on greeting
  // (pathEntryPending is true while conversationPath is null and no user turns yet).
  if (!isAgentV2.value
    && pathEntryPending.value
    && message.id === lastAssistantId.value) {
    return false
  }
  return turnActionsFor(message).showConfirm
}

function confirmStatusFor(message: ChatMessage) {
  return turnActionsFor(message).confirmStatus
}

function viewRecommendStatusFor(message: ChatMessage) {
  return turnActionsFor(message).viewRecommendStatus
}

function roundStatusFor(message: ChatMessage) {
  return turnActionsFor(message).roundStatus
}

function vitalsStatusFor(message: ChatMessage) {
  return turnActionsFor(message).vitalsStatus
}

function vitalsHasStoredValueFor(message: ChatMessage) {
  return turnActionsFor(message).vitalsHasStoredValue
}

function vitalsStoredValueFor(message: ChatMessage) {
  return turnActionsFor(message).vitalsStoredValue
}

/**
 * 409 stale_cta: refresh history so retained CTA statuses match the server.
 * Never leave the UI in a broken mid-submit state.
 */
async function handleStaleCta(err: unknown): Promise<boolean> {
  if (!isStaleCtaError(err)) {
    return false
  }
  const conversationId = journey.conversationId
  if (conversationId) {
    await hydrateConversationHistory(conversationId)
  }
  return true
}

/** Prefer grey-retain resolve; fall back to strip when the bubble has no RA. */
function retainOrClearHostActions(
  host: ChatMessage | undefined,
  resolution: {
    outcome: 'option_selected' | 'free_text'
    selectedCodes?: readonly string[]
    vitalsStored?: { value: number } | null
  }
) {
  if (!host) {
    return
  }
  if (host.replyActions && isUsableReplyActions(host.replyActions)) {
    resolveReplyActionsAsHistorical(host, resolution)
    return
  }
  clearChatMessageActions(host)
}

function isConsultationGoalOptions(
  options: GreetingOption[] | undefined,
  optionsKind?: string | null
) {
  return optionsKind === 'consultation_goals' && Array.isArray(options) && options.length >= 2
}

function showUploadCta(message: ChatMessage) {
  return turnActionsFor(message).showUpload
}

function showCheckupCta(message: ChatMessage) {
  return turnActionsFor(message).showCheckup
}

function showFullTestCta(message: ChatMessage) {
  return turnActionsFor(message).showFullTest
}

function showExpertBookingCta(message: ChatMessage) {
  // LY6: v2 ignores pathEntryPending gates — paint when RA has offer_expert_booking.
  if (isAgentV2.value) {
    if (message.id !== lastAssistantId.value) {
      return false
    }
    const ra = message.replyActions
    return Boolean(ra?.actions.some(action => isOfferExpertBookingAction(action)))
  }
  return turnActionsFor(message).showExpertBooking
}

function expertBookingLabelFor(message: ChatMessage) {
  return turnActionsFor(message).expertBookingLabelOverride
}

function expertBookingPathFor(message: ChatMessage) {
  return turnActionsFor(message).expertBookingPathOverride ?? '/expert-booking'
}

function fullTestUrlFor(message: ChatMessage) {
  return turnActionsFor(message).fullTestUrlOverride ?? ''
}

function fullTestLabelFor(message: ChatMessage) {
  return turnActionsFor(message).fullTestLabelOverride
}

function fullTestCopyFor(message: ChatMessage) {
  return turnActionsFor(message).fullTestCopyOverride
}

function fullTestMarkerCountFor(message: ChatMessage) {
  return turnActionsFor(message).fullTestMarkerCount
}

function showWantMoreTestsCta(message: ChatMessage) {
  return turnActionsFor(message).showWantMoreTests
}

function checkupUrlFor(message: ChatMessage) {
  const override = turnActionsFor(message).checkupUrlOverride
  return override || checkupLinkUrl.value
}

function vitalsFieldsFor(message: ChatMessage): VitalsField[] {
  return turnActionsFor(message).vitalsFields
}

function exclusiveCodesFor(message: ChatMessage): string[] {
  return turnActionsFor(message).exclusiveCodes
}

type CheckupOfferFields = {
  checkup_offer?: boolean
  checkup_suggest?: string | null
  individual_tests_url?: string | null
}

/**
 * Legacy checkup_offer flag no longer drives bubble CTA (#18–19 RA-only).
 * Still merges suggest copy into the bubble and caches checkup URL for dock / offer_checkup.
 */
function applyCheckupOffer(message: ChatMessage, fields: CheckupOfferFields) {
  if (!fields.checkup_offer) {
    return
  }
  // Do not set message.checkupOffer — bubble外連只認 reply_actions offer_checkup.
  const suggest = String(fields.checkup_suggest || '').trim()
  if (suggest) {
    const existing = messageText(message)
    if (!existing.includes(suggest)) {
      const next = existing ? `${existing}\n\n${suggest}` : suggest
      const file = message.parts.find(part => part.type === 'file')
      message.parts = [{ type: 'text', text: next }]
      if (file) {
        message.parts.push(file)
      }
    }
  }
  const url = String(fields.individual_tests_url || '').trim()
  if (url) {
    resolvedCheckupUrl.value = url
    checkupUrlLoaded.value = true
  } else if (!checkupUrlLoaded.value) {
    void loadCheckupLinkUrl()
  }
}

async function loadCheckupLinkUrl() {
  if (checkupUrlLoaded.value) {
    return
  }
  const fallback = String(config.public.individualTestsUrl || '').trim()
  try {
    const remote = await candor.getClientConfig()
    const fromApi = String(remote.individual_tests_url || '').trim()
    // Empty string from API is intentional (hide button); only fall back on fetch failure.
    resolvedCheckupUrl.value = fromApi
  } catch {
    resolvedCheckupUrl.value = fallback
  } finally {
    checkupUrlLoaded.value = true
  }
}

function applyPackageFromQuery() {
  const packageCode = queryPackageCode(route.query.package)
  if (packageCode) {
    journey.selectedPackageCode = packageCode
  }
}

function onReportResultsUpdated(results: HealthReportResult[]) {
  reportResults.value = results
}

function onReportDockCollapsed(value: boolean) {
  if (showEmptyReportBar.value) {
    return
  }
  journey.reportDockCollapsed = value
}

function makeMessage(role: ChatMessage['role'], text: string, id?: string, file?: string): ChatMessage {
  const parts: ChatMessage['parts'] = [{ type: 'text', text }]
  if (file) {
    parts.push({ type: 'file', name: file })
  }

  return {
    id: id ?? crypto.randomUUID(),
    role,
    parts
  }
}

function readAgentV2ConversationId(): string | null {
  if (!import.meta.client) {
    return null
  }
  return localStorage.getItem(AGENT_V2_CONVERSATION_STORAGE_KEY)
}

function writeAgentV2ConversationId(id: string | null) {
  if (!import.meta.client) {
    return
  }
  if (id) {
    localStorage.setItem(AGENT_V2_CONVERSATION_STORAGE_KEY, id)
  } else {
    localStorage.removeItem(AGENT_V2_CONVERSATION_STORAGE_KEY)
  }
}

function readAgentV2BoundReportMap(): Record<string, string> {
  if (!import.meta.client) {
    return {}
  }
  return parseAgentV2BoundReportMap(localStorage.getItem(AGENT_V2_BOUND_REPORT_STORAGE_KEY))
}

function writeAgentV2BoundReportMap(map: Record<string, string>) {
  if (!import.meta.client) {
    return
  }
  if (Object.keys(map).length === 0) {
    localStorage.removeItem(AGENT_V2_BOUND_REPORT_STORAGE_KEY)
    return
  }
  localStorage.setItem(AGENT_V2_BOUND_REPORT_STORAGE_KEY, JSON.stringify(map))
}

/** Restore client-side session bind for this conversation (not journey／latest). */
function syncAgentV2BoundReportFromStorage(conversationId: string | null) {
  agentV2BoundReportId.value = boundReportIdForConversation(
    readAgentV2BoundReportMap(),
    conversationId
  )
}

function bindAgentV2ReportIdToConversation(conversationId: string, reportId: string) {
  const trimmedReport = reportId.trim()
  const trimmedConversation = conversationId.trim()
  if (!trimmedReport || !trimmedConversation) {
    return
  }
  agentV2BoundReportId.value = trimmedReport
  writeAgentV2BoundReportMap(
    setBoundReportForConversation(readAgentV2BoundReportMap(), trimmedConversation, trimmedReport)
  )
}

function clearAgentV2BoundReportForConversation(conversationId: string | null) {
  if (conversationId) {
    writeAgentV2BoundReportMap(
      clearBoundReportForConversation(readAgentV2BoundReportMap(), conversationId)
    )
  }
  agentV2BoundReportId.value = null
}

function applyAgentV2Turn(turn: AgentV2TurnResult, opts: { appendUserText?: string } = {}) {
  agentV2ConversationId.value = turn.conversation_id
  writeAgentV2ConversationId(turn.conversation_id)
  syncAgentV2BoundReportFromStorage(turn.conversation_id)
  failedAgentV2Retry.value = null

  if (opts.appendUserText) {
    agentV2Messages.value.push(makeMessage('user', opts.appendUserText))
  }

  const replyActions = agentV2ActionsToReplyActions(turn.actions)
  const citations = extractAgentV2Citations(turn.actions)
  if (turn.reply.text) {
    const assistant = makeMessage('assistant', turn.reply.text)
    if (replyActions) {
      assistant.replyActions = replyActions
      applyReplyActionsInteraction(assistant, replyActions)
    }
    if (citations.length > 0) {
      assistant.agentV2Citations = citations
    }
    agentV2Messages.value.push(assistant)
  } else if (replyActions || citations.length > 0) {
    // Actions／citations without reply text: attach to the latest assistant bubble.
    const last = [...agentV2Messages.value].reverse().find(message => message.role === 'assistant')
    if (last) {
      if (replyActions) {
        last.replyActions = replyActions
        applyReplyActionsInteraction(last, replyActions)
      }
      if (citations.length > 0) {
        last.agentV2Citations = citations
      }
    }
  }
}

/**
 * LY5: project greeting／history actions onto ChatMessage bubbles.
 * Irice 17:04: GET hydrate = per-message actions only (no top-level pending).
 * Create may use bundle-level actions when greeting omits message.actions.
 */
function applyAgentV2Bundle(
  bundle: AgentV2ConversationBundle,
  opts: { useBundleActionsFallback?: boolean } = {}
) {
  agentV2ConversationId.value = bundle.conversation.id
  writeAgentV2ConversationId(bundle.conversation.id)
  syncAgentV2BoundReportFromStorage(bundle.conversation.id)
  failedAgentV2Retry.value = null

  const hydrated = hydrateAgentV2Messages(
    bundle.messages ?? [],
    opts.useBundleActionsFallback ? bundle.actions : null
  )
  agentV2Messages.value = hydrated.map((row) => {
    const message = makeMessage(row.role, row.text, row.id)
    if (row.replyActions) {
      message.replyActions = row.replyActions
      applyReplyActionsInteraction(message, row.replyActions)
    }
    if (row.citations.length > 0) {
      message.agentV2Citations = row.citations
    }
    return message
  })
}

function pushAgentV2FailedBubble(retry: {
  kind: 'message' | 'action'
  text?: string
  key?: string
}) {
  const failed = makeMessage('assistant', t('chat.streamError'))
  clearChatMessageActions(failed)
  failed.streamFailed = true
  agentV2Messages.value.push(failed)
  failedAgentV2Retry.value = {
    kind: retry.kind,
    text: retry.text,
    key: retry.key,
    assistantId: failed.id
  }
}

/**
 * LY1: confirm_report_date posts to `/api/v2/.../actions` only (v2 meta).
 * Profile／goals／upload writes land in LY2–LY3 — never create a v1 conversation here.
 */
async function postAgentV2ActionKey(
  key: string,
  displayLabel?: string,
  opts: { alreadyAppendedUser?: boolean } = {}
) {
  const conversationId = agentV2ConversationId.value
  if (!conversationId || pending.value) {
    return
  }
  if (displayLabel && !opts.alreadyAppendedUser) {
    agentV2Messages.value.push(makeMessage('user', displayLabel))
  }
  pending.value = true
  try {
    const turn = await agentV2Api.postAction(conversationId, key)
    applyAgentV2Turn(turn)
    await nextTick()
    scrollToLatest('smooth')
  } catch {
    pushAgentV2FailedBubble({ kind: 'action', key })
  } finally {
    pending.value = false
  }
}

async function bootAgentV2() {
  pending.value = true
  try {
    await auth.ensureSession()
    const stored = readAgentV2ConversationId()
    if (stored) {
      try {
        const bundle = await agentV2Api.getConversation(stored)
        // GET hydrate: per-message actions only (Irice 17:04).
        applyAgentV2Bundle(bundle)
        return
      } catch {
        clearAgentV2BoundReportForConversation(stored)
        writeAgentV2ConversationId(null)
      }
    }

    // Create: allow top-level actions when greeting message omits them (LC4+).
    // Fresh conversation starts unbound (do not copy journey.reportId).
    const created = await agentV2Api.createConversation()
    applyAgentV2Bundle(created, { useBundleActionsFallback: true })
  } catch {
    if (agentV2Messages.value.length === 0) {
      agentV2Messages.value.push(makeMessage('assistant', t('chat.conversationError')))
    }
  } finally {
    pending.value = false
  }
}

async function sendAgentV2Text(
  text: string,
  opts: {
    alreadyAppendedUser?: boolean
    ctaAnswer?: AgentV2CtaAnswer
    reportId?: string | null
  } = {}
) {
  if (!text || pending.value || !agentV2ConversationId.value) {
    return
  }
  const sendGeneration = agentV2SendGeneration
  pending.value = true
  const conversationId = agentV2ConversationId.value
  // Prefer explicit opts; else the conversation-scoped bind (never journey alone).
  const reportId = opts.reportId !== undefined
    ? opts.reportId
    : agentV2BoundReportId.value
  let liveId: string | null = null
  const isCurrentSend = () => sendGeneration === agentV2SendGeneration
  try {
    // LY6: optional SSE when NUXT_PUBLIC_AGENT_V2_STREAMING=1; else sync.
    const turn = await agentV2Api.sendMessageMaybeStream(
      conversationId,
      text,
      {
        onDelta: (chunk) => {
          if (!isCurrentSend()) {
            return
          }
          if (!liveId) {
            if (!opts.alreadyAppendedUser) {
              agentV2Messages.value.push(makeMessage('user', text))
              opts.alreadyAppendedUser = true
            }
            const live = makeMessage('assistant', chunk)
            liveId = live.id
            liveAssistantId.value = live.id
            agentV2Messages.value.push(live)
            return
          }
          const live = agentV2Messages.value.find(item => item.id === liveId)
          if (live) {
            const prev = messageText(live)
            setMessageText(live.id, prev + chunk)
          }
        },
        onReplace: (full) => {
          if (!isCurrentSend()) {
            return
          }
          if (!liveId) {
            if (!opts.alreadyAppendedUser) {
              agentV2Messages.value.push(makeMessage('user', text))
              opts.alreadyAppendedUser = true
            }
            const live = makeMessage('assistant', full)
            liveId = live.id
            liveAssistantId.value = live.id
            agentV2Messages.value.push(live)
            return
          }
          setMessageText(liveId, full)
        }
      },
      { ctaAnswer: opts.ctaAnswer, reportId }
    )
    if (!isCurrentSend()) {
      return
    }
    if (liveId) {
      // Drop the live bubble; applyAgentV2Turn will append the final assistant.
      const idx = agentV2Messages.value.findIndex(item => item.id === liveId)
      if (idx >= 0) {
        agentV2Messages.value.splice(idx, 1)
      }
      liveAssistantId.value = null
    }
    applyAgentV2Turn(turn, {
      appendUserText: opts.alreadyAppendedUser ? undefined : text
    })
    await nextTick()
    scrollToLatest('smooth')
  } catch {
    if (!isCurrentSend()) {
      return
    }
    liveAssistantId.value = null
    if (!opts.alreadyAppendedUser) {
      agentV2Messages.value.push(makeMessage('user', text))
    }
    pushAgentV2FailedBubble({ kind: 'message', text })
  } finally {
    // Only the active generation may clear pending — a superseded send must
    // not wipe the reset／boot pending flag or a newer in-flight turn.
    if (isCurrentSend()) {
      pending.value = false
      liveAssistantId.value = null
    }
  }
}

/** LY5: re-run failed v2 message／action from the error bubble「再試一次」. */
async function retryFailedAgentV2(message: ChatMessage) {
  if (!message.streamFailed || pending.value || readonly.value) {
    return
  }
  const retry = failedAgentV2Retry.value
  if (!retry || retry.assistantId !== message.id) {
    return
  }
  const idx = agentV2Messages.value.findIndex(item => item.id === message.id)
  if (idx >= 0) {
    agentV2Messages.value.splice(idx, 1)
  }
  failedAgentV2Retry.value = null

  if (retry.kind === 'message' && retry.text) {
    await sendAgentV2Text(retry.text, { alreadyAppendedUser: true })
    return
  }
  if (retry.kind === 'action' && retry.key) {
    await postAgentV2ActionKey(retry.key, undefined, { alreadyAppendedUser: true })
  }
}

async function resetAgentV2Conversation() {
  if (resetting.value) {
    return
  }
  // Dismiss／cancel must leave the open conversation untouched (no pending
  // flip, no id clear, no send-generation bump) so a follow-up message still
  // lands on the same transcript and can clear「正在整理回覆」.
  if (!window.confirm(t('chat.resetConfirm'))) {
    return
  }
  resetting.value = true
  // Invalidate any in-flight send／SSE before clearing local state.
  agentV2SendGeneration += 1
  pending.value = false
  liveAssistantId.value = null
  input.value = ''
  // Drop session bind with the old conversation so the new one does not
  // re-send a stale report_id (dock may still show journey.reportId).
  clearAgentV2BoundReportForConversation(agentV2ConversationId.value)
  writeAgentV2ConversationId(null)
  agentV2ConversationId.value = null
  agentV2Messages.value = []
  try {
    await bootAgentV2()
    // Keep the report dock (same as /chat reset does not wipe analysis).
    await restoreAgentV2ReportDock()
    await nextTick()
    scrollToLatest('auto')
  } finally {
    resetting.value = false
  }
}

/**
 * Show ReportDataDock on /chat/v2 the same way as /chat when a report exists.
 * Uses journey report fields + GET /health-reports／{id} only — never
 * ensureConversation / attachReport / stream (no v1 conversation writes).
 *
 * Dock-only: setting journey.hasAnalysis here must **not** suppress this
 * turn's ask_report upload CTA (buildTurnActionsVisibility trusts RA).
 * Session POST report_id still uses agentV2BoundReportId only.
 */
async function restoreAgentV2ReportDock() {
  if (readonly.value) {
    return
  }

  // Read report fields from localStorage snapshot only (same key as /chat).
  // Do not call ensureConversation — v2 must not create／stream v1 turns.
  journey.hydrate()

  let reportId = pickReadyHealthReportId(journey.reportId, [])
  if (!reportId) {
    try {
      const list = await candor.listHealthReports({ limit: 5, offset: 0 })
      reportId = pickReadyHealthReportId(null, list.reports ?? [])
    } catch {
      reportId = null
    }
  }
  if (!reportId) {
    return
  }

  try {
    const report = await candor.getHealthReport(reportId)
    rememberReport(report)

    if (report.status === 'ready' || report.status === 'needs_review') {
      // Report UI fields only — do not touch conversationId / messages /
      // agentV2BoundReportId (historical member report ≠ this-session bind).
      journey.reportId = reportId
      journey.hasAnalysis = true
      journey.reportDockOpen = true
      journey.reportDockCollapsed = true
      return
    }

    if (report.status === 'failed') {
      journey.reportId = reportId
      reportPollStatus.value = 'failed'
      reportRetryId.value = reportId
      return
    }

    journey.reportId = reportId
    reportInFlight.value = true
    reportPollStatus.value = report.status
    const terminal = await pollReport(reportId)
    reportInFlight.value = false
    if (terminal && (terminal.status === 'ready' || terminal.status === 'needs_review')) {
      rememberReport(terminal)
      journey.hasAnalysis = true
      journey.reportDockOpen = true
      journey.reportDockCollapsed = true
    } else if (terminal?.status === 'failed') {
      reportPollStatus.value = 'failed'
      reportRetryId.value = reportId
    }
  } catch {
    // keep dock closed when the read API fails
  }
}

function setMessageText(id: string, text: string) {
  const list = isAgentV2.value ? agentV2Messages.value : journey.messages
  const message = list.find(item => item.id === id)
  if (!message) {
    return
  }
  const file = message.parts.find(part => part.type === 'file')
  message.parts = [{ type: 'text', text }]
  if (file) {
    message.parts.push(file)
  }
  const isLive = id === liveAssistantId.value
  const isLatestAssistant = id === lastAssistantId.value
  if (isLive || isLatestAssistant) {
    scrollToLatestSoon(isLive ? 'auto' : 'smooth')
  }
}

function appendMessage(role: ChatMessage['role'], text: string, file?: string) {
  const message = makeMessage(role, text, undefined, file)
  if (isAgentV2.value) {
    agentV2Messages.value.push(message)
  } else {
    journey.messages.push(message)
  }
  return message
}

const lastAssistantId = computed(() => {
  const last = [...messages.value].reverse().find(message => message.role === 'assistant')
  return last?.id
})

function findIntakeMessage(list: ChatMessage[]): ChatMessage | undefined {
  return findIntakeAssistantMessage(list, {
    goalSelectActive: goalSelectActive.value,
    lastAssistantId: lastAssistantId.value
  })
}

const intakeMessage = computed(() => findIntakeMessage(messages.value))

const reportDockBar = computed(() =>
  reportDockBarVisibility({
    ctx: turnUiContext.value,
    profileQuestionActive: Boolean(lastAssistantProfile.value),
    reportInterpretSent: journey.reportInterpretSent,
    promptMode: showEmptyReportBar.value
  })
)

function assistantMarkState(message: ChatMessage): 'idle' | 'thinking' | 'speaking' {
  if (message.id !== liveAssistantId.value) {
    return 'idle'
  }
  return messageText(message).trim() === '' ? 'thinking' : 'speaking'
}

function isLiveEmptyAssistant(message: ChatMessage) {
  return message.role === 'assistant'
    && message.id === liveAssistantId.value
    && displayMessageText(message).trim() === ''
}

function isLiveStreamingAssistant(message: ChatMessage) {
  return message.role === 'assistant'
    && message.id === liveAssistantId.value
    && displayMessageText(message).trim() !== ''
}

const clarifyingGoalLabels = computed(() => {
  if (journey.clarifyingGoals.length > 0) {
    return journey.clarifyingGoals
  }
  return inferClarifyingGoalLabels(messages.value, goalOptions.value)
})

const goalClarificationPending = computed(() =>
  goalsClarificationOpen(messages.value, clarifyingGoalLabels.value)
)

function displayMessageText(message: ChatMessage) {
  const text = messageText(message)
  if (message.role === 'assistant' && goalClarificationPending.value) {
    return stripFinishedQuizGuide(text)
  }
  return text
}

function showViewRecommendCta(message: ChatMessage) {
  if (isAgentV2.value) {
    if (message.id !== lastAssistantId.value) {
      return false
    }
    const ra = message.replyActions
    return Boolean(
      ra?.actions.some(action =>
        action.type === 'offer_recommend'
        && offerRecommendPayload(action).mode === 'view_recommendations'
      )
    )
  }
  return turnActionsFor(message).showViewRecommend
}

/** Prefer backend offer_recommend.label (agent v2); v1 falls back to i18n. */
function viewRecommendLabelFor(message: ChatMessage): string | null {
  const ra = message.replyActions
  if (!ra) {
    return null
  }
  const action = ra.actions.find(item => item.type === 'offer_recommend')
  if (!action) {
    return null
  }
  const label = offerRecommendPayload(action).label?.trim()
  return label || null
}

function showRetryCta(message: ChatMessage) {
  // Stream follow-up failure (run15): keep bubble + retry tip. Report OCR retry
  // still uses the dock／status row; TurnActions showRetry is for streamFailed.
  return Boolean(message.streamFailed) || turnActionsFor(message).showRetry
}

function retryLabelFor(message: ChatMessage) {
  return message.streamFailed ? t('chat.streamRetry') : t('chat.reportRetry')
}

function onRetryCta(message: ChatMessage) {
  if (message.streamFailed) {
    if (isAgentV2.value) {
      void retryFailedAgentV2(message)
      return
    }
    void retryFailedStream(message)
    return
  }
  void retryReport()
}

function messageText(message: ChatMessage) {
  return message.parts.filter(part => part.type === 'text').map(part => part.text).join('\n')
}

function fileName(message: ChatMessage) {
  return message.parts.find(part => part.type === 'file')?.name
}

function scrollToLatest(behavior: ScrollBehavior = 'smooth') {
  const scroller = transcriptEl.value
  if (!scroller) {
    return
  }

  scroller.scrollTo({ top: scroller.scrollHeight, behavior })
}

let streamScrollFrame = 0
function scrollToLatestSoon(behavior: ScrollBehavior = 'smooth') {
  if (streamScrollFrame) {
    cancelAnimationFrame(streamScrollFrame)
  }
  streamScrollFrame = requestAnimationFrame(() => {
    streamScrollFrame = 0
    void nextTick().then(() => {
      requestAnimationFrame(() => {
        scrollToLatest(behavior)
      })
    })
  })
}

const lastAssistantTextLen = computed(() => {
  const id = lastAssistantId.value
  if (!id) {
    return 0
  }
  const message = messages.value.find(item => item.id === id)
  return message ? messageText(message).length : 0
})

watch(
  () => [
    messages.value.length,
    pending.value,
    reportInFlight.value,
    lastAssistantId.value,
    lastAssistantTextLen.value,
    liveAssistantId.value,
    journey.hasAnalysis,
    quizActive.value,
    goalSelectActive.value,
    profileGaps.value.length,
    selectedCodes.value.length
  ],
  () => {
    const behavior: ScrollBehavior = pending.value || liveAssistantId.value ? 'auto' : 'smooth'
    scrollToLatestSoon(behavior)
  },
  { flush: 'post' }
)

async function resetConversation() {
  if (readonly.value || resetting.value) {
    return
  }
  if (isAgentV2.value) {
    await resetAgentV2Conversation()
    return
  }
  if (!window.confirm(t('chat.resetConfirm'))) {
    return
  }

  resetting.value = true
  pollGeneration += 1
  pending.value = false
  reportInFlight.value = false
  reportPollStatus.value = null
  escalated.value = false
  input.value = ''
  pendingUserContent.value = null
  reportRetryId.value = null
  reportResults.value = []
  closeAttachMenu()
  closePhotoTray()
  journey.reportDockOpen = false
  journey.reportDockCollapsed = false
  journey.clearSession()

  try {
    await ensureConversation()
    await nextTick()
    scrollToLatest('auto')
  } catch {
    appendMessage('assistant', t('chat.conversationError'))
  } finally {
    resetting.value = false
  }
}

/**
 * Overwrite local path from core when the payload includes `path`.
 * Explicit null → store null (treat as A via resolveEntryPath); never POST null→a.
 * Missing key (pre-core #139) → leave local path unchanged.
 */
function applyServerConversationPath(
  payload: { path?: unknown } | null | undefined
) {
  if (!pathContractEnabled.value || !payload) {
    return
  }
  if (!Object.prototype.hasOwnProperty.call(payload, 'path')) {
    return
  }
  conversationPath.value = normalizeConversationPath(payload.path)
}

async function syncConversationPath(
  path: ConversationPath,
  reason: string,
  sourceMessageId?: string | null
): Promise<Awaited<ReturnType<typeof candor.setConversationPath>> | null> {
  const conversationId = journey.conversationId
  if (!conversationId) {
    return null
  }
  // On any error (incl. HTTP 400 path_switch_too_early): re-fetch so FE path／CTAs
  // match core. Do not keep the requested path locally when the POST is rejected.
  try {
    const ack = await candor.setConversationPath(conversationId, {
      path: toApiConversationPath(path),
      reason,
      ...(sourceMessageId ? { source_message_id: sourceMessageId } : {})
    })
    applyServerConversationPath(ack)
    return ack
  } catch (err) {
    if (await handleStaleCta(err)) {
      return null
    }
    await hydrateConversationHistory(conversationId)
    return null
  }
}

/**
 * Design B: when a newer assistant becomes the live turn, prior bubbles that still
 * hold usable RA but were never stamped historical must grey-retain — otherwise
 * non-latest without interaction meta drops CTAs until reload (run19 Path C
 * await_upload). Already-historical selected／disabled stamps are left alone.
 */
function greyRetainUnstampedPriorAssistants(keepCurrentId?: string | null) {
  for (const message of journey.messages) {
    if (message.role !== 'assistant' || message.id === keepCurrentId) {
      continue
    }
    if (!message.replyActions || !isUsableReplyActions(message.replyActions)) {
      continue
    }
    if (
      hasCtaInteractionMeta(message.replyActions)
      && message.replyActions.interaction?.round_status === 'historical'
    ) {
      continue
    }
    retainOrClearHostActions(message, { outcome: 'free_text' })
  }
}

function vitalGapField(gap: string): VitalsField | null {
  if (gap === 'age' || gap === 'age_years') {
    return 'age'
  }
  if (gap === 'height' || gap === 'height_cm') {
    return 'height'
  }
  if (gap === 'weight' || gap === 'weight_kg') {
    return 'weight'
  }
  return null
}

function askVitalsReplyActions(field: VitalsField): ReplyActions {
  return {
    schema_version: '0.1',
    source: 'path_contract_client',
    adaptor: 'fake',
    degraded: false,
    error: null,
    actions: [
      {
        type: 'ask_vitals',
        payload: { fields: [field], gap_code: field }
      }
    ]
  }
}

function messageHasRequiredBasicAsk(message: ChatMessage | undefined): boolean {
  if (!message) {
    return false
  }
  if (message.profileQuestion && isRequiredBasicGapCode(message.profileQuestion.gap_code)) {
    return true
  }
  const actions = message.replyActions
  if (!actions || !isUsableReplyActions(actions)) {
    return false
  }
  return actions.actions.some((action) => {
    if (action.type === 'ask_vitals') {
      return true
    }
    if (action.type !== 'choose_option') {
      return false
    }
    return isRequiredBasicGapCode(chooseOptionPayload(action).gap_code)
  })
}

function messageRequiredBasicGapCode(message: ChatMessage | undefined): string | null {
  if (!message) {
    return null
  }
  if (message.profileQuestion && isRequiredBasicGapCode(message.profileQuestion.gap_code)) {
    return message.profileQuestion.gap_code
  }
  const actions = message.replyActions
  if (!actions || !isUsableReplyActions(actions)) {
    return null
  }
  for (const action of actions.actions) {
    if (action.type === 'ask_vitals') {
      const vitals = askVitalsPayload(action)
      if (vitals.gap_code && isRequiredBasicGapCode(vitals.gap_code)) {
        return vitals.gap_code
      }
      const field = vitals.fields?.[0] ?? null
      if (field && isRequiredBasicGapCode(field)) {
        return field
      }
    }
    if (action.type === 'choose_option') {
      const gap = chooseOptionPayload(action).gap_code
      if (isRequiredBasicGapCode(gap)) {
        return gap ?? null
      }
    }
  }
  return null
}

/**
 * Host for the next basic question.
 * Decision-driven (gap_code + answer UI): host by code, never splice bank stems.
 * Legacy: prompt-text peel／includes (old messages without gap／answer method).
 */
function placeBasicQuestionBubble(input: {
  prompt: string
  gapCode: string | null | undefined
  decisionDriven: boolean
}): ChatMessage | null {
  const lastAssistant = [...journey.messages].reverse().find(m => m.role === 'assistant')
  if (!lastAssistant) {
    return null
  }
  const last = journey.messages[journey.messages.length - 1]
  const action = decideBasicQuestionHost({
    lastMessageRole: last?.role,
    lastAssistantText: messageText(lastAssistant),
    lastAssistantGapCode: messageRequiredBasicGapCode(lastAssistant),
    lastAssistantHasRequiredBasicAsk: messageHasRequiredBasicAsk(lastAssistant),
    nextGapCode: input.gapCode,
    nextPrompt: input.prompt,
    decisionDriven: input.decisionDriven
  })

  if (action.kind === 'reuse') {
    return lastAssistant
  }

  if (action.kind === 'peel_then_append') {
    setMessageText(lastAssistant.id, action.peeledText)
    if (lastAssistant.profileQuestion && isRequiredBasicGapCode(lastAssistant.profileQuestion.gap_code)) {
      lastAssistant.profileQuestion = null
      lastAssistant.turnType = 'message'
      lastAssistant.options = []
    }
    return appendMessage('assistant', action.appendText)
  }

  // append — after user turn on decision-driven path, drop stale required-ask meta
  // that was wrongly left on the pre-upload assistant bubble.
  if (
    input.decisionDriven
    && lastAssistant.profileQuestion
    && isRequiredBasicGapCode(lastAssistant.profileQuestion.gap_code)
  ) {
    lastAssistant.profileQuestion = null
    lastAssistant.turnType = 'message'
    lastAssistant.options = []
  }
  return appendMessage('assistant', action.text)
}

function paintLocalProfileQuestion(next: Extract<ProfileNext, { done: false }>) {
  const vitalField = vitalGapField(next.gap_code)
  const answerType = next.answer_type
  const decisionDriven = isDecisionDrivenIntakeAsk({
    gapCode: next.gap_code,
    answerType,
    hasAskVitals: Boolean(vitalField),
    vitalsField: vitalField,
    source: next as unknown as Record<string, unknown>
  })
  const host = placeBasicQuestionBubble({
    prompt: next.prompt || '',
    gapCode: next.gap_code,
    decisionDriven
  })
  if (!host) {
    return
  }
  // Int vitals keep ask_vitals. Clearing reply_actions here dropped the height card
  // after a direct upload (question text spliced onto the upload invite, no input).
  if (!next.options?.length && vitalField) {
    host.turnType = 'message'
    host.profileQuestion = null
    host.options = []
    host.replyActions = askVitalsReplyActions(vitalField)
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
  } else {
    host.turnType = 'profile'
    host.profileQuestion = {
      gap_code: next.gap_code,
      answer_type: answerType
    }
    host.options = next.options ?? []
    // Prefer reply_actions choose_option so chips render even when history／stream
    // left a covering offer_recommend／none column on the same bubble.
    if (next.options?.length) {
      host.replyActions = {
        schema_version: '0.1',
        source: 'path_contract_client',
        adaptor: 'fake',
        degraded: false,
        error: null,
        actions: [
          {
            type: 'choose_option',
            payload: {
              kind: 'profile',
              gap_code: next.gap_code,
              answer_type: answerType,
              mode: answerType === 'multi_enum' ? 'multi' : 'single',
              options: next.options,
              confirm: answerType === 'multi_enum'
            }
          }
        ]
      }
    } else {
      host.replyActions = undefined
    }
    activeQuestion.value = {
      done: false,
      gap_code: next.gap_code,
      prompt: next.prompt || '',
      answer_type: answerType,
      options: next.options ?? []
    }
    quizActive.value = true
    goalSelectActive.value = false
  }
  if (next.gap_code && !profileGaps.value.includes(next.gap_code)) {
    profileGaps.value = [...profileGaps.value, next.gap_code]
  }
  // Decision-driven: show model-written ask only — never splice bank stem.
  // Legacy: append bank prompt when missing from the host bubble.
  if (shouldWriteBankPromptToHost({
    decisionDriven,
    existingText: messageText(host),
    prompt: next.prompt || ''
  })) {
    const existing = messageText(host)
    setMessageText(host.id, existing ? `${existing}\n\n${next.prompt}` : next.prompt)
  }
}

async function selectConversationPath(
  path: ConversationPath,
  reason = 'entry',
  opts?: { entryOutcome?: 'option_selected' | 'free_text' }
) {
  if (!pathContractEnabled.value || pending.value || readonly.value) {
    return
  }

  // Entry: conversation already exists — POST …/path (not create). Disable chips in-flight.
  if (reason === 'entry') {
    pending.value = true
    conversationPath.value = path
    try {
      if (!journey.conversationId) {
        await ensureConversation()
      }
      const openingHost = [...journey.messages].reverse().find(message => message.role === 'assistant')
      const ack = await candor.setConversationPath(journey.conversationId!, {
        path: toApiConversationPath(path),
        reason: 'entry',
        source_message_id: openingHost?.id ?? null
      })
      applyServerConversationPath(ack)
      const normalized = normalizeConversationPath(ack.path) ?? path
      conversationPath.value = normalized
      if (ack.report_id) {
        journey.reportId = ack.report_id
      }
      // Design B v3: keep opening path_switch chips (selected／grey). Never strip them —
      // clearGreetingEntryPathSwitch used to drop A／C chips after settle (#73 regress).
      const entryResolution = resolveEntryPathSwitchResolution(
        toApiConversationPath(normalized),
        opts?.entryOutcome ?? 'option_selected'
      )
      if (openingHost) {
        retainOrClearHostActions(openingHost, entryResolution)
      }

      // Flow v2：選完路徑不再附加本地路徑專屬句；開場白保留 core greeting。
      if (normalized === 'C' && !journey.reportId) {
        goalSelectActive.value = false
        quizActive.value = false
        activeQuestion.value = null
        if (ack.flow_prompt) {
          appendCoreAssistantTurn(ack.flow_prompt)
        }
        return
      }

      // Entry A／B: option label already appended as a user turn — send it like a
      // typed message so core replies with bank reply_actions (B: goals). No GET next.
      if (normalized === 'A' || normalized === 'B') {
        quizActive.value = false
        activeQuestion.value = null
        const lastUser = [...journey.messages].reverse().find(message => message.role === 'user')
        if (lastUser) {
          pendingUserContent.value = messageText(lastUser)
          const streamed = await streamPending()
          if (streamed.ok) {
            // Re-stamp after stream in case a later step cleared RA (idempotent).
            if (openingHost && openingHost.id !== streamed.assistantId) {
              retainOrClearHostActions(openingHost, entryResolution)
            }
          } else {
            // Keep error bubble + retry tip (run15); do not restore prior host as latest.
            keepFailedFollowUpAssistant(journey.messages, streamed.assistantId, openingHost?.id)
          }
        }
      }
    } catch (err) {
      if (await handleStaleCta(err)) {
        return
      }
      conversationPath.value = null
      appendMessage('assistant', t('chat.conversationError'))
    } finally {
      pending.value = false
    }
    return
  }

  // Do not set local path before POST succeeds — a rejected guide_switch
  // (e.g. 422 path_switch_too_early) must leave FE on core's path.
  const guideHost = [...journey.messages].reverse().find(message => message.role === 'assistant')
  const pathAck = await syncConversationPath(path, reason, guideHost?.id)
  // Failed POST already re-fetched history (path／messages／CTAs). Do not apply
  // the requested path side-effects (clear CTAs、stream、open goals).
  if (!pathAck) {
    return
  }
  // Ack may omit `path` on older cores; fall back to the requested path.
  if (normalizeConversationPath(pathAck.path) == null) {
    conversationPath.value = path
  }
  if (reason === 'guide_switch') {
    clearPathRuleGuideCtas(toApiConversationPath(path))
  }
  // core #140：POST …/path A→B may return flow_prompt＋goals／next-ask RA — paint as-is.
  if (pathAck.flow_prompt) {
    appendCoreAssistantTurn(pathAck.flow_prompt)
  }

  if (path === 'C' && !journey.reportId) {
    // Trust path ack flow_prompt＋ask_report／path_switch (core #139／#140).
    goalSelectActive.value = false
    quizActive.value = false
    activeQuestion.value = null
    return
  }

  if (path === 'A') {
    goalSelectActive.value = false
    quizActive.value = false
    activeQuestion.value = null
    return
  }

  // Path B／C（已綁報告或 guide）：問卷只信 stream／flow_prompt reply_actions（core #140）。
  // guide_switch: never reopen goals from cached chips — goals may already be answered.
  if (shouldOpenGoalsFromCachedOptions({
    reason,
    goalOptionsCount: goalOptions.value.length
  })) {
    goalSelectActive.value = true
  } else {
    goalSelectActive.value = false
  }

  // A→B guide: if path ack flow_prompt already opened goals／quiz, stay on that RA.
  // Otherwise stream so consult continues; move／keep CTAs like path-C upload ack.
  if (reason === 'guide_switch' && path === 'B' && !quizActive.value && !goalSelectActive.value) {
    const flowHost = [...journey.messages].reverse().find(message => message.role === 'assistant')
    const lastUser = [...journey.messages].reverse().find(message => message.role === 'user')
    pendingUserContent.value = lastUser
      ? messageText(lastUser)
      : t('chat.pathSwitchToConsult')
    const streamed = await streamPending()
    if (streamed.ok) {
      if (flowHost && flowHost.id !== streamed.assistantId) {
        retainOrClearHostActions(flowHost, { outcome: 'free_text' })
      }
    } else {
      keepFailedFollowUpAssistant(journey.messages, streamed.assistantId, flowHost?.id)
    }
  }
}

function applyTurnLimitPayload(input: {
  prompt: string
  reply_actions?: ReplyActions | null
}) {
  const msg = appendMessage('assistant', input.prompt)
  const ra = parseReplyActions(input.reply_actions)
  if (ra) {
    msg.replyActions = ra
    applyReplyActionsInteraction(msg, ra)
  }
}

/** Dedupe concurrent create calls (double mount／連點) — core also reuses null-path entry. */
let ensureConversationInflight: Promise<string> | null = null

async function ensureConversation() {
  if (journey.conversationId) {
    return journey.conversationId
  }
  if (ensureConversationInflight) {
    return ensureConversationInflight
  }
  ensureConversationInflight = createConversationOnce().finally(() => {
    ensureConversationInflight = null
  })
  return ensureConversationInflight
}

async function createConversationOnce() {
  await auth.ensureSession()
  applyPackageFromQuery()
  const packageCode = selectedPackageCodeFromQuery.value
    ?? journey.selectedPackageCode
    ?? undefined
  // Path contract entry: omit path so core writes greeting + path_switch a／b／c.
  // Explicit path／report-bound create only when already known (e.g. report → C).
  const pathForCreate = conversationPath.value
  const reportId = journey.reportId?.trim() || undefined
  const created = await candor.createConversation({
    ...(packageCode ? { package_plan_code: packageCode } : {}),
    ...(pathForCreate ? { path: toApiConversationPath(pathForCreate) } : {}),
    ...(reportId ? { report_id: reportId } : {})
  })
  journey.conversationId = created.id
  if (created.package_plan) {
    selectedPackage.value = created.package_plan
    packageConfirmed.value = created.package_plan.confirmed
  }
  if (created.report_id) {
    journey.reportId = created.report_id
  }
  // Overwrite from create ack when `path` is present (null → entry pending; no invent B).
  applyServerConversationPath(created)
  if (pathContractEnabled.value && Object.prototype.hasOwnProperty.call(created, 'path')) {
    conversationPath.value = normalizeConversationPath(created.path)
  }
  postQuizGuided.value = false
  profileGaps.value = []
  reportResults.value = []
  journey.reportDockOpen = false
  journey.reportDockCollapsed = false
  goalOptions.value = created.greeting.options?.length
    ? created.greeting.options
    : (created.flow_prompt?.options ?? goalOptions.value)
  selectedCodes.value = [...(created.greeting.selected ?? [])]
  // Wait for 進站三選 before goal chips／quiz when path still null.
  goalSelectActive.value = !(pathContractEnabled.value && !isStandardFlow.value
    && conversationPath.value == null)
  quizActive.value = false
  activeQuestion.value = null

  if (journey.messages.length === 0) {
    const greeting = makeMessage(
      'assistant',
      created.greeting.content,
      created.greeting.message_id || 'greet'
    )
    const greetingRa = parseReplyActions(created.greeting.reply_actions)
    if (greetingRa) {
      greeting.replyActions = greetingRa
    }
    journey.messages.push(greeting)
    if (greetingRa) {
      applyReplyActionsInteraction(greeting, greetingRa)
    }
    // Create-with-report／path B opening may attach goals／lab RA on flow_prompt.
    if (created.flow_prompt) {
      appendCoreAssistantTurn(created.flow_prompt)
    }
  }

  // B／C basics come from greeting／flow_prompt／stream reply_actions — no GET next.

  return created.id
}

async function confirmPackage() {
  if (!journey.conversationId || !selectedPackage.value || packageConfirmed.value || pending.value) {
    return
  }
  pending.value = true
  try {
    const result = await candor.confirmConversationPackagePlan(journey.conversationId)
    selectedPackage.value = result.package_plan
    packageConfirmed.value = result.package_plan.confirmed
    appendMessage('assistant', t('chat.guideAfterPackageConfirm'))
  } catch {
    appendMessage('assistant', t('chat.streamError'))
  } finally {
    pending.value = false
  }
}

function guideAfterQuiz() {
  if (postQuizGuided.value) {
    return
  }
  if (profileGaps.value.length > 0 || goalClarificationPending.value) {
    return
  }
  const last = [...journey.messages].reverse().find(message => message.role === 'assistant')
  // Still collecting goal clarifications via turn actions — don't append「問答已完成」.
  if (last?.options?.length || (last && assistantStillAsking(messageText(last)))) {
    return
  }
  postQuizGuided.value = true
  // Report 必問：只在 usable ask_report（或 reportAskActive）時補上傳引導文案；
  // 不再靠 legacy upload_offer／checkupOffer。
  if (!journey.hasAnalysis && !reportAskActive.value && !hasAskReportAction(last?.replyActions)) {
    return
  }
  const text = journey.hasAnalysis
    ? t('chat.guideRecommendAfterQuiz')
    : t('chat.guideUploadAfterQuiz')
  if (last) {
    const existing = messageText(last)
    setMessageText(last.id, existing ? `${existing}\n\n${text}` : text)
    return
  }
  appendMessage('assistant', text)
}

/**
 * Prefer server history (with reply_actions) over local journey transcript after reload.
 * On 405/404/network errors keep local messages (already normalized on journey.hydrate).
 */
async function hydrateConversationHistory(conversationId: string) {
  if (!conversationId || readonly.value) {
    return
  }
  try {
    const payload = await candor.getConversationMessages(conversationId)
    const parsed = parseConversationMessagesResult(payload)
    // data.path when present overwrites FE (null → treat as A; never POST back).
    applyServerConversationPath(parsed)
    if (parsed.messages.length === 0) {
      return
    }
    const mapped = parsed.messages.map(historyMessageToChatMessage)
    // Keep local-only user turns (path-C entry／upload) until core persists them;
    // dedupe by id or trimmed text so dual-write never doubles bubbles.
    const merged = mergeServerHistoryWithLocalUserMessages(journey.messages, mapped)
    journey.messages.splice(0, journey.messages.length, ...merged)
    for (const message of merged) {
      applyPathRuleCopy(message)
    }

    // Latest assistant owns visible CTAs (no lift from older bank gaps).
    const lastAssistant = [...merged].reverse().find(m => m.role === 'assistant')
    if (lastAssistant?.replyActions && isUsableReplyActions(lastAssistant.replyActions)) {
      applyReplyActionsInteraction(lastAssistant, lastAssistant.replyActions)
      const override = turnActionsFor(lastAssistant).checkupUrlOverride
      if (override) {
        resolvedCheckupUrl.value = override
      }
    } else if (lastAssistant?.checkupOffer) {
      // Legacy checkup URL may arrive only via client-config; offer flag still paints CTA.
    }
    if (lastAssistant?.profileGaps?.length) {
      profileGaps.value = [...lastAssistant.profileGaps]
    }
  } catch {
    // History endpoint may not be deployed yet (405) — local journey is fallback.
  }
}

function applyReplyActionsInteraction(message: ChatMessage, replyActions: ReplyActions) {
  const visibility = buildTurnActionsVisibility({
    message: { ...message, replyActions },
    ctx: turnUiContext.value,
    intake: message,
    goalOptions: goalOptions.value,
    needsMultiConfirm: true,
    expertReviewStatus: journey.expertReviewStatus,
    flow: isStandardFlow.value ? 'standard' : undefined
  })
  const projection = visibility.replyProjection
  if (!projection) {
    // Intentional none / degraded: clear required-ask flags; no legacy CTAs.
    if (hasReplyActionsColumn(replyActions) && !isUsableReplyActions(replyActions)) {
      reportAskActive.value = false
    }
    return
  }

  // Report 必問（對齊 goal／core #100）：ask_report 或 choose_option.kind=lab_report。
  reportAskActive.value = hasReportRequiredAsk(replyActions)

  const choose = projection.chooseOption
  if (choose?.kind === 'consultation_goals' || projection.askGoal) {
    goalSelectActive.value = true
    const opts = visibility.choices.length ? visibility.choices : (choose?.options ?? [])
    if (opts.length) {
      // Prefer core labels; i18n fallback when label is missing or equals code.
      const localized = opts.map((option) => {
        if (option.label && option.label !== option.code) {
          return option
        }
        const key = `homeGoals.${option.code}`
        const translated = t(key)
        return {
          ...option,
          label: translated !== key ? translated : (option.label || option.code)
        }
      })
      goalOptions.value = localized
      message.options = localized
    }
    quizActive.value = false
    activeQuestion.value = null
    return
  }

  // kind=lab_report（core #100，同 ask_goal 模式）：必問、不進 gap host。
  // Enum chips 仍可帶 gap_code → POST /profile/answers（過渡／答案管道）。
  if (choose?.kind === 'lab_report') {
    goalSelectActive.value = false
    reportAskActive.value = true
    if (choose.gap_code && choose.options?.length) {
      const answerType = (choose.answer_type || 'enum') as ProfileAnswerType
      message.turnType = 'profile'
      message.profileQuestion = {
        gap_code: choose.gap_code,
        answer_type: answerType
      }
      message.options = choose.options
      activeQuestion.value = {
        done: false,
        gap_code: choose.gap_code,
        prompt: '',
        answer_type: answerType,
        options: choose.options
      }
      quizActive.value = true
      return
    }
    if (choose.options?.length) {
      message.options = choose.options
      message.turnType = 'message'
      message.profileQuestion = null
    }
    quizActive.value = false
    activeQuestion.value = null
    return
  }

  // Profile chips: decide by gap_code／gaps／kind (core may send kind:"sex",
  // not kind:"profile"). Transitional gap_code=lab_report → POST /profile/answers.
  const nonGapKind = Boolean(
    choose?.kind && NON_GAP_CHOOSE_OPTION_KINDS.has(String(choose.kind))
  )
  const profileGapCode = choose && !nonGapKind
    ? (choose.gap_code?.trim() || resolveAgentV2ProfileCtaGapCode(choose))
    : null
  if (choose && profileGapCode) {
    const answerType = (choose.answer_type || 'enum') as ProfileAnswerType
    message.turnType = 'profile'
    message.profileQuestion = {
      gap_code: profileGapCode,
      answer_type: answerType
    }
    message.options = choose.options ?? []
    activeQuestion.value = {
      done: false,
      gap_code: profileGapCode,
      prompt: '',
      answer_type: answerType,
      options: choose.options ?? []
    }
    quizActive.value = true
    goalSelectActive.value = false
    if (profileGapCode === 'lab_report') {
      reportAskActive.value = true
    }
    return
  }

  // LabFollowup dual chips (maps_to) — not a profile gap; click routes in onChoice.
  if (choose?.kind === 'lab_followup' && choose.options?.length) {
    message.options = choose.options
    message.turnType = 'message'
    message.profileQuestion = null
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
    reportAskActive.value = true
    if (!checkupUrlLoaded.value) {
      void loadCheckupLinkUrl()
    }
    return
  }

  if (choose?.kind === 'path_switch' && choose.options?.length) {
    message.options = visibility.choices.length ? visibility.choices : choose.options
    message.turnType = 'message'
    message.profileQuestion = null
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
    return
  }

  if (choose?.kind === 'continue_consultation'
    && (visibility.choices.length || choose.options?.length)) {
    message.options = visibility.choices.length ? visibility.choices : (choose.options ?? [])
    message.turnType = 'message'
    message.profileQuestion = null
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
    return
  }

  // Solo／primary continue_chat (e.g. offer_recommend + 繼續聊聊): same chip host
  // as continue_consultation. Companion continue_chat beside profile is merged into
  // visibility.choices by projectReplyActionsToCtas (run22).
  if (choose?.kind === 'continue_chat'
    && (visibility.choices.length || choose.options?.length)) {
    message.options = visibility.choices.length ? visibility.choices : (choose.options ?? [])
    message.turnType = 'message'
    message.profileQuestion = null
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
    return
  }

  // free／open_question_reply: chips from projection (may include companion
  // path_switch／continue_consultation). kind=free mode=single → single-tap.
  if ((choose?.kind === 'free' || choose?.kind === 'open_question_reply')
    && (visibility.choices.length || choose.options?.length)) {
    message.options = visibility.choices.length ? visibility.choices : (choose.options ?? [])
    message.turnType = 'message'
    message.profileQuestion = null
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
    return
  }

  // ask_vitals / offer_* only: clear legacy quiz / goal selection state.
  if (visibility.vitalsFields.length > 0 || visibility.fromReplyActions) {
    quizActive.value = false
    activeQuestion.value = null
    goalSelectActive.value = false
  }
}

function applyStreamMeta(assistantId: string, result: {
  message_id?: string
  options?: ChatMessage['options']
  options_kind?: string | null
  turn: { type: string }
  profile_question: ChatMessage['profileQuestion']
  profile_gaps: string[]
  upload_offer?: boolean
  checkup_offer?: boolean
  checkup_suggest?: string | null
  individual_tests_url?: string | null
  reply_actions?: ReplyActions | null
  path?: 'a' | 'b' | 'c' | 'A' | 'B' | 'C' | null
}): string {
  // SSE done.path when present overwrites FE (null → treat as A; never POST back).
  applyServerConversationPath(result)
  const message = journey.messages.find(item => item.id === assistantId)
  if (message) {
    const serverId = typeof result.message_id === 'string' ? result.message_id.trim() : ''
    if (serverId && message.id !== serverId) {
      message.id = serverId
    }
    message.options = result.options ?? []
    message.turnType = result.turn.type as ChatMessage['turnType']
    message.profileQuestion = result.profile_question ?? null
    message.profileGaps = result.profile_gaps
    // Keep existing usable RA when done omits／sends unusable actions (run19 flicker;
    // core may still be fixing empty done — FE must not drop actions it already has).
    if (result.reply_actions) {
      if (
        isUsableReplyActions(result.reply_actions)
        || !isUsableReplyActions(message.replyActions)
      ) {
        message.replyActions = result.reply_actions
      }
    }
    // Never dual-write legacy upload_offer / checkupOffer onto the bubble.
    // Cache checkup URL from stream meta when present (dock / offer_checkup).
    const url = String(result.individual_tests_url || '').trim()
    if (url) {
      resolvedCheckupUrl.value = url
      checkupUrlLoaded.value = true
    } else if (!hasReplyActionsColumn(message.replyActions)) {
      applyCheckupOffer(message, result)
    }
  }
  profileGaps.value = result.profile_gaps
  selectedCodes.value = []

  const effectiveRa = message?.replyActions
  const usableRa = isUsableReplyActions(effectiveRa)
  const raColumn = hasReplyActionsColumn(effectiveRa)

  if (message && raColumn && effectiveRa) {
    applyReplyActionsInteraction(message, effectiveRa)
    applyPathRuleCopy(message)
    if (usableRa) {
      const override = turnActionsFor(message).checkupUrlOverride
      if (override) {
        resolvedCheckupUrl.value = override
      }
    }
    return message.id
  }

  applyPathRuleCopy(message)

  if (result.turn.type === 'profile' && result.profile_question) {
    activeQuestion.value = {
      done: false,
      gap_code: result.profile_question.gap_code,
      prompt: '',
      answer_type: result.profile_question.answer_type as ProfileAnswerType,
      options: result.options ?? []
    }
    quizActive.value = true
    if (result.profile_question.gap_code === 'lab_report') {
      reportAskActive.value = true
    }
  } else {
    activeQuestion.value = null
    quizActive.value = false
    if (isConsultationGoalOptions(result.options, result.options_kind)) {
      goalSelectActive.value = true
      goalOptions.value = result.options ?? []
    }
  }

  return message?.id ?? assistantId
}

/** Re-run CTA projection after stream `pending` clears (matches hydrate path). */
function reapplyTurnActionsAfterStream(lookupId: string) {
  const message = journey.messages.find(item => item.id === lookupId)
  if (!message?.replyActions || !hasReplyActionsColumn(message.replyActions)) {
    return
  }
  applyReplyActionsInteraction(message, message.replyActions)
  applyPathRuleCopy(message)
  if (isUsableReplyActions(message.replyActions)) {
    const override = turnActionsFor(message).checkupUrlOverride
    if (override) {
      resolvedCheckupUrl.value = override
    }
  }
}

/**
 * After POST /profile/answers (or goals), advance via chat stream so the next
 * required-gap CTA comes from message.reply_actions (hybrid §6).
 *
 * Do **not** short-circuit with a local `next_question` bank bubble: that path
 * never attaches reply_actions, so usable choose_option / ask_vitals (AskVitalsCard)
 * never appear. Clicking those CTAs still POSTs /profile/answers.
 *
 * When core already banked an *open* gap CTA on history, re-hydrate and skip
 * the follow-up stream — an unconditional stream often returns only
 * offer_recommend and would cover ask_vitals / choose_option on the prior turn.
 *
 * Do **not** skip when `next_question.done` or when hydrate still shows an
 * already-answered choose_option (e.g. lab_report=none): core may leave the
 * bank turn unchanged while profile_gaps is empty — skipping would lock chips.
 */
async function continueAfterSavedAnswer(opts: {
  profileGaps: string[]
  nextQuestion?: ProfileNext | null
  pendingContent: string
  /**
   * Stream body intent for the echo follow-up. Set `after_answer` only after
   * POST /profile/answers (candor-core #134). Goals／other flows omit this.
   */
  streamIntent?: string | null
}) {
  profileGaps.value = opts.profileGaps
  const next = opts.nextQuestion
  if (next && !next.done && next.gap_code && !profileGaps.value.includes(next.gap_code)) {
    profileGaps.value = [...profileGaps.value, next.gap_code]
  }
  clearLastAssistantOptions()
  selectedCodes.value = []
  quizActive.value = false
  activeQuestion.value = null

  const conversationId = journey.conversationId
  if (conversationId) {
    await hydrateConversationHistory(conversationId)
  }
  // answers bank may omit the user turn when next was already done; restore optimistic bubble.
  restorePendingUserIfMissing(opts.pendingContent)
  if (next && !next.done) {
    paintLocalProfileQuestion(next)
    pending.value = false
    if (next.options?.length || next.answer_type === 'int' || next.answer_type === 'text') {
      return
    }
  }
  if (shouldSkipFollowUpStream({
    nextQuestionDone: next?.done === true,
    openProfileGaps: profileGaps.value,
    messages: journey.messages
  })) {
    pending.value = false
    return
  }

  pendingUserContent.value = opts.pendingContent
  // Do not overwrite interpret／other intents; only set when caller passes one.
  if (opts.streamIntent) {
    pendingIntent.value = opts.streamIntent
  }
  await streamPending()
}

/** Re-attach the just-sent user text if hydrate replaced the transcript without it. */
function restorePendingUserIfMissing(pendingContent: string) {
  const text = pendingContent.trim()
  if (!text) {
    return
  }
  const lastUser = [...journey.messages].reverse().find(message => message.role === 'user')
  if (lastUser && messageText(lastUser).trim() === text) {
    return
  }
  appendMessage('user', text)
}

/** Last failed stream payload so the error bubble can retry without inventing copy. */
const failedStreamRetry = ref<{
  content: string
  intent: string | null
  assistantId: string
} | null>(null)

/** LY5: last failed v2 message／action so the error bubble can「再試一次」. */
const failedAgentV2Retry = ref<{
  kind: 'message' | 'action'
  text?: string
  key?: string
  assistantId: string
} | null>(null)

async function streamPending(): Promise<{ ok: boolean, assistantId: string | null }> {
  const content = pendingUserContent.value
  const intent = pendingIntent.value
  pendingUserContent.value = null
  pendingIntent.value = null
  // Keep goalSelectActive until stream meta arrives — clearing it early flashes the
  // recommend CTA on the latest assistant bubble while the reply is still in flight.
  const wasSelectingGoals = goalSelectActive.value
  pending.value = true

  if (!content) {
    if (intent === 'interpret') {
      journey.reportInterpretSent = false
    }
    guideAfterQuiz()
    pending.value = false
    return { ok: true, assistantId: null }
  }

  if (wasSelectingGoals) {
    goalSelectActive.value = false
  }

  const assistantId = crypto.randomUUID()
  let streamMessageLookupId: string = assistantId
  let streamed = ''
  let liveCreated = false
  let ok = false

  /** Keep the thinking row (… animation) until the first token arrives. */
  const ensureLiveAssistant = () => {
    if (liveCreated) {
      return
    }
    liveCreated = true
    journey.messages.push(makeMessage('assistant', '', assistantId))
    liveAssistantId.value = assistantId
  }

  try {
    const conversationId = await ensureConversation()

    const result = await candor.streamMessage(conversationId, content, {
      onDelta: (chunk) => {
        ensureLiveAssistant()
        streamed += chunk
        setMessageText(assistantId, streamed)
      },
      onReplace: (text) => {
        // Smooth replace when done ≠ streamed: one setMessageText, skip no-op equals
        // so the bubble does not clear／flash the prior stream before swapping.
        if (text === streamed) {
          return
        }
        ensureLiveAssistant()
        streamed = text
        setMessageText(assistantId, streamed)
      }
    }, intent)

    // Empty / meta-only replies still need a host bubble for CTAs.
    ensureLiveAssistant()
    streamMessageLookupId = applyStreamMeta(assistantId, result)
    failedStreamRetry.value = null
    greyRetainUnstampedPriorAssistants(streamMessageLookupId)

    // Interpret 外連改吃 stream reply_actions offer_checkup（#20）；勿 FE 硬設 wantMoreTestsOffer.
    if (intent === 'interpret' && !checkupUrlLoaded.value) {
      void loadCheckupLinkUrl()
    }
    if (journey.hasAnalysis && reportResults.value.length > 0) {
      openReportDock({ expand: false })
    }
    guideAfterQuiz()
    // B／C next ask is only via stream／answers reply_actions — no GET …/questions/next.
    ok = true
  } catch {
    if (intent === 'interpret') {
      journey.reportInterpretSent = false
    }
    // Keep the assistant bubble with a retryable error tip (run15) — never invent
    // reply copy, and do not restore goalSelectActive onto this failure bubble.
    ensureLiveAssistant()
    setMessageText(assistantId, t('chat.streamError'))
    const failed = journey.messages.find(item => item.id === assistantId)
    if (failed) {
      clearChatMessageActions(failed)
      failed.streamFailed = true
    }
    failedStreamRetry.value = { content, intent, assistantId }
    streamMessageLookupId = assistantId
    ok = false
  } finally {
    pending.value = false
    liveAssistantId.value = null
    await nextTick()
    if (ok) {
      reapplyTurnActionsAfterStream(streamMessageLookupId)
    }
  }
  return { ok, assistantId: streamMessageLookupId }
}

/**
 * Re-run the failed follow-up stream from the error bubble's「再試一次」CTA.
 * Drops the failed bubble first; on success clears prior host CTAs like the
 * original success path.
 */
async function retryFailedStream(message: ChatMessage) {
  if (!message.streamFailed || pending.value || readonly.value || escalated.value) {
    return
  }
  const retry = failedStreamRetry.value
  if (!retry || retry.assistantId !== message.id || !retry.content) {
    return
  }
  const host = [...journey.messages].reverse().find(item =>
    item.role === 'assistant' && item.id !== message.id
  )
  const idx = journey.messages.findIndex(item => item.id === message.id)
  if (idx >= 0) {
    journey.messages.splice(idx, 1)
  }
  failedStreamRetry.value = null
  pendingUserContent.value = retry.content
  pendingIntent.value = retry.intent
  const streamed = await streamPending()
  if (streamed.ok && host && host.id !== streamed.assistantId) {
    retainOrClearHostActions(host, { outcome: 'free_text' })
  }
}

async function runProfileThenStream() {
  if (!pendingUserContent.value) {
    const lastUser = [...journey.messages].reverse().find(message => message.role === 'user')
    pendingUserContent.value = lastUser ? messageText(lastUser) : t('chat.streamStartFallback')
  }
  await streamPending()
}

/**
 * Irice 20:39: every v2 CTA answer is a normal send-message turn with
 * `{ content, cta_answer }` — never POST /profile/answers in mode=v2.
 */
async function submitAgentV2CtaAnswer(input: {
  content: string
  actionKey: string
  gapCode: string
  value: AgentV2CtaAnswer['value']
  host?: ChatMessage
  selectedCodes?: string[]
  vitalsStored?: { value: number } | null
}) {
  if (input.host) {
    retainOrClearHostActions(input.host, {
      outcome: 'option_selected',
      selectedCodes: input.selectedCodes,
      vitalsStored: input.vitalsStored ?? undefined
    })
  }
  selectedCodes.value = []
  goalSelectActive.value = false
  await sendAgentV2Text(input.content, {
    ctaAnswer: {
      action_key: input.actionKey,
      gap_code: input.gapCode,
      value: input.value
    }
  })
}

async function onVitalsSubmit(values: Partial<Record<VitalsField, number>>) {
  if (pending.value || readonly.value || escalated.value) {
    return
  }
  // Vitals card only paints on the latest bubble's own ask_vitals (no bank lift).
  const hostList = isAgentV2.value ? agentV2Messages.value : journey.messages
  const host = [...hostList].reverse().find(m => m.role === 'assistant')
  if (!host) {
    return
  }
  const actions = turnActionsFor(host)
  const fields = actions.vitalsFields
  if (!fields.length) {
    return
  }
  // One card / one field per confirm (sequential when fields.length > 1).
  const field = fields.find(f => values[f] != null) ?? fields[0]
  if (!field) {
    return
  }
  const n = values[field]
  if (n == null || !Number.isInteger(n)) {
    return
  }
  // User bubble: bare integer (unit stays on the card, not in payload).
  const display = String(n)
  const gapCode = vitalsGapCodeForField(field, fields, actions.vitalsGapCode)

  if (isAgentV2.value) {
    const vitalsAction = host.replyActions?.actions.find(action => action.type === 'ask_vitals')
    const vitalsPayload = vitalsAction ? askVitalsPayload(vitalsAction) : null
    const actionKey = String(vitalsPayload?.action_key || AGENT_V2_ASK_VITALS_KEY)
    await submitAgentV2CtaAnswer({
      content: display,
      actionKey,
      gapCode,
      value: n,
      host,
      vitalsStored: { value: n }
    })
    return
  }

  const remaining = fields.filter(f => f !== field)
  appendMessage('user', display)
  pending.value = true
  try {
    const conversationId = await ensureConversation()
    const result = await candor.submitProfileAnswer({
      gap_code: gapCode,
      value: n,
      conversation_id: conversationId,
      source_message_id: host.id
    })

    // Advance local multi-field queue, or lock ask_vitals when done (grey retain).
    if (host.replyActions) {
      if (remaining.length > 0) {
        host.replyActions = {
          ...host.replyActions,
          actions: host.replyActions.actions.map((action) => {
            if (action.type !== 'ask_vitals') {
              return action
            }
            const payload = (action.payload && typeof action.payload === 'object')
              ? { ...action.payload as Record<string, unknown> }
              : {}
            return {
              ...action,
              payload: {
                ...payload,
                fields: remaining,
                // After first field, subsequent posts use field id as gap_code.
                gap_code: null
              }
            }
          })
        }
      } else {
        resolveReplyActionsAsHistorical(host, {
          outcome: 'option_selected',
          vitalsStored: { value: n }
        })
      }
    }

    if (result.saved) {
      if (remaining.length > 0) {
        // Stay on this turn for the next vitals field; do not jump to stream yet.
        pending.value = false
        return
      }
      await continueAfterSavedAnswer({
        profileGaps: result.profile_gaps,
        nextQuestion: result.next_question,
        pendingContent: display,
        streamIntent: STREAM_INTENT_AFTER_ANSWER
      })
      return
    }
    appendMessage('assistant', result.prompt)
    pending.value = false
  } catch (err) {
    if (await handleStaleCta(err)) {
      pending.value = false
      return
    }
    appendMessage('assistant', t('chat.streamError'))
    pending.value = false
  }
}

async function sendText(text: string) {
  if (isAgentV2.value) {
    await sendAgentV2Text(text)
    return
  }

  const plan = planPathEntrySubmit({
    content: text,
    pending: pending.value,
    readonly: readonly.value,
    escalated: escalated.value,
    pathEntryPending: pathEntryPending.value
  })
  if (plan.type === 'ignore') {
    return
  }

  // 開場尚未選路徑：自由文字 ≡ 選路徑 A（core 未選路徑當 A）；CTA 全灰（free_text），非選中「我想聊聊」。
  if (plan.type === 'implicit_path_a') {
    appendMessage('user', plan.content)
    await selectConversationPath('A', 'entry', { entryOutcome: 'free_text' })
    return
  }

  // 自由文字不由本機進行中題指定 gap；在答哪一題由 core 分類（messages／stream）。
  const freeTextHost = [...journey.messages].reverse().find(message => message.role === 'assistant')
  appendMessage('user', plan.content)
  if (freeTextHost?.replyActions && isUsableReplyActions(freeTextHost.replyActions)) {
    retainOrClearHostActions(freeTextHost, { outcome: 'free_text' })
  }
  pendingUserContent.value = plan.content
  await streamPending()
}

function clearLastAssistantOptions() {
  const message = intakeMessage.value
  if (!message) {
    return
  }
  message.options = []
  message.profileQuestion = null
  message.turnType = 'message'
}

/**
 * LabFollowup FE continue CTA — stream core copy「繼續健康諮詢」so prepareTurn
 * sets continue_health_consultation same turn (spec 16 preferred path).
 */
function onContinueConsult() {
  if (pending.value || readonly.value || escalated.value) {
    return
  }
  const host = intakeMessage.value
  if (host) {
    retainOrClearHostActions(host, { outcome: 'option_selected' })
  }
  clearLastAssistantOptions()
  return sendText(t(CONTINUE_CONSULT_I18N_KEY))
}

/** Completion／fallback continue_consultation chip: same stream path as onContinueConsult. */
function submitContinueHealthConsultationLabel(label: string) {
  if (pending.value || readonly.value || escalated.value) {
    return
  }
  const host = intakeMessage.value
  if (host) {
    retainOrClearHostActions(host, {
      outcome: 'option_selected',
      selectedCodes: []
    })
  }
  clearLastAssistantOptions()
  return sendText(label)
}

/**
 * Soft continue_chat chip — stream the option label (core ships「繼續聊聊」／locale
 * label); grey-retain selected. Used beside profile ask (run22) and as primary
 * chip with offer_recommend (interpret／pre-completion).
 */
function submitContinueChatLabel(label: string, hostMessage?: ChatMessage) {
  if (pending.value || readonly.value || escalated.value) {
    return
  }
  const host = hostMessage ?? intakeMessage.value
  if (host) {
    retainOrClearHostActions(host, {
      outcome: 'option_selected',
      selectedCodes: ['continue_chat']
    })
  }
  clearLastAssistantOptions()
  quizActive.value = false
  activeQuestion.value = null
  return sendText(label)
}

function onChoice(option: GreetingOption, hostMessage?: ChatMessage) {
  if (pending.value) {
    return
  }

  if (isAgentV2.value) {
    // confirm_report_date → POST /api/v2/.../actions (design §7; no health_reports UPDATE).
    if (option.code === AGENT_V2_CONFIRM_REPORT_DATE_KEY
      || isConfirmReportDateAction({ key: option.code })) {
      void postAgentV2ActionKey(AGENT_V2_CONFIRM_REPORT_DATE_KEY, option.label)
      return
    }
    const host = hostMessage
      ?? [...agentV2Messages.value].reverse().find(message => message.role === 'assistant')
    const exclusive = host ? exclusiveCodesFor(host) : ['none', 'none_of_above']
    const projection = host ? turnActionsFor(host).replyProjection : null
    const multi = Boolean(
      projection?.askGoal
      || projection?.chooseOption?.kind === 'consultation_goals'
      || projection?.chooseOption?.mode === 'multi'
      || projection?.chooseOption?.confirm === true
    )
    if (multi) {
      if (exclusive.includes(option.code)) {
        selectedCodes.value = [option.code]
        return
      }
      const withoutNone = selectedCodes.value.filter(code => !exclusive.includes(code))
      selectedCodes.value = withoutNone.includes(option.code)
        ? withoutNone.filter(code => code !== option.code)
        : [...withoutNone, option.code]
      return
    }
    // Single-select profile chips (e.g. sex): send-message + cta_answer.
    // Decide by gap_code／gaps／kind — not kind==="profile" (core sends kind:"sex").
    const choose = projection?.chooseOption
    if (choose && isAgentV2ProfileCtaChooseOption(choose)) {
      const body = buildAgentV2ProfileChoiceCtaBody({
        actionKey: String(choose.action_key || AGENT_V2_CHOOSE_OPTION_KEY),
        payload: choose,
        option
      })
      if (body) {
        void submitAgentV2CtaAnswer({
          content: body.content,
          actionKey: body.cta_answer.action_key,
          gapCode: body.cta_answer.gap_code,
          value: body.cta_answer.value,
          host,
          selectedCodes: [option.code]
        })
        return
      }
    }
    // Unknown chip: echo as v2 user text (never v1 stream／ensureConversation).
    void sendAgentV2Text(option.label)
    return
  }

  // Path contract: 進站三選（reply_actions codes a／b／c 或 fallback A／B／C）
  if (pathEntryPending.value) {
    const entryPath = normalizeConversationPath(option.code)
    if (entryPath) {
      appendMessage('user', option.label)
      void selectConversationPath(entryPath, 'entry')
      return
    }
  }

  // Greeting still showing entry a／b／c（e.g. race after leftover report attach）:
  // treat as first path select, not A→B guide_switch.
  if (conversationPath.value == null || pathEntryPending.value) {
    const entryPath = normalizeConversationPath(option.code)
    if (entryPath && isPathSwitchChoice(option)) {
      appendMessage('user', option.label)
      void selectConversationPath(entryPath, 'entry')
      return
    }
  }

  if (isPathSwitchChoice(option)) {
    appendMessage('user', option.label)
    const code = option.code.trim().toLowerCase()
    if (code === 'a') {
      void selectConversationPath('A', 'guide_switch')
    } else if (code === 'b') {
      void selectConversationPath('B', 'guide_switch')
    }
    return
  }

  const intake = intakeMessage.value
  // Prefer the bubble that owned the click (offer_recommend + continue_chat has
  // no profile options → intake may miss it); fall back to intake for companions.
  const continueChatHost = hostMessage
    && isContinueChatOption(hostMessage.replyActions, option.code)
    ? hostMessage
    : (intake && isContinueChatOption(intake.replyActions, option.code) ? intake : undefined)
  if (intake && isContinueConsultationOption(intake.replyActions, option.code)) {
    return submitContinueHealthConsultationLabel(option.label)
  }
  // Soft「繼續聊聊」— stream label; never POST /profile/answers (run22 + offer_recommend).
  if (continueChatHost) {
    return submitContinueChatLabel(option.label, continueChatHost)
  }

  // LabFollowup maps_to: upload UI or checkup外連 — never POST /profile/answers (#22).
  const mapsTo = normalizeChooseOptionMapsTo(option.maps_to)
  if (mapsTo === 'ask_report') {
    clearLastAssistantOptions()
    openAttachMenu()
    return
  }
  if (mapsTo === 'offer_checkup') {
    clearLastAssistantOptions()
    const url = checkupLinkUrl.value
    if (url && import.meta.client) {
      window.open(url, '_blank', 'noopener,noreferrer')
    } else if (!checkupUrlLoaded.value) {
      void loadCheckupLinkUrl()
    }
    return
  }
  if (mapsTo === 'continue_consultation') {
    return submitContinueHealthConsultationLabel(option.label)
  }

  if (goalSelectActive.value || lastAssistantProfile.value?.answer_type === 'multi_enum') {
    const host = intakeMessage.value
    const noneCodes = host ? exclusiveCodesFor(host) : ['none', 'none_of_above']
    if (noneCodes.includes(option.code)) {
      selectedCodes.value = [option.code]
      return
    }
    const withoutNone = selectedCodes.value.filter(code => !noneCodes.includes(code))
    selectedCodes.value = withoutNone.includes(option.code)
      ? withoutNone.filter(code => code !== option.code)
      : [...withoutNone, option.code]
    return
  }

  if (lastAssistantProfile.value) {
    const profileCodes = new Set((intakeMessage.value?.options ?? []).map(item => item.code))
    if (profileCodes.has(option.code)) {
      return submitProfileChoice({ value: option.code, display: option.label })
    }
  }

  // Path A open_question_reply／free chips: stamp the tapped code as selected
  // (not free_text — that painted the chosen chip as disabled like peers; run19 6a).
  const choiceHost = intakeMessage.value
  if (choiceHost?.replyActions && isUsableReplyActions(choiceHost.replyActions)) {
    retainOrClearHostActions(choiceHost, {
      outcome: 'option_selected',
      selectedCodes: [option.code]
    })
  }
  clearLastAssistantOptions()
  appendMessage('user', option.label)
  pendingUserContent.value = option.label
  return streamPending()
}

async function confirmMultiSelection() {
  if (selectedCodes.value.length === 0 || pending.value) {
    return
  }
  if (goalSelectActive.value && selectedCodes.value.length < goalsMinSelected.value) {
    return
  }

  if (isAgentV2.value) {
    const host = [...agentV2Messages.value].reverse().find(message => message.role === 'assistant')
    const projection = host ? turnActionsFor(host).replyProjection : null
    const isGoals = Boolean(
      projection?.askGoal
      || projection?.chooseOption?.kind === 'consultation_goals'
      || goalSelectActive.value
    )
    const labels = (host ? choicesFor(host) : goalOptions.value)
      .filter(o => selectedCodes.value.includes(o.code))
      .map(o => o.label)
    const display = labels.join('、') || selectedCodes.value.join('、')
    const goalsSnapshot = [...selectedCodes.value]
    const choose = projection?.chooseOption
    const goalsGapPayload = choose
      ? { ...choose, kind: choose.kind || 'goals', gap_code: choose.gap_code || 'goals' }
      : { kind: 'goals', gap_code: 'goals' }
    const gapCode = isGoals
      ? String(resolveAgentV2ProfileCtaGapCode(goalsGapPayload) || 'goals')
      : String(resolveAgentV2ProfileCtaGapCode(choose) || 'profile')
    const actionKey = String(
      choose?.action_key
      || (isGoals ? AGENT_V2_ASK_GOALS_KEY : AGENT_V2_CHOOSE_OPTION_KEY)
    )
    await submitAgentV2CtaAnswer({
      content: display,
      actionKey,
      gapCode,
      value: goalsSnapshot,
      host,
      selectedCodes: goalsSnapshot
    })
    return
  }

  if (goalSelectActive.value) {
    if (selectedCodes.value.length < goalsMinSelected.value) {
      appendMessage('assistant', t('chat.goalsNeedTwo'))
      return
    }
    const labels = goalOptions.value
      .filter(o => selectedCodes.value.includes(o.code))
      .map(o => o.label)
    appendMessage('user', labels.join('、'))
    pending.value = true
    const goalsHost = [...journey.messages].reverse().find(message => message.role === 'assistant')
    const goalsSnapshot = [...selectedCodes.value]
    try {
      const conversationId = await ensureConversation()
      const result = await candor.setConversationGoals(conversationId, {
        goals: goalsSnapshot,
        source_message_id: goalsHost?.id ?? null
      })
      if (!result.saved) {
        appendMessage('assistant', result.prompt || t('chat.streamError'))
        if (result.options) {
          goalOptions.value = result.options
        }
        if (result.options_kind === 'consultation_goals' || result.options?.length) {
          goalSelectActive.value = true
        }
        const last = [...journey.messages].reverse().find(message => message.role === 'assistant')
        if (last) {
          applyCheckupOffer(last, result)
        }
        pending.value = false
        return
      }
      journey.clarifyingGoals = labels
      selectedCodes.value = []
      // Clear after pending is already true so recommend CTA does not flash.
      goalSelectActive.value = false
      if (goalsHost) {
        retainOrClearHostActions(goalsHost, {
          outcome: 'option_selected',
          selectedCodes: goalsSnapshot
        })
      }
      const nextAfterGoals = result.next_question
      const gapsAfterGoals = nextAfterGoals && !nextAfterGoals.done && nextAfterGoals.gap_code
        ? [nextAfterGoals.gap_code]
        : []
      await continueAfterSavedAnswer({
        profileGaps: gapsAfterGoals,
        nextQuestion: nextAfterGoals ?? { done: true },
        pendingContent: labels.join('、')
      })
    } catch (err) {
      if (await handleStaleCta(err)) {
        pending.value = false
        return
      }
      appendMessage('assistant', t('chat.streamError'))
      pending.value = false
    }
    return
  }

  if (lastAssistantProfile.value) {
    const labels = choiceOptions.value
      .filter(o => selectedCodes.value.includes(o.code))
      .map(o => o.label)
    return submitProfileChoice({
      value: selectedCodes.value,
      display: labels.join('、')
    })
  }
}

async function submitProfileChoice(payload: {
  value?: string | number | boolean | string[] | null
  raw_text?: string | null
  display: string
}) {
  const profile = lastAssistantProfile.value
  if (!profile) {
    return
  }

  appendMessage('user', payload.display)
  pending.value = true
  const profileHost = [...journey.messages].reverse().find(message => message.role === 'assistant')
  const selectedSnapshot = Array.isArray(payload.value)
    ? payload.value.filter((code): code is string => typeof code === 'string')
    : (typeof payload.value === 'string' ? [payload.value] : [])

  try {
    const conversationId = await ensureConversation()
    const result = await candor.submitProfileAnswer({
      gap_code: profile.gap_code,
      value: payload.value,
      raw_text: payload.raw_text,
      conversation_id: conversationId,
      source_message_id: profileHost?.id ?? null
    })

    if (!result.saved) {
      if ('turn_limit' in result && result.turn_limit === true) {
        applyTurnLimitPayload({
          prompt: result.prompt,
          reply_actions: result.reply_actions
        })
        pending.value = false
        return
      }
      const clarification = result as ProfileAnswerNeedsClarification
      appendMessage('assistant', clarification.prompt)
      if (clarification.options) {
        const last = [...journey.messages].reverse().find(message => message.role === 'assistant')
        if (last) {
          last.options = clarification.options
          last.turnType = 'profile'
          last.profileQuestion = {
            gap_code: profile.gap_code,
            answer_type: profile.answer_type
          }
          applyCheckupOffer(last, clarification)
        }
      } else {
        const last = [...journey.messages].reverse().find(message => message.role === 'assistant')
        if (last) {
          applyCheckupOffer(last, clarification)
        }
      }
      pending.value = false
      return
    }

    if (profileHost) {
      retainOrClearHostActions(profileHost, {
        outcome: selectedSnapshot.length || payload.raw_text
          ? (selectedSnapshot.length ? 'option_selected' : 'free_text')
          : 'option_selected',
        selectedCodes: selectedSnapshot
      })
    }

    await continueAfterSavedAnswer({
      profileGaps: result.profile_gaps,
      nextQuestion: result.next_question,
      pendingContent: payload.display,
      streamIntent: STREAM_INTENT_AFTER_ANSWER
    })
  } catch (err) {
    if (await handleStaleCta(err)) {
      pending.value = false
      return
    }
    appendMessage('assistant', t('chat.streamError'))
    pending.value = false
  }
}

function requireMemberForUpload(): boolean {
  if (!canOfferUpload.value) {
    return false
  }
  if (!auth.isMember) {
    void navigateTo(
      `${localePath('/login')}?redirect=${encodeURIComponent(route.fullPath)}&mode=login`
    )
    return false
  }
  return true
}

function closeAttachMenu() {
  attachMenuOpen.value = false
}

function openAttachMenu() {
  if (!requireMemberForUpload()) {
    return
  }
  attachMenuOpen.value = true
}

function toggleAttachMenu() {
  if (!canOfferUpload.value) {
    return
  }
  if (attachMenuOpen.value) {
    closeAttachMenu()
    return
  }
  openAttachMenu()
}

function pickPdf() {
  closeAttachMenu()
  if (!requireMemberForUpload()) {
    return
  }
  pdfInput.value?.click()
}

function pickImagesFromMenu() {
  closeAttachMenu()
  openPhotoTray()
}

function openPhotoTray() {
  if (!requireMemberForUpload()) {
    return
  }
  photoTrayOpen.value = true
  photoTrayError.value = ''
}

function onDocumentPointerDown(event: PointerEvent) {
  if (!attachMenuOpen.value) {
    return
  }
  const root = attachMenuRoot.value
  const target = event.target
  if (!(target instanceof Node) || !root?.contains(target)) {
    closeAttachMenu()
  }
}

onMounted(() => {
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
})

onUnmounted(() => {
  document.removeEventListener('pointerdown', onDocumentPointerDown, true)
})

function revokePhotoPreview(url: string) {
  if (url.startsWith('blob:')) {
    URL.revokeObjectURL(url)
  }
}

function closePhotoTray() {
  for (const entry of photoTrayEntries.value) {
    revokePhotoPreview(entry.previewUrl)
  }
  photoTrayEntries.value = []
  photoTrayOpen.value = false
  photoTrayBusy.value = false
  photoTrayError.value = ''
}

function pickCamera() {
  if (photoTrayBusy.value || photoTrayEntries.value.length >= REPORT_IMAGE_MAX_COUNT) {
    photoTrayError.value = t('chat.photoTrayFull')
    return
  }
  cameraInput.value?.click()
}

function pickGallery() {
  if (photoTrayBusy.value || photoTrayEntries.value.length >= REPORT_IMAGE_MAX_COUNT) {
    photoTrayError.value = t('chat.photoTrayFull')
    return
  }
  galleryInput.value?.click()
}

function removePhotoTrayItem(id: string) {
  const entry = photoTrayEntries.value.find(item => item.id === id)
  if (entry) {
    revokePhotoPreview(entry.previewUrl)
  }
  photoTrayEntries.value = photoTrayEntries.value.filter(item => item.id !== id)
}

async function appendPhotoFiles(files: File[]) {
  if (files.length === 0) {
    return
  }
  const remaining = REPORT_IMAGE_MAX_COUNT - photoTrayEntries.value.length
  if (remaining <= 0) {
    photoTrayError.value = t('chat.photoTrayFull')
    return
  }

  let trimmed = false
  const selected = files.slice(0, remaining)
  if (files.length > remaining) {
    trimmed = true
  }

  let decodeFailed = false
  const accepted: PhotoTrayEntry[] = []
  for (const file of selected) {
    const loaded = await tryLoadImageFile(file)
    if (!loaded) {
      decodeFailed = true
      continue
    }
    accepted.push({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      previewUrl: URL.createObjectURL(loaded),
      name: loaded.name || 'photo.jpg',
      file: loaded
    })
  }

  if (accepted.length > 0) {
    photoTrayEntries.value = [...photoTrayEntries.value, ...accepted]
  }

  if (decodeFailed) {
    photoTrayError.value = t('chat.photoTrayDecodeFailed')
  } else if (trimmed) {
    photoTrayError.value = t('chat.photoTrayTrimmed', { n: accepted.length })
  } else {
    photoTrayError.value = ''
  }
}

async function onCameraFile(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) {
    return
  }
  await appendPhotoFiles([file])
}

async function onGalleryFiles(event: Event) {
  const target = event.target as HTMLInputElement
  const list = target.files ? Array.from(target.files) : []
  target.value = ''
  await appendPhotoFiles(list)
}

async function confirmPhotoTray() {
  if (photoTrayBusy.value || reportInFlight.value) {
    return
  }
  if (photoTrayEntries.value.length === 0) {
    photoTrayError.value = t('chat.photoTrayNeedOne')
    return
  }

  photoTrayBusy.value = true
  photoTrayError.value = ''

  let compressed: File[]
  try {
    compressed = await compressReportImages(photoTrayEntries.value.map(entry => entry.file))
  } catch (error) {
    photoTrayBusy.value = false
    if (error instanceof CompressReportImagesError && error.code === 'still_too_large') {
      photoTrayError.value = t('chat.photoTrayTooLarge')
      return
    }
    if (error instanceof CompressReportImagesError && error.code === 'decode_failed') {
      photoTrayError.value = t('chat.photoTrayDecodeFailed')
      return
    }
    photoTrayError.value = t('chat.streamError')
    return
  }

  const count = compressed.length
  closePhotoTray()
  appendMessage('user', t('chat.uploadedPhotos', { n: count }))
  reportInFlight.value = true
  reportPollStatus.value = 'uploaded'
  reportRetryId.value = null

  try {
    // v2: upload via v1 HealthReport API only — no ensureConversation／attachReport.
    if (!isAgentV2.value) {
      await ensureConversation()
    }
    const uploaded = await candor.uploadHealthReportFiles(compressed)
    journey.reportId = uploaded.id
    reportPollStatus.value = uploaded.status || 'uploaded'
    // Path → C comes from attachReport ack in bindAndInterpret (no early POST …/path).

    const report = await pollReport(uploaded.id)
    if (!report) {
      return
    }

    reportInFlight.value = false
    await handleReportTerminal(report)
  } catch {
    reportPollStatus.value = 'failed'
    if (journey.reportId) {
      reportRetryId.value = journey.reportId
    }
    appendMessage('assistant', t('chat.streamError')).notice = true
  } finally {
    reportInFlight.value = false
  }
}

function openReportDock(opts?: { expand?: boolean }) {
  journey.reportDockOpen = true
  if (opts?.expand !== false) {
    journey.reportDockCollapsed = false
  }
}

function rememberReport(report: HealthReport) {
  if (Array.isArray(report.results) && report.results.length > 0) {
    reportResults.value = report.results
  }
}

function sleep(ms: number) {
  return new Promise(resolve => setTimeout(resolve, ms))
}

async function waitWhileChatPending() {
  while (pending.value) {
    await sleep(100)
  }
}

async function pollReport(reportId: string) {
  const generation = ++pollGeneration

  while (generation === pollGeneration) {
    let report: HealthReport
    try {
      report = await candor.getHealthReport(reportId)
    } catch {
      await sleep(POLL_INTERVAL_MS)
      continue
    }

    if (generation !== pollGeneration) {
      return null
    }

    rememberReport(report)
    reportPollStatus.value = report.status

    if (report.status === 'ready' || report.status === 'needs_review' || report.status === 'failed') {
      return report
    }

    await sleep(POLL_INTERVAL_MS)
  }

  return null
}

async function streamReportUploadedAck(): Promise<{ ok: boolean, assistantId: string | null }> {
  const text = t('chat.reportUploadedAck')
  appendMessage('user', text)
  pendingUserContent.value = text
  pendingIntent.value = null
  return streamPending()
}

/**
 * LY2: after member upload via v1 HealthReport API, open the shared dock and
 * bind report_id on this v2 conversation (core meta.report_id via POST …/messages).
 * Never attachReport / ensureConversation / v1 stream.
 * Keep sending report_id on later messages in this conversation; core also
 * persists the bind — a fresh conversation must not reuse this id.
 */
async function bindAgentV2Report(reportId: string) {
  journey.reportId = reportId
  journey.hasAnalysis = true
  reportAskActive.value = false
  journey.reportInterpretSent = false
  reportRetryId.value = null
  reportPollStatus.value = null
  openReportDock()

  if (!reportResults.value.length) {
    try {
      const fresh = await candor.getHealthReport(reportId)
      rememberReport(fresh)
    } catch {
      // dock may stay empty until reopen
    }
  }

  const conversationId = agentV2ConversationId.value
  if (conversationId) {
    bindAgentV2ReportIdToConversation(conversationId, reportId)
  }

  // Tell the v2 loop a report is ready (POST …/messages includes report_id).
  const ack = t('chat.reportUploadedAck')
  await sendAgentV2Text(ack, { reportId })
}

async function bindAndInterpret(reportId: string) {
  if (isAgentV2.value) {
    await bindAgentV2Report(reportId)
    return
  }

  const conversationId = await ensureConversation()
  let attached = false
  let attachAck: Awaited<ReturnType<typeof candor.attachReport>> | null = null
  for (let attempt = 0; attempt < 8 && !attached; attempt++) {
    try {
      attachAck = await candor.attachReport(conversationId, reportId)
      attached = true
    } catch (error) {
      if (error instanceof CandorApiError && error.errorCode === 'report_not_ready') {
        reportInFlight.value = true
        reportPollStatus.value = 'extracting'
        await sleep(POLL_INTERVAL_MS)
        continue
      }
      if (error instanceof CandorApiError && error.errorCode === 'report_profile_mismatch') {
        journey.reportId = null
        journey.hasAnalysis = false
        try {
          await candor.detachReport(conversationId)
        } catch {
          // already unbound or never attached
        }
        appendMessage('assistant', t('chat.reportSkippedMismatch')).notice = true
        return
      }
      throw error
    }
  }
  if (!attached) {
    reportInFlight.value = false
    reportPollStatus.value = 'failed'
    reportRetryId.value = reportId
    return
  }

  if (!reportResults.value.length) {
    try {
      const fresh = await candor.getHealthReport(reportId)
      rememberReport(fresh)
    } catch {
      // table may stay empty until reopen
    }
  }

  journey.reportId = reportId
  journey.hasAnalysis = true
  reportAskActive.value = false
  journey.reportInterpretSent = false
  reportRetryId.value = null
  reportPollStatus.value = null
  openReportDock()

  // Core attachReport already promotes path to C — sync from ack; no POST …/path.
  if (pathContractEnabled.value) {
    if (attachAck && Object.prototype.hasOwnProperty.call(attachAck, 'path')) {
      applyServerConversationPath(attachAck)
    } else {
      conversationPath.value = pathAfterReportUpload(conversationPath.value)
    }
  }

  // Paint flow_prompt＋reply_actions (goals／lab_followup 三鈕等) before the ack stream.
  const flowHost = attachAck?.flow_prompt
    ? appendCoreAssistantTurn(attachAck.flow_prompt)
    : null

  // Irice 21:50：保留自動送「我的報告已上傳」；成功則 CTA 搬到新助理則、清掉 flow 舊鈕。
  const ack = await streamReportUploadedAck()
  if (ack.ok) {
    if (flowHost) {
      retainOrClearHostActions(flowHost, { outcome: 'free_text' })
    }
    return
  }
  // Stream 失敗：保留 error 泡泡＋再試一次（run15）；不把 flow_prompt 當最新覆寫掉錯誤提示。
  keepFailedFollowUpAssistant(journey.messages, ack.assistantId, flowHost?.id)
}

async function askInterpret() {
  // Mirrors reportDockBarVisibility.explainHighlightsDisabled (+ hasAnalysis).
  if (
    !journey.hasAnalysis
    || pending.value
    || readonly.value
    || escalated.value
    || Boolean(reportRetryId.value)
    || Boolean(lastAssistantProfile.value)
  ) {
    return
  }
  // Irice 2026-11-09：goals 空／缺 →「請根據這份報告說明重點」；有 goals 維持原句。
  // Source: journey.clarifyingGoals（chip／自由文字選完改善方向後寫入）.
  const interpret = t(resolveAskInterpretI18nKey(journey.clarifyingGoals))
  journey.reportInterpretSent = true
  if (isAgentV2.value) {
    // Spec 35: dock「請助理說明重點」→ POST …/actions explain_highlights (not free-text).
    await postAgentV2ActionKey(AGENT_V2_EXPLAIN_HIGHLIGHTS_KEY, interpret)
    return
  }
  appendMessage('user', interpret)
  pendingUserContent.value = interpret
  pendingIntent.value = 'interpret'
  await runProfileThenStream()
}

async function handleReportTerminal(report: HealthReport) {
  if (report.status === 'ready' || report.status === 'needs_review') {
    await waitWhileChatPending()
    await bindAndInterpret(report.id)
    return
  }

  if (report.status === 'failed') {
    reportPollStatus.value = 'failed'
    reportRetryId.value = report.id
  }
}

async function onFile(event: Event) {
  const target = event.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file || !canUpload.value) {
    return
  }

  appendMessage('user', t('chat.uploaded', { name: file.name }))
  reportInFlight.value = true
  reportPollStatus.value = 'uploaded'
  reportRetryId.value = null

  try {
    // v2: upload via v1 HealthReport API only — no ensureConversation／attachReport.
    if (!isAgentV2.value) {
      await ensureConversation()
    }
    const uploaded = await candor.uploadHealthReport(file)
    journey.reportId = uploaded.id
    reportPollStatus.value = uploaded.status || 'uploaded'
    // Path → C comes from attachReport ack in bindAndInterpret (no early POST …/path).

    const report = await pollReport(uploaded.id)
    if (!report) {
      return
    }

    reportInFlight.value = false
    await handleReportTerminal(report)
  } catch {
    reportPollStatus.value = 'failed'
    if (journey.reportId) {
      reportRetryId.value = journey.reportId
    }
    appendMessage('assistant', t('chat.streamError')).notice = true
  } finally {
    reportInFlight.value = false
  }
}

async function retryReport() {
  const id = reportRetryId.value ?? journey.reportId
  if (!id || reportInFlight.value) {
    return
  }

  reportInFlight.value = true
  reportRetryId.value = null
  reportPollStatus.value = 'extracting'

  try {
    await candor.retryHealthReport(id)
    const report = await pollReport(id)
    if (!report) {
      return
    }
    reportInFlight.value = false
    await handleReportTerminal(report)
  } catch {
    reportPollStatus.value = 'failed'
    reportRetryId.value = id
    appendMessage('assistant', t('chat.streamError')).notice = true
  } finally {
    reportInFlight.value = false
  }
}

function clearComposingTimer() {
  if (composingTimer !== undefined) {
    clearTimeout(composingTimer)
    composingTimer = undefined
  }
}

function onCompositionStart() {
  clearComposingTimer()
  composing.value = true
}

function onCompositionEnd(event: CompositionEvent) {
  compositionEndedAt = event.timeStamp
  clearComposingTimer()
  composingTimer = setTimeout(() => {
    composing.value = false
    composingTimer = undefined
  }, IME_CONFIRM_ENTER_MS)
}

function onComposerEnter(event: KeyboardEvent) {
  const imeOwned = composing.value || event.isComposing || event.keyCode === 229
  if (shouldIgnoreComposerEnter(event, composing.value, compositionEndedAt)) {
    if (!imeOwned) {
      event.preventDefault()
    }
    return
  }
  event.preventDefault()
  onSubmit()
}

async function onSubmit() {
  const content = input.value.trim()
  // 先檢查再清：pathEntryPending／pending／空字串時不可無聲清空輸入框。
  if (!content || pending.value) {
    return
  }

  // Irice 2026-11-13：goals 按鈕掛著時，使用者自行打字一律走 messages/stream，
  // 由後端判斷是否為 goals；不再 POST …/goals raw_text。按鈕作答（confirmMultiSelection）不變。
  // pathEntryPending 時由 sendText 隱式選 A 再送出；真的要送才清輸入框。
  input.value = ''
  focusChatInput()
  await sendText(content)
  focusChatInput()
}

async function escalate() {
  if (readonly.value) {
    return
  }

  await auth.ensureSession()
  // Token in storage is enough (same gate as goRecommend); pinia user may lag.
  if (!auth.hasSession && !candor.readToken()) {
    const chatPath = selectedPackageCodeFromQuery.value
      ? `${localePath('/chat')}?package=${encodeURIComponent(selectedPackageCodeFromQuery.value)}&handoff=1`
      : `${localePath('/chat')}?handoff=1`

    return navigateTo({
      path: localePath('/login'),
      query: { redirect: chatPath }
    })
  }

  escalated.value = true
}

async function ensureMemberForReview(redirectPath: string) {
  await auth.ensureSession()
  if (!auth.hasSession && !candor.readToken()) {
    return navigateTo({
      path: localePath('/login'),
      query: { redirect: redirectPath }
    })
  }
  return null
}

/**
 * One-shot status sync for the active conversation (no background poll / auto-nav).
 * Health page loads the member list on enter; chat only needs this conversation.
 */
async function syncExpertReviewStatusOnce() {
  if (isStandardFlow.value || !auth.isMember) {
    return
  }
  const conversationId = journey.conversationId?.trim() ?? ''
  if (!conversationId) {
    return
  }
  try {
    const existing = await candor.getExpertReview(conversationId)
    journey.expertReviewStatus = expertReviewUiStatusFromRow(existing.status)
    if (existing.health_report_id) {
      journey.reportId = existing.health_report_id
      journey.hasAnalysis = true
      journey.reportInterpretSent = true
    }
  } catch (err) {
    // GET expert-review 404 has no error_code in body (ResponseFactory::notFound).
    if (err instanceof CandorApiError
      && (err.statusCode === 404 || err.errorCode === 'not_found')) {
      journey.expertReviewStatus = 'none'
    }
  }
}

/** 「查看推薦方案」. Standard flow keeps `flow=standard` on the URL. */
async function goViewRecommend() {
  if (readonly.value || escalated.value) {
    return
  }

  if (isAgentV2.value) {
    const conversationId = agentV2ConversationId.value
    if (!conversationId || pending.value) {
      return
    }
    pending.value = true
    try {
      const turn = await agentV2Api.postAction(conversationId, 'offer_recommend')
      applyAgentV2Turn(turn)
      // LY4: pass v2 conversation id in query — never assign journey.conversationId.
      await navigateTo({
        path: localePath(AGENT_V2_RECOMMENDATIONS_PATH),
        query: {
          [AGENT_V2_CONVERSATION_QUERY_KEY]: conversationId,
          flow: 'standard'
        }
      })
    } catch {
      agentV2Messages.value.push(makeMessage('assistant', t('chat.streamError')))
    } finally {
      pending.value = false
    }
    return
  }

  const path = localePath('/app/recommendations')
  const target = isStandardFlow.value ? `${path}?flow=standard` : path
  const redirected = await ensureMemberForReview(target)
  if (redirected) {
    return redirected
  }

  const conversationId = journey.conversationId?.trim()
  if (conversationId && !isStandardFlow.value) {
    void Promise.race([
      candor.recordCompletionChoice(conversationId),
      new Promise<void>((resolve) => {
        setTimeout(resolve, 2000)
      })
    ]).catch(() => {})
  }

  if (isStandardFlow.value) {
    return navigateTo({ path, query: { flow: 'standard' } })
  }

  return navigateTo(path)
}

/** 「預約專家諮詢」→ /expert-booking（須會員；訪客由頁面導登入）. */
async function goExpertBooking() {
  if (readonly.value || escalated.value) {
    return
  }
  const last = viewMessages.value.filter(m => m.role === 'assistant').at(-1)
  const rawPath = last ? expertBookingPathFor(last) : '/expert-booking'
  const path = localePath(rawPath.startsWith('/') ? rawPath : `/${rawPath}`)
  return navigateTo(path)
}

async function loadOrderChat(id: string) {
  pending.value = false
  input.value = ''
  quizActive.value = false
  activeQuestion.value = null
  pendingUserContent.value = null
  viewMessages.value = await ordersApi.getOrderChat(id)
  await nextTick()
  scrollToLatest('auto')
}

watch(orderId, async (id) => {
  if (id) {
    await loadOrderChat(id)
    return
  }

  viewMessages.value = []
  try {
    await ensureConversation()
  } catch {
    appendMessage('assistant', t('chat.conversationError'))
  }
})

/** Reload report rows after refresh; dock stays closed until the user expands it. */
async function restoreReportSession() {
  const reportId = journey.reportId
  if (!reportId || readonly.value) {
    return
  }
  // Fresh null-path entry：不要把殘留 reportId attach 上去抢走三鈕（帶報告開 C 走 create）。
  if (pathContractEnabled.value && conversationPath.value == null && pathEntryPending.value) {
    return
  }

  try {
    const report = await candor.getHealthReport(reportId)
    rememberReport(report)

    if (report.status === 'ready' || report.status === 'needs_review') {
      journey.hasAnalysis = true
      // After reload: show only the collapsed bar — do not auto-expand.
      journey.reportDockOpen = true
      journey.reportDockCollapsed = true
      return
    }

    if (report.status === 'failed') {
      reportPollStatus.value = 'failed'
      reportRetryId.value = reportId
      return
    }

    reportInFlight.value = true
    reportPollStatus.value = report.status
    const terminal = await pollReport(reportId)
    reportInFlight.value = false
    if (terminal) {
      await handleReportTerminal(terminal)
    }
  } catch {
    // keep dock as stored; table may stay empty
  }
}

function homeGoalsAlreadySent(codes: string[]) {
  if (codes.length === 0) {
    return false
  }
  const labels = codes
    .map(code => goalOptions.value.find(option => option.code === code)?.label)
    .filter((label): label is string => Boolean(label))
  if (labels.length !== codes.length) {
    return false
  }
  return journey.messages.some((message) => {
    if (message.role !== 'user') {
      return false
    }
    const parts = messageText(message).split('、')
    return labels.every(label => parts.includes(label))
  })
}

function prepareHomeGoal() {
  const codes = queryGoalCodes(route.query.goal)
  if (codes.length === 0 || !journey.conversationId || homeGoalsAlreadySent(codes)) {
    return
  }
  const openGoalPick = goalSelectActive.value
    && codes.every(code => goalOptions.value.some(option => option.code === code))
    && !journey.messages.some(message => message.role === 'user')
  if (openGoalPick) {
    return
  }
  journey.clearSession()
}

async function applyHomeGoal() {
  const codes = queryGoalCodes(route.query.goal)
  if (codes.length === 0 || !goalSelectActive.value || pending.value) {
    return
  }
  if (homeGoalsAlreadySent(codes)) {
    return
  }
  if (!codes.every(code => goalOptions.value.some(option => option.code === code))) {
    return
  }
  selectedCodes.value = [...codes]
  await confirmMultiSelection()
}

onMounted(async () => {
  if (isAgentV2.value) {
    await bootAgentV2()
    // Report dock parity with /chat: read existing report via v1 health-reports APIs.
    // Do not ensureConversation / hydrate conversation transcript into the v2 UI.
    await restoreAgentV2ReportDock()
    scrollToLatest('auto')
    return
  }

  if (orderId.value) {
    await loadOrderChat(orderId.value)
    return
  }

  journey.hydrate()
  prepareHomeGoal()
  void loadCheckupLinkUrl()

  if (route.query.handoff === '1' && auth.hasSession) {
    escalated.value = true
  }

  try {
    // Always create／reuse conversation on enter (core #133: null-path entry greeting).
    // Restoring: GET …/messages hydrate after ensure so unselected-path chips survive refresh.
    const restoringConversation = Boolean(journey.conversationId)
    await ensureConversation()
    if (restoringConversation && journey.conversationId) {
      await hydrateConversationHistory(journey.conversationId)
    }
    // After hydrate／create: B／C basics come from history／stream／flow_prompt
    // reply_actions only — no proactive GET …/questions/next (core #139).
    await applyHomeGoal()
  } catch {
    if (journey.messages.length === 0) {
      appendMessage('assistant', t('chat.conversationError'))
    }
  }
  await syncExpertReviewStatusOnce()
  await restoreReportSession()
  scrollToLatest('auto')
})

onBeforeUnmount(() => {
  clearComposingTimer()
  pollGeneration += 1
  if (streamScrollFrame) {
    cancelAnimationFrame(streamScrollFrame)
    streamScrollFrame = 0
  }
})
</script>

<style scoped>
:deep(.report-status-retry) {
  height: 2rem;
  min-height: 2rem;
  padding-inline: 0.75rem;
  font-size: 0.8125rem;
}
</style>
