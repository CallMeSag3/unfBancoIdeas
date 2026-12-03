import { sendIdeaEmail } from "./email.mjs";

const departments = [
  "Finanzas",
  "Cartera",
  "TI",
  "Legal",
  "Innovación",
  "Recursos Humanos",
  "Jurídico",
];
const limits = { dept: 30, author: 100, title: 140, idea: 3000 };

function publishableKey(env) {
  return env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
}

function isUnifianzaEmail(email) {
  return typeof email === "string" &&
    /^[^@\s]+@unifianza\.com\.co$/i.test(email.trim());
}

export async function verifyEmployeeAccess(authorization, env) {
  const token = /^Bearer\s+(\S+)$/i.exec(authorization || "")?.[1];
  if (!token) {
    return {
      allowed: false,
      status: 401,
      message: "Inicia sesión con tu correo corporativo para continuar.",
    };
  }
  if (!env.SUPABASE_URL || !publishableKey(env)) {
    return {
      allowed: false,
      status: 503,
      message: "El acceso corporativo no está configurado.",
    };
  }

  const response = await fetch(`${env.SUPABASE_URL.replace(/\/+$/, "")}/auth/v1/user`, {
    headers: {
      apikey: publishableKey(env),
      Authorization: `Bearer ${token}`,
    },
  });
  if (response.status === 401 || response.status === 403) {
    return {
      allowed: false,
      status: 401,
      message: "Tu sesión no es válida o expiró. Vuelve a ingresar.",
    };
  }
  if (!response.ok) {
    throw new Error(`Supabase user verification failed (${response.status}).`);
  }

  const user = await response.json();
  if (!isUnifianzaEmail(user?.email) || !user?.email_confirmed_at) {
    return {
      allowed: false,
      status: 403,
      message: "El acceso requiere un correo verificado @unifianza.com.co.",
    };
  }
  return { allowed: true, email: user.email.trim().toLowerCase() };
}

function secretKey(env) {
  return env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY;
}

function hasDatabaseConfig(env) {
  return Boolean(env.SUPABASE_URL && secretKey(env));
}

function serviceHeaders(env, extraHeaders = {}) {
  const headers = { apikey: secretKey(env), ...extraHeaders };
  if (!env.SUPABASE_SECRET_KEY && env.SUPABASE_SERVICE_ROLE_KEY) {
    headers.Authorization = `Bearer ${secretKey(env)}`;
  }
  return headers;
}

export function config(env) {
  return {
    direct: Boolean(
      hasDatabaseConfig(env) &&
        publishableKey(env),
    ),
    supabase: env.SUPABASE_URL && publishableKey(env)
      ? { url: env.SUPABASE_URL, publishableKey: publishableKey(env) }
      : null,
  };
}

async function countIdeas(supabaseUrl, headers, status) {
  const query = new URLSearchParams({ select: "id" });
  if (status) query.set("status", `eq.${status}`);
  const response = await fetch(`${supabaseUrl}/rest/v1/ideas?${query}`, {
    method: "HEAD",
    headers,
  });
  if (!response.ok) {
    throw new Error(`Supabase count request failed (${response.status}).`);
  }

  const contentRange = response.headers.get("content-range");
  const countText = contentRange?.slice(contentRange.lastIndexOf("/") + 1);
  const count = Number(countText);
  if (!countText || !Number.isSafeInteger(count) || count < 0) {
    throw new Error("Supabase returned an invalid idea count.");
  }
  return count;
}

export async function getIdeaMetrics(env) {
  if (!hasDatabaseConfig(env)) {
    throw new Error("Supabase metrics are not configured.");
  }
  const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, "");
  const headers = serviceHeaders(env, { Prefer: "count=exact" });
  const [total, pending, accepted, inDevelopment] = await Promise.all([
    countIdeas(supabaseUrl, headers),
    countIdeas(supabaseUrl, headers, "pending"),
    countIdeas(supabaseUrl, headers, "accepted"),
    countIdeas(supabaseUrl, headers, "in_development"),
  ]);
  return { total, pending, accepted, inDevelopment };
}

function validateIdea(data) {
  const authorDept = data?.authorDept ?? data?.dept;
  return Boolean(
    data &&
      Object.entries(limits).every(
        ([key, limit]) =>
          typeof data[key] === "string" &&
          data[key].trim().length > 0 &&
          data[key].length <= limit,
      ) &&
      departments.includes(data.dept) &&
      departments.includes(authorDept),
  );
}

export async function submitIdea(data, env) {
  if (!validateIdea(data)) {
    return { status: 400, saved: false, message: "La información de la idea no es válida." };
  }
  if (!hasDatabaseConfig(env)) {
    return { status: 503, saved: false, message: "El registro de ideas no está configurado." };
  }

  const supabaseUrl = env.SUPABASE_URL.replace(/\/+$/, "");
  const headers = serviceHeaders(env, {
    "Content-Type": "application/json",
    Prefer: "return=minimal",
  });
  const submittedIdea = {
    dept: data.dept,
    authorDept: data.authorDept ?? data.dept,
    author: data.author.trim(),
    title: data.title.trim(),
    idea: data.idea.trim(),
  };
  const saved = await fetch(`${supabaseUrl}/rest/v1/ideas`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      dept: submittedIdea.dept,
      author_dept: submittedIdea.authorDept,
      author: submittedIdea.author,
      title: submittedIdea.title,
      idea: submittedIdea.idea,
      status: "pending",
    }),
  });
  if (!saved.ok) {
    return { status: 502, saved: false, message: "No se pudo guardar la idea. Inténtalo de nuevo." };
  }
  const notificationStatus = await sendIdeaEmail(submittedIdea, env);
  return { status: 202, saved: true, notificationStatus };
}
