import assert from "node:assert/strict";
import test from "node:test";
import {
  config,
  getIdeaMetrics,
  submitIdea,
  verifyEmployeeAccess,
} from "../src/api.mjs";
import { createIdeaEmail } from "../src/email.mjs";

const env = {
  SUPABASE_URL: "https://ideas-example.supabase.co",
  SUPABASE_PUBLISHABLE_KEY: "sb_publishable_public-key",
  SUPABASE_SECRET_KEY: "sb_secret_server-only-key",
};
const idea = {
  dept: "TI",
  authorDept: "Finanzas",
  author: "Ana Pérez",
  title: "Automatizar una tarea",
  idea: "Propongo automatizar este proceso.",
};

test("public configuration exposes only the Supabase publishable key", () => {
  const result = config(env);
  assert.equal(result.direct, true);
  assert.deepEqual(result.supabase, {
    url: env.SUPABASE_URL,
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY,
  });
  assert.equal(JSON.stringify(result).includes(env.SUPABASE_SECRET_KEY), false);
});

test("requires a confirmed Unifianza email for employee access", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  const users = [
    { email: "empleado@unifianza.com.co", email_confirmed_at: "2026-12-03T00:00:00Z" },
    { email: "empleado@gmail.com", email_confirmed_at: "2026-12-03T00:00:00Z" },
    { email: "empleado@unifianza.com.co", email_confirmed_at: null },
  ];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return new Response(JSON.stringify(users[requests.length - 1]), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const allowed = await verifyEmployeeAccess("Bearer valid-session-token", env);
  assert.deepEqual(allowed, { allowed: true, email: "empleado@unifianza.com.co" });
  assert.equal(requests[0].url, `${env.SUPABASE_URL}/auth/v1/user`);
  assert.equal(requests[0].options.headers.apikey, env.SUPABASE_PUBLISHABLE_KEY);
  assert.equal(
    requests[0].options.headers.Authorization,
    "Bearer valid-session-token",
  );

  const rejected = await verifyEmployeeAccess("Bearer another-session-token", env);
  assert.equal(rejected.allowed, false);
  assert.equal(rejected.status, 403);

  const unconfirmed = await verifyEmployeeAccess("Bearer unconfirmed-session-token", env);
  assert.equal(unconfirmed.allowed, false);
  assert.equal(unconfirmed.status, 403);
});

test("requires a bearer token before contacting Supabase Auth", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("Missing tokens must not call Supabase");
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await verifyEmployeeAccess(undefined, env);
  assert.equal(result.allowed, false);
  assert.equal(result.status, 401);
});

test("returns exact aggregate counts without exposing idea rows or the secret key", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    const status = new URL(url).searchParams.get("status");
    const count = {
      null: 7,
      "eq.pending": 2,
      "eq.accepted": 1,
      "eq.in_development": 3,
    }[status] ?? 0;
    return new Response(null, {
      status: 200,
      headers: { "content-range": `*/${count}` },
    });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await getIdeaMetrics(env);
  assert.deepEqual(result, { total: 7, pending: 2, accepted: 1, inDevelopment: 3 });
  assert.equal(requests.length, 4);
  assert.ok(requests.every(({ options }) => options.method === "HEAD"));
  assert.ok(requests.every(({ options }) =>
    options.headers.apikey === env.SUPABASE_SECRET_KEY &&
    options.headers.Authorization === undefined &&
    options.headers.Prefer === "count=exact"
  ));
});

test("fails explicitly when Supabase cannot return metric counts", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(null, { status: 503 });
  t.after(() => { globalThis.fetch = originalFetch; });

  await assert.rejects(getIdeaMetrics(env), /Supabase count request failed \(503\)/);
});

test("rejects invalid departments without making external requests", async (t) => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => assert.fail("Invalid ideas must not be sent");
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await submitIdea({ ...idea, dept: "Otro" }, env);
  assert.equal(result.status, 400);
  assert.equal(result.saved, false);

  const invalidAuthorDepartment = await submitIdea(
    { ...idea, authorDept: "Otro" },
    env,
  );
  assert.equal(invalidAuthorDepartment.status, 400);
  assert.equal(invalidAuthorDepartment.saved, false);
});

test("saves ideas and skips email when SMTP2GO is not configured", async (t) => {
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
  assert.equal(requests[0].options.headers.apikey, env.SUPABASE_SECRET_KEY);
  assert.equal(requests[0].options.headers.Authorization, undefined);
  assert.deepEqual(JSON.parse(requests[0].options.body), {
    dept: "TI",
    author_dept: "Finanzas",
    author: "Ana Pérez",
    title: "Automatizar una tarea",
    idea: "Propongo automatizar este proceso.",
    status: "pending",
  });
});

test("supports the legacy Supabase keys while migrating", async (t) => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), options };
    return new Response(null, { status: 201 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const legacyEnv = {
    SUPABASE_URL: env.SUPABASE_URL,
    SUPABASE_ANON_KEY: "legacy-anon-key",
    SUPABASE_SERVICE_ROLE_KEY: "legacy-service-role-key",
  };
  assert.deepEqual(config(legacyEnv).supabase, {
    url: env.SUPABASE_URL,
    publishableKey: legacyEnv.SUPABASE_ANON_KEY,
  });
  await submitIdea(idea, legacyEnv);
  assert.equal(request.options.headers.apikey, legacyEnv.SUPABASE_SERVICE_ROLE_KEY);
  assert.equal(
    request.options.headers.Authorization,
    `Bearer ${legacyEnv.SUPABASE_SERVICE_ROLE_KEY}`,
  );
});

test("saves first, then sends a branded notification through SMTP2GO", async (t) => {
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url: String(url), options });
    return requests.length === 1
      ? new Response(null, { status: 201 })
      : new Response(JSON.stringify({
          data: { succeeded: 1, failed: 0, failures: [], email_id: "smtp2go-email-id" },
        }), { status: 200 });
  };
  t.after(() => { globalThis.fetch = originalFetch; });

  const result = await submitIdea(idea, {
    ...env,
    SMTP2GO_API_KEY: "server-only-smtp2go-key",
    SMTP2GO_FROM: "anton.patrignani@unifianza.com.co",
  });
  assert.deepEqual(result, { status: 202, saved: true, notificationStatus: "sent" });
  assert.equal(requests.length, 2);
  assert.match(requests[0].url, /\/rest\/v1\/ideas$/);
  assert.equal(requests[1].url, "https://api.smtp2go.com/v3/email/send");
  assert.equal(requests[1].options.headers["X-Smtp2go-Api-Key"], "server-only-smtp2go-key");
  const message = JSON.parse(requests[1].options.body);
  assert.equal(message.sender, "anton.patrignani@unifianza.com.co");
  assert.deepEqual(message.to, [
    "anton.patrignani@unifianza.com.co",
    "olga.angarita@unifianza.com.co",
  ]);
  assert.equal(message.fastaccept, false);
  assert.match(message.html_body, /Nueva idea recibida/);
  assert.match(message.text_body, /Nueva idea recibida/);
  assert.match(message.text_body, /Departamento de quien propone: Finanzas/);
  assert.match(message.text_body, /Departamento asignado: TI/);
});

test("keeps a saved idea if SMTP2GO rejects the notification", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalError = console.error;
  let requests = 0;
  globalThis.fetch = async () => {
    requests += 1;
    return requests === 1
      ? new Response(null, { status: 201 })
      : new Response(JSON.stringify({
          data: { succeeded: 0, failed: 1, failures: ["Sender is not authorized"] },
        }), { status: 200 });
  };
  console.error = () => {};
  t.after(() => {
    globalThis.fetch = originalFetch;
    console.error = originalError;
  });

  const result = await submitIdea(idea, {
    ...env,
    SMTP2GO_API_KEY: "server-only-smtp2go-key",
    SMTP2GO_FROM: "anton.patrignani@unifianza.com.co",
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
