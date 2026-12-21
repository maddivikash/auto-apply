import assert from "node:assert/strict";

process.env.CF_API_TOKEN = "test-token";
const { chatJson, parseModelObject, FALLBACK_MODEL } = await import("../src/lib/llm/workersai");
const messages = [{ role: "user" as const, content: "Return a JSON object" }];

assert.deepEqual(parseModelObject('```json\n{"answer":"a } brace and \\\"quoted\\\" text"}\n```'), { answer: 'a } brace and "quoted" text' });
assert.deepEqual(parseModelObject('Here is the result: {"items":[1,2]} trailing prose'), { items: [1, 2] });
assert.throws(() => parseModelObject('{"items":[1 2]}'), SyntaxError);
assert.throws(() => parseModelObject('{"items":[1,2]'), SyntaxError);
assert.throws(() => parseModelObject('no object'), SyntaxError);

const originalFetch = globalThis.fetch;
let replies: Array<{ status?: number; result?: unknown }> = [];
const requests: Array<{ url: string; body: Record<string, unknown> }> = [];
globalThis.fetch = async (input, init) => {
  const reply = replies.shift();
  assert(reply, "Unexpected additional model request");
  requests.push({ url: String(input), body: JSON.parse(String(init?.body)) });
  return new Response(JSON.stringify(reply.status ? { errors: ["temporary"] } : { success: true, result: reply.result }), { status: reply.status || 200, headers: { "Content-Type": "application/json" } });
};
try {
  replies = [{ result: { response: '{"items":[1,2]}' } }];
  assert.deepEqual(await chatJson(messages), { items: [1, 2] });
  assert.equal(requests.length, 1);

  requests.length = 0;
  replies = [{ result: { response: '{"items":[1 2]}' } }, { result: { response: { items: [1, 2] } } }];
  assert.deepEqual(await chatJson(messages), { items: [1, 2] });
  assert.equal(requests.length, 2);
  assert(requests[1].url.endsWith(FALLBACK_MODEL));
  assert.deepEqual(requests[1].body.response_format, { type: "json_object" });

  requests.length = 0;
  replies = [{ result: { response: '{"private":"secret",' } }, { result: { response: 'also invalid secret' } }];
  await assert.rejects(chatJson(messages), (error: Error) => /incomplete response/.test(error.message) && !error.message.includes("secret"));
  assert.equal(requests.length, 2);

  requests.length = 0;
  replies = [{ status: 429 }, { result: { response: { items: [3] } } }];
  assert.deepEqual(await chatJson(messages), { items: [3] });
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[1].body.response_format, { type: "json_object" });
  console.log("Model JSON parsing, malformed output, fallback, privacy and rate-limit checks passed.");
} finally { globalThis.fetch = originalFetch; }
