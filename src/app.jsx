import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { createClient } from "@supabase/supabase-js";
import { createdAtBounds, dailyCountsForRange, dateInBogota, shiftDate } from "./analytics.mjs";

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
const departments = [
  "Finanzas",
  "Cartera",
  "TI",
  "Legal",
  "Innovación",
  "Recursos Humanos",
  "Jurídico",
];

function DailyIdeasChart({ data }) {
  if (!data.some((day) => day.count > 0)) {
    return <p className="admin-chart-empty">No hay propuestas en este rango.</p>;
  }

  const height = 270;
  const margin = { top: 18, right: 18, bottom: 42, left: 42 };
  const width = Math.max(700, data.length * 22);
  const plotWidth = width - margin.left - margin.right;
  const plotHeight = height - margin.top - margin.bottom;
  const step = plotWidth / data.length;
  const maxCount = Math.max(1, ...data.map((day) => day.count));
  const labelStep = Math.max(1, Math.ceil(data.length / 12));
  const yTicks = [...new Set([0, Math.ceil(maxCount / 2), maxCount])];
  const formatCount = new Intl.NumberFormat("es-CO");

  return (
    <div className="admin-chart-scroll">
      <svg
        className="admin-daily-chart"
        role="img"
        aria-label="Cantidad de propuestas creadas por día"
        viewBox={`0 0 ${width} ${height}`}
        style={{ width }}
      >
        {yTicks.map((tick) => {
          const y = margin.top + plotHeight - (tick / maxCount) * plotHeight;
          return (
            <g key={tick}>
              <line className="admin-chart-gridline" x1={margin.left} y1={y} x2={width - margin.right} y2={y} />
              <text className="admin-chart-axis-label" x={margin.left - 8} y={y + 4} textAnchor="end">
                {formatCount.format(tick)}
              </text>
            </g>
          );
        })}
        {data.map((day, index) => {
          const barWidth = Math.min(15, step * 0.68);
          const barHeight = (day.count / maxCount) * plotHeight;
          const x = margin.left + index * step + (step - barWidth) / 2;
          const y = margin.top + plotHeight - barHeight;
          const showLabel = index % labelStep === 0 || index === data.length - 1;
          return (
            <g key={day.date}>
              <title>{`${day.date}: ${formatCount.format(day.count)} propuestas`}</title>
              <rect className="admin-chart-bar" x={x} y={y} width={barWidth} height={barHeight} rx="3" />
              {showLabel && (
                <text className="admin-chart-axis-label" x={x + barWidth / 2} y={height - 13} textAnchor="middle">
                  {new Date(`${day.date}T12:00:00Z`).toLocaleDateString("es-CO", {
                    timeZone: "UTC",
                    day: "2-digit",
                    month: "short",
                  })}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function DepartmentChart({ data }) {
  const maxCount = Math.max(0, ...data.map((item) => item.count));
  if (!maxCount) return <p className="admin-chart-empty">No hay propuestas en este rango.</p>;

  return (
    <div className="admin-department-chart">
      {[...data].sort((a, b) => b.count - a.count).map(({ department, count }) => (
        <div className="admin-department-row" key={department}>
          <span>{department}</span>
          <div className="admin-department-track" aria-hidden="true">
            <span style={{ width: `${(count / maxCount) * 100}%` }} />
          </div>
          <strong>{count}</strong>
        </div>
      ))}
    </div>
  );
}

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
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [today] = useState(() => dateInBogota(new Date()));
  const [range, setRange] = useState(() => {
    const end = dateInBogota(new Date());
    return { from: shiftDate(end, -29), to: end };
  });
  const [fromDate, setFromDate] = useState(range.from);
  const [toDate, setToDate] = useState(range.to);
  const [dailyCounts, setDailyCounts] = useState([]);
  const [departmentCounts, setDepartmentCounts] = useState([]);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState("");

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
        .select("id, dept, author_dept, author, title, idea, status, created_at")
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

  async function loadAnalytics(from, to) {
    if (!client || !isAdmin) return;
    setLoadingAnalytics(true);
    setAnalyticsError("");
    try {
      const { start, end } = createdAtBounds(from, to);
      const pageSize = 500;
      const rows = [];
      let offset = 0;
      while (true) {
        const { data, error: queryError } = await client
          .from("ideas")
          .select("id, created_at, dept")
          .gte("created_at", start)
          .lt("created_at", end)
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + pageSize - 1);
        if (queryError) throw queryError;
        rows.push(...(data ?? []));
        if ((data?.length ?? 0) < pageSize) break;
        offset += pageSize;
      }

      const countsByDepartment = new Map(departments.map((department) => [department, 0]));
      for (const row of rows) {
        countsByDepartment.set(row.dept, (countsByDepartment.get(row.dept) ?? 0) + 1);
      }
      setDailyCounts(dailyCountsForRange(from, to, rows));
      setDepartmentCounts(
        departments.map((department) => ({
          department,
          count: countsByDepartment.get(department) ?? 0,
        })),
      );
    } catch (cause) {
      console.error("Could not load admin analytics:", cause);
      setDailyCounts([]);
      setDepartmentCounts([]);
      setAnalyticsError("No se pudieron cargar los dashboards. Revisa la conexión y los permisos de Supabase.");
    } finally {
      setLoadingAnalytics(false);
    }
  }

  useEffect(() => {
    if (isAdmin) loadIdeas();
  }, [client, isAdmin]);

  useEffect(() => {
    if (isAdmin) loadAnalytics(range.from, range.to);
  }, [client, isAdmin, range]);

  function applyAnalyticsRange(event) {
    event.preventDefault();
    if (!fromDate || !toDate || fromDate > toDate) {
      setAnalyticsError("Selecciona un rango de fechas válido.");
      return;
    }
    const days =
      (Date.parse(`${toDate}T12:00:00Z`) - Date.parse(`${fromDate}T12:00:00Z`)) / 86400000 + 1;
    if (days > 366) {
      setAnalyticsError("El rango máximo permitido es de 366 días.");
      return;
    }
    setAnalyticsError("");
    if (range.from === fromDate && range.to === toDate) {
      loadAnalytics(fromDate, toDate);
    } else {
      setRange({ from: fromDate, to: toDate });
    }
  }

  function refreshDashboard() {
    loadIdeas();
    loadAnalytics(range.from, range.to);
  }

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
    const matchesDepartment =
      departmentFilter === "all" || item.dept === departmentFilter;
    const matchesSearch =
      !query ||
      [item.title, item.author, item.author_dept, item.dept, item.idea]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(query));
    return matchesStatus && matchesDepartment && matchesSearch;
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
          <h1>Centro de administración</h1>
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
        <a className="admin-logo-lockup" href="/" aria-label="Unova y Unifianza, volver al Banco de ideas">
          <img src="/logo.png" alt="Unifianza" />
          <span className="admin-logo-divider" />
          <img src="/unova.png" alt="Unova" />
        </a>
        <div className="admin-user">
          <span>{session.user.email}</span>
          <button className="admin-signout" onClick={signOut}>Cerrar sesión</button>
        </div>
      </header>
      <main className="admin-main">
        <a className="admin-back" href="/">← Banco de ideas</a>
        <div className="admin-heading">
          <div>
            <h1>Centro de administración</h1>
          </div>
          <button className="admin-refresh" onClick={refreshDashboard} disabled={loadingIdeas || loadingAnalytics}>
            {loadingIdeas || loadingAnalytics ? "Actualizando…" : "↻ Actualizar"}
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
        <section className="admin-analytics" aria-labelledby="analytics-heading">
          <div className="admin-analytics-heading">
            <div>
              <h2 id="analytics-heading">Análisis de propuestas</h2>
            </div>
            <form className="admin-date-range" onSubmit={applyAnalyticsRange}>
              <label>
                Desde
                <input
                  type="date"
                  value={fromDate}
                  max={toDate || today}
                  onChange={(event) => setFromDate(event.target.value)}
                  required
                />
              </label>
              <label>
                Hasta
                <input
                  type="date"
                  value={toDate}
                  min={fromDate}
                  max={today}
                  onChange={(event) => setToDate(event.target.value)}
                  required
                />
              </label>
              <button type="submit" className="admin-range-button" disabled={loadingAnalytics}>
                Aplicar
              </button>
            </form>
          </div>
          <p className="admin-range-caption">
            Rango aplicado: {range.from} a {range.to} / máximo 366 días
          </p>
          {analyticsError && <p className="admin-error admin-notice" role="alert">{analyticsError}</p>}
          <div className="admin-analytics-grid">
            <section className="admin-chart-panel" aria-labelledby="daily-chart-heading">
              <div className="admin-chart-heading">
                <h3 id="daily-chart-heading">Propuestas creadas por día</h3>
              </div>
              {loadingAnalytics ? (
                <p className="admin-chart-empty">Cargando actividad…</p>
              ) : (
                <DailyIdeasChart data={dailyCounts} />
              )}
            </section>
            <section className="admin-chart-panel" aria-labelledby="department-chart-heading">
              <div className="admin-chart-heading">
                <h3 id="department-chart-heading">Propuestas por departamento asignado</h3>
              </div>
              {loadingAnalytics ? (
                <p className="admin-chart-empty">Cargando distribución…</p>
              ) : (
                <DepartmentChart data={departmentCounts} />
              )}
            </section>
          </div>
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
              <select
                aria-label="Filtrar por departamento asignado"
                value={departmentFilter}
                onChange={(event) => setDepartmentFilter(event.target.value)}
              >
                <option value="all">Todos los departamentos</option>
                {departments.map((department) => (
                  <option key={department} value={department}>{department}</option>
                ))}
              </select>
              <select
                aria-label="Filtrar por estado"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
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
                  <tr>
                    <th>Idea</th>
                    <th>Colaborador</th>
                    <th>Departamento de origen</th>
                    <th>Departamento asignado</th>
                    <th>Fecha</th>
                    <th>Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleIdeas.map((item) => (
                    <tr key={item.id}>
                      <td className="admin-idea">
                        <strong>{item.title}</strong>
                        <details><summary>Ver propuesta</summary><p>{item.idea}</p></details>
                      </td>
                      <td>{item.author}</td>
                      <td>{item.author_dept || "No especificado"}</td>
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
  let publicClient;
  let publicAppStarted = false;
  let accessEmail = "";

  function setAccessStatus(message, isError = false) {
    const status = $("#access-status");
    status.textContent = message;
    status.classList.toggle("error", isError);
  }

  function isUnifianzaEmail(email) {
    return typeof email === "string" &&
      /^[^@\s]+@unifianza\.com\.co$/i.test(email.trim());
  }

  function handlePublicSession(session) {
    const user = session?.user;
    if (!user) {
      $("#site-content").hidden = true;
      $("#access-gate").hidden = false;
      $("#employee-email").textContent = "";
      return;
    }

    if (!isUnifianzaEmail(user.email) || !user.email_confirmed_at) {
      $("#site-content").hidden = true;
      $("#access-gate").hidden = false;
      setAccessStatus("Solo puedes ingresar con un correo corporativo verificado de Unifianza.", true);
      void publicClient.auth.signOut();
      return;
    }

    $("#access-gate").hidden = true;
    $("#site-content").hidden = false;
    $("#employee-email").textContent = user.email;
    setAccessStatus("");
    if (!publicAppStarted) {
      publicAppStarted = true;
      initializePublicApp();
    }
  }

  async function sendAccessCode(event, button = $("#access-send-code")) {
    event?.preventDefault();
    const email = ($("#access-email").value || "").trim().toLowerCase();
    if (!isUnifianzaEmail(email)) {
      setAccessStatus("Ingresa un correo válido terminado en @unifianza.com.co.", true);
      return;
    }

    button.disabled = true;
    setAccessStatus("");
    try {
      const { error } = await publicClient.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: true },
      });
      if (error) throw error;
      accessEmail = email;
      $("#access-email-hint").textContent = `Enviamos un código a ${email}.`;
      $("#access-email-form").hidden = true;
      $("#access-code-form").hidden = false;
      $("#access-resend-code").hidden = false;
      $("#access-change-email").hidden = false;
      $("#access-code").value = "";
      $("#access-code").focus();
      setAccessStatus("Revisa también la carpeta de correo no deseado.");
    } catch (error) {
      setAccessStatus(error.message || "No se pudo enviar el código. Inténtalo de nuevo.", true);
    } finally {
      button.disabled = false;
    }
  }

  async function verifyAccessCode(event) {
    event.preventDefault();
    const token = $("#access-code").value.trim();
    if (!/^\d{6}$/.test(token)) {
      setAccessStatus("Ingresa el código de seis dígitos que recibiste.", true);
      return;
    }

    const button = $("#access-verify-code");
    button.disabled = true;
    setAccessStatus("");
    try {
      const { data, error } = await publicClient.auth.verifyOtp({
        email: accessEmail,
        token,
        type: "email",
      });
      if (error) throw error;
      if (!data.session) throw new Error("No se pudo iniciar la sesión. Solicita un nuevo código.");
      handlePublicSession(data.session);
    } catch (error) {
      setAccessStatus(error.message || "El código no es válido. Revísalo e inténtalo de nuevo.", true);
    } finally {
      button.disabled = false;
    }
  }

  async function getEmployeeHeaders() {
    const { data, error } = await publicClient.auth.getSession();
    if (error) throw error;
    if (!data.session?.access_token) {
      throw new Error("Tu sesión expiró. Vuelve a ingresar con tu correo corporativo.");
    }
    return { Authorization: `Bearer ${data.session.access_token}` };
  }

  $("#access-email-form").addEventListener("submit", sendAccessCode);
  $("#access-code-form").addEventListener("submit", verifyAccessCode);
  $("#access-resend-code").addEventListener("click", () => {
    void sendAccessCode(undefined, $("#access-resend-code"));
  });
  $("#access-change-email").addEventListener("click", () => {
    $("#access-code-form").hidden = true;
    $("#access-resend-code").hidden = true;
    $("#access-change-email").hidden = true;
    $("#access-email-form").hidden = false;
    $("#access-email").focus();
    setAccessStatus("");
  });
  $("#signout").addEventListener("click", async () => {
    const button = $("#signout");
    button.disabled = true;
    const { error } = await publicClient.auth.signOut();
    if (error) {
      setAccessStatus(error.message || "No se pudo cerrar la sesión.", true);
      button.disabled = false;
      return;
    }
    $("#access-email-form").hidden = false;
    $("#access-code-form").hidden = true;
    $("#access-resend-code").hidden = true;
    $("#access-change-email").hidden = true;
    $("#access-email").value = "";
    $("#access-code").value = "";
  });

  async function initializePublicAccess() {
    try {
      const response = await fetch("/api/config", { cache: "no-store" });
      if (!response.ok) throw new Error("No se pudo cargar la configuración de acceso.");
      const config = await response.json();
      if (!config.supabase?.url || !config.supabase?.publishableKey) {
        throw new Error("El acceso corporativo aún no está configurado.");
      }
      publicClient = createClient(config.supabase.url, config.supabase.publishableKey);
      publicClient.auth.onAuthStateChange((_event, session) => {
        handlePublicSession(session);
      });
      const { data, error } = await publicClient.auth.getSession();
      if (error) throw error;
      handlePublicSession(data.session);
    } catch (error) {
      setAccessStatus(error.message || "No se pudo iniciar el acceso corporativo.", true);
      $("#access-send-code").disabled = true;
    }
  }

  function initializePublicApp() {
  const labels = ["Ideas recibidas", "En revisión", "Iniciativas aprobadas", "En desarrollo"];
  const metricKeys = ["total", "pending", "accepted", "inDevelopment"];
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
        <strong>{values?.[metricKeys[index]] ?? "—"}</strong>
        <b>{label}</b>
      </article>
    )));
  }
  render();
  const canRefreshMetrics = () => !document.hidden && !$("#site-content").hidden;
  async function refreshMetrics() {
    try {
      const response = await fetch("/api/metrics", {
        cache: "no-store",
        headers: await getEmployeeHeaders(),
      });
      if (!response.ok) throw new Error("No se pudieron cargar los indicadores.");
      render(await response.json());
    } catch (cause) {
      console.error("Could not refresh idea metrics:", cause);
      $("#source").textContent = "No se pudieron actualizar los indicadores. Inténtalo más tarde.";
    }
  }
  refreshMetrics();
  setInterval(() => {
    if (canRefreshMetrics()) refreshMetrics();
  }, 30000);
  document.addEventListener("visibilitychange", () => {
    if (canRefreshMetrics()) refreshMetrics();
  });

  let direct = false;
  fetch("/api/config").then((response) => response.json()).then((config) => {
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
    $("#site-content h1").replaceChildren(first + " ", Object.assign(document.createElement("em"), { textContent: second }));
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
  for (const selector of ['select[name="authorDept"]', 'select[name="dept"]']) {
    for (const department of departments) {
      $(selector).add(new Option(department, department));
    }
  }
  const sameDepartment = $("#same-department");
  const targetDepartment = $('select[name="dept"]');
  const targetDepartmentField = $("#assigned-department-field");
  function syncTargetDepartment() {
    targetDepartmentField.hidden = sameDepartment.checked;
    targetDepartment.disabled = sameDepartment.checked;
    targetDepartment.required = !sameDepartment.checked;
    if (sameDepartment.checked) targetDepartment.value = "";
  }
  sameDepartment.addEventListener("change", syncTargetDepartment);
  syncTargetDepartment();
  $("#idea-form").onsubmit = async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(
      [...new FormData(event.target)].map(([key, value]) => [key, value.trim()]),
    );
    data.dept = sameDepartment.checked ? data.authorDept : data.dept;
    if (Object.values(data).some((value) => !value)) {
      $("#status").textContent = "Completa todos los campos antes de continuar.";
      return;
    }
    if (!direct) {
      location.href = "mailto:anton.patrignani@unifianza.com.co,olga.angarita@unifianza.com.co?subject=" +
        encodeURIComponent("[Unova] " + data.title) + "&body=" +
        encodeURIComponent(
          `${data.author} · ${data.authorDept}\nDepartamento asignado: ${data.dept}\n\n${data.idea}`,
        );
      $("#status").textContent = "Confirma el envío en tu aplicación de correo. Puedes volver aquí para editar tu propuesta.";
      return;
    }
    $("#submit").disabled = true;
    try {
      const response = await fetch("/api/ideas", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...await getEmployeeHeaders(),
        },
        body: JSON.stringify(data),
      });
      const result = await response.json();
      if (!response.ok && !result.saved) throw new Error(result.message || "No pudimos registrar tu idea.");
      event.target.reset();
      syncTargetDepartment();
      $("#status").textContent = {
        sent: "¡Gracias! Tu idea quedó registrada y enviada a Innovación y TI.",
        failed: "Tu idea quedó registrada, pero no se pudo enviar el correo. El equipo de Innovación puede verla en el panel.",
        not_configured: "¡Gracias! Tu idea quedó registrada. Las notificaciones por correo aún no están configuradas.",
      }[result.notificationStatus] || "¡Gracias! Tu idea quedó registrada.";
      await refreshMetrics();
    } catch (cause) {
      $("#status").textContent = cause.message || "No pudimos confirmar el envío. Tu propuesta sigue en el formulario.";
    } finally {
      $("#submit").disabled = false;
    }
  };
  }

  initializePublicAccess();
}
