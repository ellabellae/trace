// Turns text into embeddings with Supabase's built-in gte-small model.
// No outside API key. Used twice: by the loader, to embed the FDA findings
// and site deviations once, and by the app, to embed a new deviation live,
// so stored and live vectors always come from the same model.
//
// POST { "input": "text" }            -> { "embeddings": [[...]] }
// POST { "input": ["text", "text"] }  -> { "embeddings": [[...], [...]] }
//
// gte-small reads English only and truncates input at 512 tokens.

const session = new Supabase.ai.Session("gte-small");

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("POST only", { status: 405 });
  }
  let input: unknown;
  try {
    ({ input } = await req.json());
  } catch {
    return Response.json({ error: "Body must be JSON" }, { status: 400 });
  }
  const texts = Array.isArray(input) ? input : [input];
  if (texts.length === 0 || texts.length > 32 || texts.some((t) => typeof t !== "string" || !t.trim())) {
    return Response.json({ error: "input must be 1 to 32 non-empty strings" }, { status: 400 });
  }
  const embeddings = [];
  for (const text of texts) {
    embeddings.push(await session.run(text, { mean_pool: true, normalize: true }));
  }
  return Response.json({ embeddings });
});
