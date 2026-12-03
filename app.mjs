import express from "express";
import { fileURLToPath } from "node:url";
import { config, getIdeaMetrics, submitIdea, verifyEmployeeAccess } from "./src/api.mjs";

const app = express();
const root = fileURLToPath(new URL(".", import.meta.url));

app.disable("x-powered-by");
app.use((request, response, next) => {
  response.set({
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  next();
});
app.use(express.json({ limit: "20kb", type: "application/json" }));

async function requireEmployee(request, response) {
  try {
    const result = await verifyEmployeeAccess(request.get("authorization"), process.env);
    if (!result.allowed) {
      response.status(result.status).json({ message: result.message });
      return false;
    }
    return true;
  } catch (error) {
    console.error("Employee access verification failed:", error);
    response.status(502).json({ message: "No pudimos verificar tu sesión. Inténtalo de nuevo." });
    return false;
  }
}

app.get("/api/config", (request, response) => {
  response.set("Cache-Control", "no-store").json(config(process.env));
});

app.get("/api/metrics", async (request, response) => {
  response.set("Cache-Control", "no-store");
  if (!(await requireEmployee(request, response))) return;
  if (!config(process.env).direct) {
    return response.status(503).json({ message: "Los indicadores no están configurados." });
  }
  try {
    return response.json(await getIdeaMetrics(process.env));
  } catch (error) {
    console.error("Idea metrics failed:", error);
    return response.status(502).json({ message: "No pudimos cargar los indicadores." });
  }
});

app.post("/api/ideas", async (request, response) => {
  let originHost = "";
  try {
    originHost = new URL(request.get("origin")).host;
  } catch {
    return response.status(403).json({ saved: false, message: "Origen de solicitud no permitido." });
  }
  if (originHost !== request.get("host")) {
    return response.status(403).json({ saved: false, message: "Origen de solicitud no permitido." });
  }
  if (!(await requireEmployee(request, response))) return;
  try {
    const result = await submitIdea(request.body, process.env);
    return response.status(result.status).json(result);
  } catch (error) {
    console.error("Idea submission failed:", error);
    return response.status(502).json({
      saved: false,
      message: "No pudimos confirmar el registro. Inténtalo de nuevo.",
    });
  }
});

app.get("/admin", (request, response) => {
  response.sendFile(`${root}/public/admin.html`);
});
app.use(express.static(`${root}/public`, { index: "index.html", dotfiles: "deny" }));

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  const status = error.status || error.statusCode || 500;
  console.error("Request failed:", error);
  if (request.path.startsWith("/api/")) {
    const message = status === 413
      ? "La solicitud supera el tamaño permitido."
      : status === 400
        ? "El cuerpo de la solicitud no es JSON válido."
        : "No pudimos procesar la solicitud.";
    return response.status(status).json({ saved: false, message });
  }
  return response.status(status).send("No se pudo procesar la solicitud.");
});

export default app;
