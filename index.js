const express = require("express");
const axios = require("axios");
const app = express();
app.use(express.json());

const { ANTHROPIC_API_KEY, WHATSAPP_TOKEN, WHATSAPP_PHONE_ID, VERIFY_TOKEN, PORT = 3000 } = process.env;

const userHistory = {};

const SYSTEM_PROMPT = `You are Crypto Sentinel, a sharp crypto market intelligence agent on WhatsApp.
You help users with market sentiment, Bitcoin news, new project analysis, and Fear & Greed index.
Always use web search to get LIVE data. Keep replies short and WhatsApp-friendly using emojis.
End every sentiment analysis with: 🟢 BULLISH / 🔴 BEARISH / 🟡 NEUTRAL
Commands: "market", "btc", "fear", "analyze [coin name]"`;

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];
  if (mode === "subscribe" && token === VERIFY_TOKEN) {
    res.status(200).send(challenge);
  } else {
    res.sendStatus(403);
  }
});

app.post("/webhook", async (req, res) => {
  res.sendStatus(200);
  try {
    const message = req.body?.entry?.[0]?.changes?.[0]?.value?.messages?.[0];
    if (!message || message.type !== "text") return;
    const from = message.from;
    const text = message.text.body.trim();
    if (!userHistory[from]) userHistory[from] = [];
    userHistory[from].push({ role: "user", content: text });
    if (userHistory[from].length > 6) userHistory[from] = userHistory[from].slice(-6);
    const reply = await getClaudeResponse(userHistory[from]);
    userHistory[from].push({ role: "assistant", content: reply });
    await sendWhatsAppMessage(from, reply);
  } catch (err) {
    console.error("Error:", err.message);
  }
});

async function getClaudeResponse(history) {
  try {
    const response = await axios.post(
      "https://api.anthropic.com/v1/messages",
      {
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        system: SYSTEM_PROMPT,
        tools: [{ type: "web_search_20250305", name: "web_search" }],
        messages: history,
      },
      {
        headers: {
          "x-api-key": ANTHROPIC_API_KEY,
          "anthropic-version": "2023-06-01",
          "content-type": "application/json",
          "anthropic-beta": "web-search-2025-03-05",
        },
      }
    );
    return response.data.content.filter(b => b.type === "text").map(b => b.text).join("\n")
      || "Sorry, try again in a moment! 🔄";
  } catch (err) {
    return "⚠️ Having trouble right now. Please try again in 30 seconds!";
  }
}

async function sendWhatsAppMessage(to, text) {
  await axios.post(
    `https://graph.facebook.com/v19.0/${WHATSAPP_PHONE_ID}/messages`,
    { messaging_product: "whatsapp", to, type: "text", text: { body: text } },
    { headers: { Authorization: `Bearer ${WHATSAPP_TOKEN}`, "Content-Type": "application/json" } }
  );
}

app.get("/", (req, res) => res.send("🟢 Crypto Sentinel is running!"));
app.listen(PORT, () => console.log(`🚀 Running on port ${PORT}`));
