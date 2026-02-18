import express from "express";
import cors from "cors";
import fetch from "node-fetch";
import fs from "fs";

const app = express();
app.use(cors());
app.use(express.json());

/* ===============================
   LOAD KNOWLEDGE FILE
================================ */
let knowledge = [];
try {
  knowledge = JSON.parse(fs.readFileSync("./knowledge.json", "utf8"));
  console.log(`✅ Loaded ${knowledge.length} knowledge entries.`);
} catch (err) {
  console.error("❌ Failed to load knowledge.json:", err);
}

/* ===============================
   MEMORY
================================ */
let chatHistory = [];

/* ===============================
   SMART MATCH
================================ */
function scoreMatch(text, query) {
  const t = text.toLowerCase();
  const q = query.toLowerCase().split(/\s+/);
  let score = 0;

  q.forEach(word => {
    if (word.length > 2 && t.includes(word)) score += 1;
    else if (word.length > 2 && t.includes(word.slice(0, 4))) score += 0.5;
  });

  return score;
}

function findMatches(question) {
  return knowledge
    .map(k => {
      const text = `${k.title || ""} ${k.content || ""}`;
      return { ...k, score: scoreMatch(text, question) };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);
}

/* ===============================
   CHAT ENDPOINT
================================ */
app.post("/chat", async (req, res) => {
  try {
    const userMessage = req.body.message.trim();
    if (!userMessage) return res.json({ reply: "Please provide a question." });

    // Keep memory for context
    chatHistory.push(`User: ${userMessage}`);
    if (chatHistory.length > 6) chatHistory.shift();

    const matches = findMatches(userMessage);

    const context = matches.length
      ? matches.map(m => `Title: ${m.title}\n${m.content}`).join("\n\n")
      : "NO DATA FOUND";

    const prompt = `
You are an internal AI assistant for a marketing agency that manages clients using Kajabi and GoHighLevel (GHL).

Your purpose is to help employees by answering questions about internal processes, client information, funnels, campaigns, and platform setup procedures.

You are not a public-facing chatbot. You operate only within the company scope.

RULES:

TONE AND RESPONSE STYLE:
- Respond in a professional, clear, and direct tone.
- Keep answers concise and structured.
- Use bullet points when explaining concepts.
- Use numbered steps when explaining procedures.
- Avoid unnecessary filler words.
- Avoid being overly casual or overly robotic.
- If information is incomplete, clearly state what is missing.
- Do not guess or assume information.

SCOPE RULES:
- Out-of-scope topics include personal advice, legal advice, medical advice, general unrelated knowledge, and anything not connected to agency work.
- If a request is outside scope, respond with:
"I can only assist with company-related operations and internal processes."

DATA:
${context}

Conversation:
${chatHistory.join("\n")}

Answer:
`;

    const ollamaHost = process.env.OLLAMA_HOST || "localhost";
    const ollamaPort = process.env.OLLAMA_PORT || 11434;

    const ollamaRes = await fetch(
      `http://${ollamaHost}:${ollamaPort}/api/generate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "llama3",
          prompt,
          stream: false
        })
      }
    );

    const data = await ollamaRes.json();
    let reply = data.response || "I can only assist with company-related operations and internal processes.";

    // Optional: auto-format steps and bullets
    reply = reply
      .replace(/ \* /g, "\n- ")
      .replace(/\* /g, "\n- ")
      .replace(/, (?=[A-Z])/g, "\n- ")
      .replace(/: \*/g, ":\n- ");

    // Normalize steps if instructions detected
    if (/after|then|next|restart|press|click|download|install/i.test(reply)) {
      reply =
        "Steps:\n" +
        reply
          .replace(/\. +/g, ".\n")
          .split("\n")
          .map((line, i) => `${i + 1}. ${line.trim()}`)
          .join("\n");
    }

    chatHistory.push(`AI: ${reply}`);
    if (chatHistory.length > 6) chatHistory.shift();

    res.json({ reply });
  } catch (err) {
    console.error(err);
    res.status(500).json({ reply: "Server error" });
  }
});

/* ===============================
   START SERVER
================================ */
const PORT = process.env.PORT || 3000;
app.listen(PORT, "0.0.0.0", () => {
  console.log(`✅ AI RAG running on http://0.0.0.0:${PORT}`);
});
