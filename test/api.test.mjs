import assert from "node:assert/strict";
import test from "node:test";
import { config, submitIdea } from "../src/api.mjs";
import { createIdeaEmail } from "../src/email.mjs";

const env = {
  SUPABASE_URL: "https://ideas-example.supabase.co",
  SUPABASE_ANON_KEY: "public-anon-key",
  SUPABASE_SERVICE_ROLE_KEY: "server-only-key",
};
const idea = {
  dept: "TI",
  author: "Ana Pérez",
  title: "Automatizar una tarea",
  idea: "Propongo automatizar este proceso.",
};

test("public configuration exposes only the Supabase anon key", () => {
  const result = config(env);
  assert.equal(result.direct, true);
  assert.deepEqual(result.supabase, {
    url: env.SUPABASE_URL,
    anonKey: env.SUPABASE_ANON_KEY,
  });
  assert.equal(JSON.stringify(result).includes(env.SUPABASE_SERVICE_ROLE_KEY), false);
});

test("rejects invalid departments without making external requests", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("Invalid ideas must not be sent");
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await submitIdea({ ...idea, dept: "Otro" }, env);
  assert.equal(result.status, 400);
  assert.equal(result.saved, false);
});

test("saves ideas and skips email when Resend is not configured", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return new Response(null, { status: 201 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await submitIdea(idea, env);
  assert.deepEqual(result, { status: 202, saved: true, notificationStatus: "not_configured" });
  assert.equal(requests.length, 1);
  assert.match(requests[0].url, /\/rest\/v1\/ideas$/);
  assert.equal(JSON.parse(requests[0].options.body).status, "pending");
});

test("saves first, then sends a branded notification through Resend", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return new Response(null, { status: requests.length === 1 ? 201 : 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await submitIdea(idea, {
    ...env,
    RESEND_API_KEY: "server-only-resend-key",
    UNOVA_FROM: "Unova <ideas@example.com>",
  });
  assert.deepEqual(result, { status: 202, saved: true, notificationStatus: "sent" });
  assert.equal(requests.length, 2);
  assert.match(requests[0].url, /\/rest\/v1\/ideas$/);
  assert.equal(requests[1].url, "https://api.resend.com/emails");
  assert.equal(requests[1].options.headers.Authorization, "Bearer server-only-resend-key");
  const message = JSON.parse(requests[1].options.body);
  assert.deepEqual(message.to, [
    "anton.patrignani@unifianza.com.co",
    "olga.angarita@unifianza.com.co",
  ]);
  assert.match(message.html, /Nueva idea recibida/);
});

test("keeps a saved idea if Resend rejects the notification", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return new Response(null, { status: requests === 1 ? 201 : 503 });
  };
  console.error = () => {};
  t.after(() => {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  });

  const result = await submitIdea(idea, {
    ...env,
    RESEND_API_KEY: "server-only-resend-key",
    UNOVA_FROM: "Unova <ideas@example.com>",
  });
  assert.deepEqual(result, { status: 202, saved: true, notificationStatus: "failed" });
});

test("reports a database failure without claiming the idea was saved", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 503 });
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await submitIdea(idea, env);
  assert.equal(result.status, 502);
  assert.equal(result.saved, false);
});

test("escapes user content in HTML and removes line breaks from the subject", () => {
  const message = createIdeaEmail({
    author: "Ana <script>",
    dept: "TI",
    title: "Idea\r\nBcc: outsider@example.com",
    idea: "<img src=x onerror=alert(1)>",
  }, "Unova <ideas@example.com>");

  assert.equal(message.subject, "[Unova] Idea Bcc: outsider@example.com");
  assert.doesNotMatch(message.html, /<script>|<img src=x/);
  assert.match(message.html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});
