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

function hasDatabaseConfig(env) {
  return Boolean(env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY);
}

export function config(env) {
  let metrics = null;
  try {
    const values = JSON.parse(env.UNOVA_METRICS);
    if (
      Array.isArray(values) &&
      values.length === 4 &&
      values.every((value) => Number.isSafeInteger(value) && value >= 0)
    ) {
      metrics = values;
    }
  } catch {
    // Missing or malformed optional metrics fall back to the UI's empty state.
  }
  return {
    metrics,
    direct: Boolean(
      hasDatabaseConfig(env) &&
        env.SUPABASE_ANON_KEY,
    ),
    supabase: env.SUPABASE_URL && env.SUPABASE_ANON_KEY
      ? { url: env.SUPABASE_URL, anonKey: env.SUPABASE_ANON_KEY }
      : null,
  };
}

function validateIdea(data) {
  return Boolean(
    data &&
      Object.entries(limits).every(
        ([key, limit]) =>
          typeof data[key] === "string" &&
          data[key].trim().length > 0 &&
          data[key].length <= limit,
      ) &&
      departments.includes(data.dept),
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
  const serviceKey = env.SUPABASE_SERVICE_ROLE_KEY;
  const submittedIdea = {
    dept: data.dept,
    author: data.author.trim(),
    title: data.title.trim(),
    idea: data.idea.trim(),
  };
  const saved = await fetch(`${supabaseUrl}/rest/v1/ideas`, {
    method: "POST",
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      "Content-Type": "application/json",
      Prefer: "return=minimal",
    },
    body: JSON.stringify({
      ...submittedIdea,
      status: "pending",
    }),
  });
  if (!saved.ok) {
    return { status: 502, saved: false, message: "No se pudo guardar la idea. Inténtalo de nuevo." };
  }
  const notificationStatus = await sendIdeaEmail(submittedIdea, env);
  return { status: 202, saved: true, notificationStatus };
}
