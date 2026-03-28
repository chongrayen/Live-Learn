import fs from "node:fs/promises";
import path from "node:path";

const TELEGRAM_API_BASE = "https://api.telegram.org";
const TELEGRAM_MESSAGE_LIMIT = 4096;

function splitMessage(text, maxLength = TELEGRAM_MESSAGE_LIMIT) {
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks = [];
  let remaining = text;

  while (remaining.length > maxLength) {
    let splitIndex = remaining.lastIndexOf("\n", maxLength);
    if (splitIndex < maxLength * 0.5) {
      splitIndex = maxLength;
    }

    chunks.push(remaining.slice(0, splitIndex).trim());
    remaining = remaining.slice(splitIndex).trim();
  }

  if (remaining) {
    chunks.push(remaining);
  }

  return chunks;
}

export function createTelegramClient(botToken) {
  async function callTelegram(method, payload) {
    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      const description = data.description || `Telegram API request failed with status ${response.status}`;
      throw new Error(description);
    }

    return data.result;
  }

  async function sendMultipartFile(method, chatId, fieldName, filePath, extra = {}) {
    const formData = new FormData();
    formData.set("chat_id", String(chatId));

    for (const [key, value] of Object.entries(extra)) {
      if (value !== undefined && value !== null) {
        formData.set(key, typeof value === "string" ? value : JSON.stringify(value));
      }
    }

    const fileBuffer = await fs.readFile(filePath);
    const fileBlob = new Blob([fileBuffer]);
    formData.set(fieldName, fileBlob, path.basename(filePath));

    const response = await fetch(`${TELEGRAM_API_BASE}/bot${botToken}/${method}`, {
      method: "POST",
      body: formData
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.ok) {
      const description = data.description || `Telegram API file upload failed with status ${response.status}`;
      throw new Error(description);
    }

    return data.result;
  }

  return {
    callTelegram,
    sendMessage(chatId, text, extra = {}) {
      return callTelegram("sendMessage", {
        chat_id: chatId,
        text,
        ...extra
      });
    },
    async sendLongMessage(chatId, text, extra = {}) {
      const chunks = splitMessage(text);

      for (let index = 0; index < chunks.length; index += 1) {
        const chunk = chunks[index];
        await callTelegram("sendMessage", {
          chat_id: chatId,
          text: chunk,
          ...(index === 0 ? extra : {})
        });
      }
    },
    sendTyping(chatId) {
      return callTelegram("sendChatAction", {
        chat_id: chatId,
        action: "typing"
      });
    },
    editMessageText(chatId, messageId, text, extra = {}) {
      return callTelegram("editMessageText", {
        chat_id: chatId,
        message_id: messageId,
        text,
        ...extra
      });
    },
    answerCallbackQuery(callbackQueryId, text = "") {
      return callTelegram("answerCallbackQuery", {
        callback_query_id: callbackQueryId,
        text: text || undefined
      });
    },
    sendDocumentFile(chatId, filePath, extra = {}) {
      return sendMultipartFile("sendDocument", chatId, "document", filePath, extra);
    },
    sendPhotoFile(chatId, filePath, extra = {}) {
      return sendMultipartFile("sendPhoto", chatId, "photo", filePath, extra);
    },
    setMyCommands(commands, extra = {}) {
      return callTelegram("setMyCommands", {
        commands,
        ...extra
      });
    },
    deleteMyCommands(extra = {}) {
      return callTelegram("deleteMyCommands", extra);
    },
    deleteWebhook(dropPendingUpdates = false) {
      return callTelegram("deleteWebhook", {
        drop_pending_updates: dropPendingUpdates
      });
    },
    getUpdates(offset, timeoutSeconds = 30) {
      return callTelegram("getUpdates", {
        offset,
        timeout: timeoutSeconds
      });
    }
  };
}
