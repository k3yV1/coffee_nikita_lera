import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const botToken = process.env.TELEGRAM_BOT_TOKEN;
const chatId = process.env.TELEGRAM_CHAT_ID;
const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? "127.0.0.1";

if (!botToken || !chatId) {
  throw new Error("Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in the environment.");
}

if (!/^-?\d+$/.test(chatId)) {
  throw new Error("TELEGRAM_CHAT_ID must be a numeric Telegram chat ID.");
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be a valid TCP port.");
}

const maxBodyBytes = 1024;
const maxTelegramMessagesPerMinute = 10;
let rateWindowStartedAt = Date.now();
let messagesInRateWindow = 0;

function sendJson(response, status, payload) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  response.end(JSON.stringify(payload));
}

async function readJsonBody(request) {
  let body = "";
  for await (const chunk of request) {
    body += chunk;
    if (Buffer.byteLength(body) > maxBodyBytes) {
      const error = new Error("Request body is too large.");
      error.statusCode = 413;
      throw error;
    }
  }

  try {
    return JSON.parse(body);
  } catch {
    const error = new Error("Request body must be valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

async function notifyTelegram(choice) {
  const response = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: `Ответ на приглашение: «${choice}»`
    })
  });
  const result = await response.json();

  if (!response.ok || !result.ok) {
    throw new Error(`Telegram API rejected the message: ${result.description ?? response.status}`);
  }
}

const server = createServer(async (request, response) => {
  try {
    if (request.method === "GET" && (request.url === "/" || request.url === "/index.html")) {
      const html = await readFile(new URL("./index.html", import.meta.url));
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store"
      });
      response.end(html);
      return;
    }

    if (request.method !== "POST" || request.url !== "/api/answer") {
      sendJson(response, 404, { error: "Not found." });
      return;
    }

    if (!request.headers["content-type"]?.startsWith("application/json")) {
      sendJson(response, 415, { error: "Expected application/json." });
      return;
    }

    const body = await readJsonBody(request);
    if (!body || !["Да", "Нет"].includes(body.choice)) {
      sendJson(response, 400, { error: "Choice must be Да or Нет." });
      return;
    }

    const now = Date.now();
    if (now - rateWindowStartedAt >= 60_000) {
      rateWindowStartedAt = now;
      messagesInRateWindow = 0;
    }
    if (messagesInRateWindow >= maxTelegramMessagesPerMinute) {
      sendJson(response, 429, { error: "Too many responses. Try again later." });
      return;
    }
    messagesInRateWindow += 1;

    try {
      await notifyTelegram(body.choice);
    } catch (error) {
      console.error("Telegram notification failed:", error);
      sendJson(response, 502, { error: "Telegram notification failed." });
      return;
    }

    sendJson(response, 200, { ok: true });
  } catch (error) {
    if (error.statusCode === 400 || error.statusCode === 413) {
      sendJson(response, error.statusCode, { error: error.message });
      return;
    }
    console.error("Request failed:", error);
    sendJson(response, 500, { error: "Internal server error." });
  }
});

server.listen(port, host, () => {
  console.log(`Coffee invitation server listening on http://${host}:${port}`);
});
