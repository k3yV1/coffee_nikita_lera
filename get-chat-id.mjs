const botToken = process.env.TELEGRAM_BOT_TOKEN;

if (!botToken) {
  throw new Error("Set TELEGRAM_BOT_TOKEN in the environment.");
}

const response = await fetch(`https://api.telegram.org/bot${botToken}/getUpdates`);
const result = await response.json();

if (!response.ok || !result.ok) {
  throw new Error(`Telegram API request failed: ${result.description ?? response.status}`);
}

const chats = new Map();
for (const update of result.result) {
  const chat = update.message?.chat;
  if (chat) chats.set(String(chat.id), chat);
}

if (chats.size === 0) {
  console.log("No chat found. Open your bot and send /start, then run this command again.");
} else {
  for (const chat of chats.values()) {
    console.log(`${chat.first_name ?? "Telegram user"}: ${chat.id}`);
  }
}
