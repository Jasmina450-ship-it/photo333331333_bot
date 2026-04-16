// index.js
// Telegram bot: Pollinations orqali rasm generatsiya qiladi
// Node.js 18+ talab qilinadi

require("dotenv").config();

const TelegramBot = require("node-telegram-bot-api");
const https = require("https");

// ================== GLOBAL ERROR HANDLERS ==================
process.on("unhandledRejection", (reason, promise) => {
  console.error("Unhandled Rejection:", reason);
});

process.on("uncaughtException", (error) => {
  console.error("Uncaught Exception:", error);
});

// ================== CONFIG ==================
const BOT_TOKEN = process.env.BOT_TOKEN;

if (!BOT_TOKEN) {
  console.error("BOT_TOKEN topilmadi. .env faylni tekshiring.");
  process.exit(1);
}

// IPv4 majburlash uchun agent
const agent = new https.Agent({
  family: 4, // IPv4 majburlash
});

// Telegram bot instance
const bot = new TelegramBot(BOT_TOKEN, {
  polling: {
    interval: 300,
    autoStart: true,
    params: {
      timeout: 10,
    },
  },
  request: {
    agent: agent,
  },
});

// ================== UTILS ==================
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// URL builder
function buildImageUrl(prompt) {
  const encoded = encodeURIComponent(prompt);
  const seed = Math.floor(Math.random() * 1000000);

  return `https://image.pollinations.ai/prompt/${encoded}?width=1024&height=1024&seed=${seed}&nologo=true&enhance=true`;
}

// Rasm olish (retry bilan)
async function generateImageBuffer(prompt, retries = 3) {
  const url = buildImageUrl(prompt);

  for (let i = 0; i < retries; i++) {
    try {
      const res = await fetch(url, {
        method: "GET",
        agent: agent,
      });

      if (!res.ok) {
        throw new Error(`HTTP xato: ${res.status}`);
      }

      const arrayBuffer = await res.arrayBuffer();
      return Buffer.from(arrayBuffer);
    } catch (err) {
      console.error(`Xato (urinish ${i + 1}):`, err.message);

      if (i === retries - 1) {
        throw err;
      }

      await sleep(2000 * (i + 1)); // exponential wait
    }
  }
}

// ================== COOLDOWN ==================
const cooldownMap = new Map();
const COOLDOWN_TIME = 15000; // 15 sekund

function checkCooldown(userId) {
  const now = Date.now();

  if (cooldownMap.has(userId)) {
    const last = cooldownMap.get(userId);
    const diff = now - last;

    if (diff < COOLDOWN_TIME) {
      return false;
    }
  }

  cooldownMap.set(userId, now);
  return true;
}

// ================== MAIN HANDLER ==================
async function handlePrompt(msg, prompt) {
  const chatId = msg.chat.id;
  const userId = msg.from.id;

  if (!checkCooldown(userId)) {
    return bot.sendMessage(chatId, "⏳ Iltimos, biroz kuting (15 soniya cooldown).");
  }

  try {
    await bot.sendMessage(chatId, "🎨 Rasm yaratilmoqda...");

    const buffer = await generateImageBuffer(prompt, 3);

    await bot.sendPhoto(chatId, buffer, {
      caption: `🖼 Prompt: ${prompt}`,
    });
  } catch (err) {
    console.error("Rasm generatsiya xatosi:", err);
    bot.sendMessage(chatId, "❌ Rasm yaratishda xatolik yuz berdi. Keyinroq urinib ko‘ring.");
  }
}

// ================== COMMANDS ==================
bot.onText(/^\/start$/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    "👋 Salom!\n\nMen rasm generatsiya qiluvchi botman.\n\nBuyruqlar:\n/img <prompt>\n\nYoki oddiy matn yuboring."
  );
});

bot.onText(/^\/help$/, (msg) => {
  bot.sendMessage(
    msg.chat.id,
    "ℹ️ Foydalanish:\n\n/img beautiful sunset\n\nYoki oddiy matn yozing — men rasm yasayman."
  );
});

bot.onText(/^\/img (.+)/, (msg, match) => {
  const prompt = match[1];
  handlePrompt(msg, prompt);
});

// Oddiy matn ham prompt sifatida
bot.on("message", (msg) => {
  if (!msg.text) return;

  if (msg.text.startsWith("/")) return;

  handlePrompt(msg, msg.text);
});

// ================== POLLING ERROR ==================
bot.on("polling_error", (error) => {
  console.error("Polling xatosi:", error.code, error.message);
});