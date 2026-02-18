import express from "express";
import cors from "cors";
import fetch from "node-fetch";
import fs from "fs";

const app = express();
app.use(cors());
app.use(express.json());

/* ===============================
   LOAD BOTH KNOWLEDGE FILES
================================ */
let knowledge = [];

try {
  const melinda = JSON.parse(fs.readFileSync("./MELINDA.json", "utf8"))
    .map(x => ({ ...x, source: "melinda" }));

  const xfinite = JSON.parse(fs.readFileSync("./XFINITE.json", "utf8"))
    .map(x => ({ ...x, source: "xfinite" }));

  knowledge = [...melinda, ...xfinite];

  console.log(`✅ Loaded ${knowledge.length} knowledge entries.`);
} catch (err) {
  console.error("❌ Failed to load knowledge files:", err);
}

/* ===============================
   MEMORY
================================ */
let chatHistory = [];

/* ===============================
   DOMAIN DETECTION
================================ */
function detectDomain(question) {
  const q = question.toLowerCase();

  if (
    q.includes("xfnite") ||
    q.includes("xfinite") ||
    q.includes("label") ||
    q.includes("job") ||
    q.includes("apply") ||
    q.includes("hiring") ||
    q.includes("pay") ||
    q.includes("salary") ||
    q.includes("requirements") ||
    q.includes("training") ||
    q.includes("work")
  ) return "xfinite";

  if (
    q.includes("melinda") ||
    q.includes("doctor") ||
    q.includes("physician") ||
    q.includes("course") ||
    q.includes("masterclass") ||
    q.includes("wealth") ||
    q.includes("pediatrics")
  ) return "melinda";

  return "all";
}

/* ===============================
   SMART MATCH
================================ */
function scoreMatch(text, query) {
  const t = text.toLowerCase();
  const q = query.toLowerCase().split(/\W+/);

  let score = 0;
  q.forEach(word => {
    if (word.length > 2) {
      if (t.includes(word)) score += 2;
      if (t.includes(word.slice(0, 4))) score += 1;
    }
  });
  return score;
}

function findMatches(question) {
  const domain = detectDomain(question);

  return knowledge
    .filter(k => domain === "all" || k.source === domain)
    .map(k => {
      const text = `${k.title || ""} ${k.content || ""}`;
      return { ...k, score: scoreMatch(text, question) };
    })
    .filter(x => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
}

/* ===============================
   CHAT ENDPOINT
================================ */
app.post("/chat", async (req, res) => {
  try {
    const userMessage = req.body.message?.trim();
    if (!userMessage) return res.json({ reply: "Please provide a question." });

    chatHistory.push(`User: ${userMessage}`);
    if (chatHistory.length > 6) chatHistory.shift();

    const matches = findMatches(userMessage);

    const context = matches.length
      ? matches.map(m => `Title: ${m.title}\n${m.content}`).join("\n\n")
      : "NO DATA FOUND";

    const prompt = `
You are an internal company knowledge assistant.

TONE AND RESPONSE STYLE RULES:
- Respond in a professional, clear, and direct tone.
- Keep answers concise and structured.
- Use bullet points when explaining concepts.
- Use numbered steps when explaining procedures.
- Avoid unnecessary filler words.
- Avoid being overly casual or overly robotic.
- If information is incomplete, clearly state what is missing.
- Do not guess or assume information.

DATA:
${context}

Conversation:
${chatHistory.join("\n")}

Answer using ONLY the DATA above.
If the answer is not in the data, say:
"I don't have that information in the knowledge base."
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
    let reply =
      data.response || "I don't have that information in the knowledge base.";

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
