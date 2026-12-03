import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";

const $ = (selector) => document.querySelector(selector);
const adminEmails = [
  "anton.patrignani@unifianza.com.co",
  "olga.angarita@unifianza.com.co",
];
const statuses = [
  ["pending", "En espera"],
  ["accepted", "Aceptada"],
  ["in_development", "En desarrollo"],
  ["rejected", "Rechazada"],
];

function AdminApp() {
  const [client, setClient] = useState(null);
  const [session, setSession] = useState(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginBusy, setLoginBusy] = useState(false);
  const [error, setError] = useState("");
  const [ideas, setIdeas] = useState([]);
  const [counts, setCounts] = useState({});
  const [loadingIdeas, setLoadingIdeas] = useState(false);
  const [savingId, setSavingId] = useState("");
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    let subscription;
    fetch("/api/config")
      .then((response) => {
        if (!response.ok) throw new Error("No se pudo cargar la configuración.");
        return response.json();
      })
      .then((config) => {
        if (!config.supabase?.url || !config.supabase?.publishableKey) {
          throw new Error("El acceso administrativo aún no está configurado.");
        }
        const supabase = createClient(config.supabase.url, config.supabase.publishableKey);
        const auth = supabase.auth.onAuthStateChange((_event, currentSession) => {
          if (active) setSession(currentSession);
        });
        subscription = auth.data.subscription;
        return supabase.auth.getSession().then(({ data, error: sessionError }) => {
          if (sessionError) throw sessionError;
          if (active) {
            setClient(supabase);
            setSession(data.session);
          }
        });
      })
      .catch((cause) => {
        if (active) setError(cause.message || "No se pudo iniciar el panel.");
      })
      .finally(() => {
        if (active) setLoadingConfig(false);
      });
    return () => {
      active = false;
      subscription?.unsubscribe();
    };
  }, []);

  const isAdmin = adminEmails.includes(session?.user?.email?.toLowerCase());

  async function loadIdeas() {
    if (!client || !isAdmin) return;
    setLoadingIdeas(true);
    setError("");
    const [listResult, ...countResults] = await Promise.all([
      client
        .from("ideas")
        .select("id, dept, author, title, idea, status, created_at")
        .order("created_at", { ascending: false })
        .limit(500),
      ...statuses.map(([status]) =>
        client.from("ideas").select("id", { count: "exact", head: true }).eq("status", status),
      ),
    ]);
    setLoadingIdeas(false);
    if (listResult.error) {
      setError("No se pudieron cargar las ideas. Revisa la conexión y los permisos de Supabase.");
      return;
    }
    const nextCounts = {};
    countResults.forEach((result, index) => {
      if (result.error) {
        setError("No se pudieron cargar las métricas. Revisa los permisos de Supabase.");
      } else {
        nextCounts[statuses[index][0]] = result.count ?? 0;
      }
    });
    setIdeas(listResult.data ?? []);
    setCounts(nextCounts);
  }

  useEffect(() => {
    if (isAdmin) loadIdeas();
  }, [client, isAdmin]);

  async function signIn(event) {
    event.preventDefault();
    if (!client) return;
    setLoginBusy(true);
    setError("");
    const { data, error: signInError } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setLoginBusy(false);
    if (signInError) {
      setError("No se pudo iniciar sesión. Verifica tu correo y contraseña.");
      return;
    }
    if (!adminEmails.includes(data.user?.email?.toLowerCase())) {
      await client.auth.signOut();
      setError("Esta cuenta no tiene acceso al centro de administración.");
    }
  }

  async function changeStatus(id, status) {
    setSavingId(id);
    setError("");
    const { error: updateError } = await client
      .from("ideas")
      .update({ status })
      .eq("id", id);
    setSavingId("");
    if (updateError) {
      setError("No se pudo actualizar el estado. Inténtalo de nuevo.");
      return;
    }
    await loadIdeas();
  }

  async function signOut() {
    const { error: signOutError } = await client.auth.signOut();
    if (signOutError) setError("No se pudo cerrar sesión. Inténtalo de nuevo.");
  }

  const visibleIdeas = ideas.filter((item) => {
    const matchesStatus = filter === "all" || item.status === filter;
    const query = search.trim().toLowerCase();
    const matchesSearch =
      !query ||
      [item.title, item.author, item.dept, item.idea].some((value) =>
        value.toLowerCase().includes(query),
      );
    return matchesStatus && matchesSearch;
  });
  const total = Object.values(counts).reduce((sum, value) => sum + value, 0);

  if (loadingConfig) {
    return <main className="admin-loading" aria-live="polite">Cargando centro de administración…</main>;
  }

  if (!session || !isAdmin) {
    return (
      <main className="admin-login-wrap">
        <a className="admin-back" href="/">← Volver al Banco de ideas</a>
        <section className="admin-login">
          <div className="admin-brand">UNOVA <span>·</span> INNOVACIÓN</div>
          <div className="admin-eyebrow">ACCESO RESTRINGIDO</div>
          <h1>Centro de administración</h1>
          <p>Inicia sesión con tu cuenta autorizada de Unifianza para gestionar las ideas.</p>
          <form onSubmit={signIn}>
            <label>
              Correo corporativo
              <input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </label>
            <label>
              Contraseña
              <input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </label>
            {error && <p className="admin-error" role="alert">{error}</p>}
            <button disabled={!client || loginBusy}>
              {loginBusy ? "Ingresando…" : "Iniciar sesión"}
            </button>
          </form>
          <small>El acceso es exclusivo para usuarios autorizados.</small>
        </section>
      </main>
    );
  }

  return (
    <div className="admin-layout">
      <header className="admin-header">
        <a className="admin-brand" href="/">UNOVA <span>·</span> INNOVACIÓN</a>
        <div className="admin-user">
          <span>{session.user.email}</span>
          <button className="admin-signout" onClick={signOut}>Cerrar sesión</button>
        </div>
      </header>
      <main className="admin-main">
        <a className="admin-back" href="/">← Banco de ideas</a>
        <div className="admin-heading">
          <div>
            <div className="admin-eyebrow">PANEL DE INNOVACIÓN</div>
            <h1>Centro de administración</h1>
            <p>Revisa las propuestas y acompaña cada iniciativa hasta su implementación.</p>
          </div>
          <button className="admin-refresh" onClick={loadIdeas} disabled={loadingIdeas}>
            {loadingIdeas ? "Actualizando…" : "↻ Actualizar"}
          </button>
        </div>
        {error && <p className="admin-error admin-notice" role="alert">{error}</p>}
        <section className="admin-metrics" aria-label="Resumen de iniciativas">
          <article><span>Total de ideas</span><strong>{total}</strong></article>
          <article><span>En espera</span><strong>{counts.pending ?? "—"}</strong></article>
          <article><span>Aceptadas</span><strong>{counts.accepted ?? "—"}</strong></article>
          <article><span>En desarrollo</span><strong>{counts.in_development ?? "—"}</strong></article>
          <article><span>Rechazadas</span><strong>{counts.rejected ?? "—"}</strong></article>
        </section>
        <section className="admin-list">
          <div className="admin-list-heading">
            <div>
              <h2>Ideas recibidas</h2>
              <p>{visibleIdeas.length} solicitudes visibles · últimas 500</p>
            </div>
            <div className="admin-filters">
              <input
                type="search"
                aria-label="Buscar ideas"
                placeholder="Buscar ideas…"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
              <select aria-label="Filtrar por estado" value={filter} onChange={(event) => setFilter(event.target.value)}>
                <option value="all">Todos los estados</option>
                {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </div>
          </div>
          {loadingIdeas ? (
            <p className="admin-empty">Cargando propuestas…</p>
          ) : visibleIdeas.length === 0 ? (
            <p className="admin-empty">No hay ideas para mostrar con estos filtros.</p>
          ) : (
            <div className="admin-table-wrap">
              <table>
                <thead>
                  <tr><th>Idea</th><th>Colaborador</th><th>Departamento</th><th>Fecha</th><th>Estado</th></tr>
                </thead>
                <tbody>
                  {visibleIdeas.map((item) => (
                    <tr key={item.id}>
                      <td className="admin-idea">
                        <strong>{item.title}</strong>
                        <details><summary>Ver propuesta</summary><p>{item.idea}</p></details>
                      </td>
                      <td>{item.author}</td>
                      <td>{item.dept}</td>
                      <td>{new Date(item.created_at).toLocaleDateString("es-CO")}</td>
                      <td>
                        <select
                          aria-label={`Estado de ${item.title}`}
                          value={item.status}
                          disabled={savingId === item.id}
                          onChange={(event) => changeStatus(item.id, event.target.value)}
                        >
                          {statuses.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

if (location.pathname.startsWith("/admin")) {
  createRoot(document.querySelector("#admin-root")).render(<AdminApp />);
} else {
  const labels = ["Ideas recibidas", "En revisión", "Iniciativas aprobadas", "Implementadas"];
  const details = ["Total de propuestas", "Pendientes de evaluación", "Con aprobación de Innovación", "Mejoras puestas en marcha"];
  const icons = [
    "M3 8l9-5 9 5v10l-9 4-9-4z M3 8l9 5 9-5 M12 13v9",
    "M12 3a9 9 0 1 0 .1 0 M12 7v6l4 2",
    "M12 3l8 3v6q0 6-8 10-8-4-8-10V6z M8 12l3 3 5-6",
    "M4 20v-6h4v6z M10 20V9h4v11z M16 20V4h4v16z",
  ];
  const colors = [["#e6effa", "#315d94"], ["#fff2d8", "#9a6613"], ["#e3f2e3", "#377451"], ["#ece9fa", "#6856a3"]];
  const root = createRoot($("#cards"));
  function render(values) {
    root.render(labels.map((label, index) => (
      <article className="card" key={label}>
        <span className="icon" style={{ background: colors[index][0], color: colors[index][1] }}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[index]} /></svg>
        </span>
        <strong>{values?.[index] ?? "—"}</strong>
        <b>{label}</b><hr /><small>{details[index]}</small>
      </article>
    )));
  }
  render();
  let direct = false;
  fetch("/api/config").then((response) => response.json()).then((config) => {
    render(config.metrics);
    if (config.metrics && $("#source")) $("#source").textContent = "Cifras reportadas por Innovación";
    direct = config.direct;
    if (direct) $("#submit").textContent = "Enviar idea";
  }).catch(() => {});

  const slides = [
    ["Banco de", "ideas.", "Un espacio para transformar tus propuestas en mejoras para Unifianza."],
    ["Mejores", "procesos.", "¿Qué tarea repetitiva podríamos simplificar en tu departamento?"],
    ["Nuevas", "soluciones.", "Comparte una propuesta que mejore la experiencia de nuestros clientes."],
  ];
  let slide = 0;
  function move(step) {
    slide = (slide + step + 3) % 3;
    const [first, second, copy] = slides[slide];
    $("h1").replaceChildren(first + " ", Object.assign(document.createElement("em"), { textContent: second }));
    $(".copy p").textContent = copy;
    $("#count").textContent = `0${slide + 1} / 03`;
  }
  const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
  let paused = motionPreference.matches;
  let timer;
  function restartCarousel() {
    clearInterval(timer);
    const toggle = $("#autoplay");
    toggle.textContent = paused ? "▷" : "Ⅱ";
    toggle.setAttribute("aria-label", paused ? "Reanudar carrusel" : "Pausar carrusel");
    if (!paused && !document.hidden) timer = setInterval(() => move(1), 5000);
  }
  $("#autoplay").onclick = () => { paused = !paused; restartCarousel(); };
  for (const [id, step] of [["#prev", -1], ["#next", 1]]) {
    $(id).onclick = () => { move(step); restartCarousel(); };
  }
  document.addEventListener("visibilitychange", restartCarousel);
  motionPreference.addEventListener("change", (event) => { paused = event.matches; restartCarousel(); });
  restartCarousel();
  for (const department of ["Finanzas", "Cartera", "TI", "Legal", "Innovación", "Recursos Humanos", "Jurídico"]) {
    $("select[name=dept]").add(new Option(department, department));
  }
  $("form").onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries([...new FormData(event.target)].map(([key, value]) => [key, value.trim()]));
    if (Object.values(data).some((value) => !value)) {
      $("#status").textContent = "Completa todos los campos antes de continuar.";
      return;
    }
    if (!direct) {
      location.href = "mailto:anton.patrignani@unifianza.com.co,olga.angarita@unifianza.com.co?subject=" +
        encodeURIComponent("[Unova] " + data.title) + "&body=" +
        encodeURIComponent(data.author + " · " + data.dept + "\n\n" + data.idea);
      $("#status").textContent = "Confirma el envío en tu aplicación de correo. Puedes volver aquí para editar tu propuesta.";
      return;
    }
    $("#submit").disabled = true;
    try {
      const response = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok && !result.saved) throw new Error(result.message || "No pudimos registrar tu idea.");
      event.target.reset();
      $("#status").textContent = {
        sent: "¡Gracias! Tu idea quedó registrada y enviada a Innovación y TI.",
        failed: "Tu idea quedó registrada, pero no se pudo enviar el correo. El equipo de Innovación puede verla en el panel.",
        not_configured: "¡Gracias! Tu idea quedó registrada. Las notificaciones por correo aún no están configuradas.",
      }[result.notificationStatus] || "¡Gracias! Tu idea quedó registrada.";
    } catch (cause) {
      $("#status").textContent = cause.message || "No pudimos confirmar el envío. Tu propuesta sigue en el formulario.";
    } finally {
      $("#submit").disabled = false;
    }
  };
}
