import "server-only";
import connectDb from "@/database/mongodb/connect";
import { SettingModel } from "@/database/mongodb/models/setting";
import { decryptApiKey } from "./credentials";

export type AiProvider = "kryvo";

export const DEFAULT_KRYVO_API_URL = "https://kryvo.devmindaptix.com/api/v1/chat/completions";
export const DEFAULT_KRYVO_MODEL = "kryvo";

function readKey(value: string | undefined, encrypted: string | undefined) {
  if (encrypted) return decryptApiKey(encrypted);
  return value ?? "";
}

/** GitHub token for reading private repos: Settings → Kryvo AI → GitHub token, else the GITHUB_TOKEN env var. */
export async function getGithubToken() {
  await connectDb();
  const settings = await SettingModel.collection.findOne({ key: "company" }, { projection: { githubTokenEncrypted: 1 } }) as { githubTokenEncrypted?: string } | null;
  return readKey(process.env.GITHUB_TOKEN, settings?.githubTokenEncrypted).trim();
}

export async function getAiRuntimeConfig() {
  await connectDb();
  // Read the raw settings document so a long-running development server cannot
  // hide newly added encrypted-key fields behind an older cached Mongoose schema.
  const settings = await SettingModel.collection.findOne({ key: "company" }) as {
    kryvoApiUrl?: string;
    kryvoModel?: string;
    kryvoApiKeyEncrypted?: string;
    taskVerificationEnabled?: boolean;
  } | null;
  // Kryvo is the only AI provider used by the CRM (chat, DSR review, task verification).
  const provider: AiProvider = "kryvo";

  const kryvoKey = readKey(process.env.KRYVO_API_KEY, settings?.kryvoApiKeyEncrypted);

  return {
    provider,
    kryvo: {
      url: settings?.kryvoApiUrl || process.env.KRYVO_API_URL || DEFAULT_KRYVO_API_URL,
      model: settings?.kryvoModel || process.env.KRYVO_MODEL || DEFAULT_KRYVO_MODEL,
      key: kryvoKey,
      enabled: settings?.taskVerificationEnabled !== false,
    },
  };
}
