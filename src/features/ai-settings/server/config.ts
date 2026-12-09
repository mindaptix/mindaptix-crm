import "server-only";
import connectDb from "@/database/mongodb/connect";
import { SettingModel } from "@/database/mongodb/models/setting";
import { decryptApiKey } from "./credentials";

export type AiProvider = "groq" | "openai" | "kryvo";

export const AI_PROVIDER_LABELS: Record<AiProvider, string> = { groq: "Groq", openai: "OpenAI", kryvo: "Kryvo" };

const DEFAULT_GROQ_MODEL = "openai/gpt-oss-120b";
const DEFAULT_OPENAI_MODEL = "gpt-4o-mini";
export const DEFAULT_KRYVO_API_URL = "https://kryvo.devmindaptix.com/api/v1/chat/completions";
export const DEFAULT_KRYVO_MODEL = "kryvo";

function readKey(value: string | undefined, encrypted: string | undefined) {
  if (encrypted) return decryptApiKey(encrypted);
  return value ?? "";
}

export async function getAiRuntimeConfig() {
  await connectDb();
  // Read the raw settings document so a long-running development server cannot
  // hide newly added encrypted-key fields behind an older cached Mongoose schema.
  const settings = await SettingModel.collection.findOne({ key: "company" }) as {
    aiChatProvider?: string;
    groqChatModel?: string;
    openAiChatModel?: string;
    groqApiKeyEncrypted?: string;
    openAiApiKeyEncrypted?: string;
    kryvoApiUrl?: string;
    kryvoModel?: string;
    kryvoApiKeyEncrypted?: string;
    taskVerificationEnabled?: boolean;
  } | null;
  const provider: AiProvider = settings?.aiChatProvider === "OPENAI" ? "openai" : settings?.aiChatProvider === "KRYVO" ? "kryvo" : "groq";
  const groqModel = settings?.groqChatModel || process.env.GROQ_DSR_MODEL || DEFAULT_GROQ_MODEL;
  const openAiModel = settings?.openAiChatModel || process.env.OPENAI_DSR_MODEL || DEFAULT_OPENAI_MODEL;
  const groqKey = readKey(process.env.GROQ_API_KEY, settings?.groqApiKeyEncrypted);
  const openAiKey = readKey(process.env.OPENAI_API_KEY, settings?.openAiApiKeyEncrypted);

  const kryvoKey = readKey(process.env.KRYVO_API_KEY, settings?.kryvoApiKeyEncrypted);

  return {
    provider,
    kryvo: {
      url: settings?.kryvoApiUrl || process.env.KRYVO_API_URL || DEFAULT_KRYVO_API_URL,
      model: settings?.kryvoModel || process.env.KRYVO_MODEL || DEFAULT_KRYVO_MODEL,
      key: kryvoKey,
      enabled: settings?.taskVerificationEnabled !== false,
    },
    groq: { key: groqKey, model: groqModel },
    openai: { key: openAiKey, model: openAiModel },
  };
}

export function chatCompletionsUrl(provider: AiProvider, kryvoUrl: string) {
  if (provider === "kryvo") return kryvoUrl;
  return provider === "groq" ? "https://api.groq.com/openai/v1/chat/completions" : "https://api.openai.com/v1/chat/completions";
}
