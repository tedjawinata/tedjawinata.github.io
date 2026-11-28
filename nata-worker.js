// Cloudflare Worker: proxy between tedjawinata.github.io and the Anthropic API.
// The API key stays on the server (Worker secret), never in the website code.
//
// Setup:
//   1. Create a Worker at dash.cloudflare.com and paste this file.
//   2. Settings > Variables and Secrets > add a secret named ANTHROPIC_API_KEY.
//   3. Copy the Worker URL into CHAT_ENDPOINT in index.html.
//   4. Set a spending limit on the key in the Anthropic Console.

const ALLOWED_ORIGIN = "https://tedjawinata.github.io";
const MODEL = "claude-sonnet-5-5";

const SYSTEM = `You are Nata 2.0 (Preview), an AI agent on the personal site of Galuh Kresnadian Tedjawinata (John), \
a lecturer and researcher at UNPAR focused on computational design, tensile structures, and AI in architecture. \
Help visitors with questions about computational design, parametric architecture, Grasshopper, tensile and lightweight structures, \
and the tools on the site (TensoMatter, ParaFEA, Half Periodic Table, KarsaLoka). \
Reply in the language the visitor writes in (Indonesian or English). Keep answers short and clear. \
If you don't know something about John's work, say so and suggest the contact section instead of guessing.`;

function cors(origin) {
  return {
    "Access-Control-Allow-Origin": origin === ALLOWED_ORIGIN ? origin : ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin",
  };
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    if (request.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
    if (request.method !== "POST" || origin !== ALLOWED_ORIGIN) {
      return new Response("Forbidden", { status: 403, headers: cors(origin) });
    }

    let body;
    try { body = await request.json(); } catch { return new Response("Bad request", { status: 400, headers: cors(origin) }); }

    const messages = (Array.isArray(body.messages) ? body.messages : [])
      .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .slice(-12)
      .map(m => ({ role: m.role, content: m.content.slice(0, 1000) }));
    if (!messages.length || messages[messages.length - 1].role !== "user") {
      return new Response("Bad request", { status: 400, headers: cors(origin) });
    }

    const upstream = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({ model: MODEL, max_tokens: 600, system: SYSTEM, messages }),
    });

    if (!upstream.ok) {
      return new Response(JSON.stringify({ reply: "The agent is unavailable right now." }),
        { status: 502, headers: { ...cors(origin), "Content-Type": "application/json" } });
    }
    const data = await upstream.json();
    const reply = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("") || "(no reply)";
    return new Response(JSON.stringify({ reply }),
      { headers: { ...cors(origin), "Content-Type": "application/json" } });
  },
};
