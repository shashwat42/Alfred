import { syncWorkspace } from "./workspaceSync.ts";
import { enqueueDiff } from "./workspaceOutbox.ts";
import { LOCAL_WORKSPACE_EDIT_EVENT } from "./localWorkspace.ts";
import type { RecordingResult } from "../types/audio.ts";
import { MAX_AUDIO_BYTES } from "./audio.ts";
import { apiFetch } from "./api.ts";
import { getSession } from "../auth/auth.ts";
import { cloudSyncEnabled, readLocalWorkspace, updateLocalWorkspace } from "./localWorkspace.ts";
import type { WorkspaceData } from "../../Alfred_Backend/src/workspace/data.ts";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  error?: string;
  recording?: RecordingResult;
}

export interface ActionExecutionResult {
  type:
    | "task_created"
    | "task_completed"
    | "task_updated"
    | "note_created"
    | "note_updated"
    | "schedule_created"
    | "schedule_updated"
    | "schedule_cleared";
  id: string;
  summary?: string;
}

export interface ChatCompletionResponse {
  localWorkspace?: WorkspaceData;
  message: {
    role: "assistant";
    content: string;
  };
  actionsExecuted?: ActionExecutionResult[];
  model: string;
  finishReason: string | null;
  usage?: {
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
}

export const MAX_MESSAGES_CONTEXT = 20;
export const MAX_MESSAGE_CHAR_LIMIT = 4000;
export const MAX_TOTAL_CONTEXT_CHARS = 20000;

export interface ChatContextMessage {
  role: "user" | "assistant";
  content: string;
  recording?: RecordingResult;
}

/** Bound retained audio without changing text-history ordering. Older notes expire explicitly. */
export function boundVoiceResources(messages: ChatMessage[]): ChatMessage[] {
  let bytes = 0;
  return [...messages].reverse().map((message) => {
    bytes += message.recording?.audio.size ?? 0;
    return bytes > 48 * 1024 * 1024 && message.recording
      ? { ...message, recording: undefined, content: "Recording no longer available" }
      : message;
  }).reverse();
}

/**
 * Builds a validated, bounded context array for the backend AI endpoint.
 * Preserves the latest user prompt, limits prior history to recent relevant messages,
 * and strictly ensures the backend limits (<= 20 messages, <= 4000 chars/msg, <= 20000 total chars)
 * and terminal 'user' role requirement are met.
 */
export function buildSafeChatContext(
  history: ChatMessage[],
  latestUserText: string
): ChatContextMessage[] {
  const trimmedLatest = latestUserText.trim().slice(0, MAX_MESSAGE_CHAR_LIMIT);
  const validHistory = history.filter((m) => !m.error && m.content.trim().length > 0);

  // If the last item of validHistory is an optimistic copy of the latest user prompt,
  // exclude it from prior candidates so it is not duplicated at the end.
  const lastIndex = validHistory.length - 1;
  const isOptimisticTail =
    lastIndex >= 0 &&
    validHistory[lastIndex].role === "user" &&
    validHistory[lastIndex].content.trim() === trimmedLatest;

  const priorCandidates = isOptimisticTail
    ? validHistory.slice(0, lastIndex)
    : validHistory;

  let remainingChars = MAX_TOTAL_CONTEXT_CHARS - trimmedLatest.length;
  const maxPrior = MAX_MESSAGES_CONTEXT - 1;

  const includedPrior: ChatContextMessage[] = [];
  for (let i = priorCandidates.length - 1; i >= 0 && includedPrior.length < maxPrior; i--) {
    const item = priorCandidates[i];
    if (!item) continue;
    const itemContent = item.content.trim().slice(0, MAX_MESSAGE_CHAR_LIMIT);
    if (itemContent.length <= remainingChars) {
      includedPrior.unshift({
        role: item.role,
        content: itemContent,
        ...(item.recording ? { recording: item.recording } : {}),
      });
      remainingChars -= itemContent.length;
    } else {
      break;
    }
  }

  includedPrior.push({
    role: "user",
    content: trimmedLatest,
  });

  return includedPrior;
}

/**
 * Sends a chat completion request to the backend AI endpoint.
 * Reuses existing apiFetch with auto-Bearer token injection and sanitized error mapping.
 */
export async function sendChatMessage(
  messages: ChatContextMessage[],
  signal?: AbortSignal,
  options?: { preserveAccount?: boolean; expectedAccountId?: string; recording?: RecordingResult; requestId?: string }
): Promise<ChatCompletionResponse> {
  if(navigator.onLine===false)throw new Error("Assistant is offline. Your message is preserved.");
  const wireMessages = messages.map(({ role, content }) => ({ role, content }));
  const accountId = options?.expectedAccountId ?? getSession()?.account.id;
  if(accountId && cloudSyncEnabled(accountId)) {
    do { await syncWorkspace(accountId); } while((await readLocalWorkspace(accountId)).sync?.outbox.length);
  }
  const local = accountId && !cloudSyncEnabled(accountId) ? await readLocalWorkspace(accountId) : null;
  const context = { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC", messages: wireMessages, ...(local ? { localWorkspace: local.data } : {}) };
  let body: BodyInit = JSON.stringify(context);
  const hasAudio = Boolean(options?.recording || messages.some((message) => message.recording));
  if (hasAudio) {
    const form = new FormData();
    let bytes = options?.recording?.audio.size ?? 0;
    if (bytes > MAX_AUDIO_BYTES) throw new Error("Recording is too large.");
    if (options?.recording) form.append("audio", options.recording.audio, "voice.wav");
    // Preserve spoken context for follow-up text and voice turns within the same request budget.
    for (let index = messages.length - 1; index >= 0; index--) {
      const recording = messages[index].recording;
      if (!recording || (index === messages.length - 1 && options?.recording)) continue;
      if (bytes + recording.audio.size > MAX_AUDIO_BYTES) continue;
      bytes += recording.audio.size;
      form.append(`audio-${index}`, recording.audio, "voice.wav");
    }
    form.append("context", JSON.stringify(context));
    body = form;
  }
  const response = await apiFetch(hasAudio ? "/api/ai/chat/audio" : "/api/ai/chat", {
    method: "POST",
    headers: { "Idempotency-Key": options?.requestId ?? crypto.randomUUID() },
    body,
    signal,
    _preserveAccount: options?.preserveAccount,
    _expectedAccountId: options?.expectedAccountId,
  });

  if (!response.ok) {
    let errorMessage = "Failed to communicate with Alfred AI.";
    let errorCode: string | undefined;
    try {
      const errorData = (await response.json()) as { error?: string; code?: string };
      errorCode = errorData.code;
      if (errorData?.error && typeof errorData.error === "string") {
        errorMessage = errorData.error;
      }
    } catch {
      // non-JSON response fallback
    }

    if (response.status === 401) {
      errorMessage = "Session expired or unauthorized. Please sign in again.";
    } else if (response.status === 429 && errorCode !== "AI_QUOTA_EXCEEDED") {
      errorMessage = "Too many requests. Please slow down and try again shortly.";
    } else if (response.status === 503) {
      errorMessage = "AI service is not configured. Please contact the administrator.";
    } else if (response.status === 504) {
      errorMessage = "Alfred took too long to respond. Please try again.";
    }

    const error = new Error(errorMessage) as Error & { status?: number; code?: string };
    error.code = errorCode;
    error.status = response.status;
    throw error;
  }

  const result = (await response.json()) as ChatCompletionResponse;
  if (typeof result.message?.content !== "string" || !result.message.content.trim()) {
    throw new Error("Alfred returned an empty response. Please retry your question.");
  }
  if (local && accountId) {
    if (!result.localWorkspace) throw new Error("The server needs an update to support local storage. No cloud content was saved.");
    await updateLocalWorkspace(accountId, workspace => {
      if (getSession()?.account.id !== accountId || cloudSyncEnabled(accountId)) throw new Error("Storage or account changed. The assistant changes were not saved.");
      if ((workspace.contentRevision ?? 0) !== (local.contentRevision ?? 0)) throw new Error("Your workspace changed during this request. The assistant changes were not saved; please retry.");
      const before=structuredClone(workspace.data);
      workspace.data = result.localWorkspace!;
      enqueueDiff(workspace,before,false);
    });
  }
  if(local)window.dispatchEvent(new Event(LOCAL_WORKSPACE_EDIT_EVENT));
  else if(accountId && cloudSyncEnabled(accountId))await syncWorkspace(accountId);
  return result;
}
