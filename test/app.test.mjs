import assert from "node:assert/strict";
import { once } from "node:events";
import test, { after, before } from "node:test";
import app from "../app.mjs";

let server;
let origin;

before(async () => {
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (!server) return;
  const closed = once(server, "close");
  server.close();
  await closed;
});

test("Express serves the public app and admin entry point", async () => {
  const [home, admin, favicon] = await Promise.all([
    fetch(origin),
    fetch(`${origin}/admin`),
    fetch(`${origin}/unovaStar.ico`),
  ]);
  assert.equal(home.status, 200);
  assert.equal(admin.status, 200);
  const [homeHtml, adminHtml] = await Promise.all([home.text(), admin.text()]);
  assert.match(adminHtml, /admin-root/);
  assert.match(homeHtml, /href="\/unovaStar\.ico"/);
  assert.match(homeHtml, /name="authorDept"/);
  assert.match(homeHtml, /id="same-department" type="checkbox" checked/);
  assert.match(homeHtml, /id="assigned-department-field" class="wide" hidden/);
  const challengesStart = homeHtml.indexOf('class="challenges"');
  const ideaFormStart = homeHtml.indexOf('class="formbox" id="enviar"');
  assert.ok(challengesStart >= 0 && challengesStart < ideaFormStart);
  assert.match(homeHtml, /Ineficiencia en procesos/);
  assert.match(homeHtml, /Alta dispersión de datos/);
  assert.match(homeHtml, /Mejorar la experiencia de usuarios/);
  assert.match(homeHtml, /Exploración de nuevos mercados/);
  assert.equal([...homeHtml.matchAll(/class="challenge-icon"/g)].length, 4);
  assert.equal([...homeHtml.matchAll(/<svg viewBox="0 0 24 24" aria-hidden="true">/g)].length, 4);
  assert.match(adminHtml, /href="\/unovaStar\.ico"/);
  assert.equal(favicon.status, 200);

  const frontend = await fetch(`${origin}/app.js`).then((response) => response.text());
  assert.match(frontend, /Filtrar por departamento asignado/);
  assert.match(frontend, /Propuestas por departamento asignado/);
  assert.match(frontend, /Departamento de origen/);
});

test("Express exposes public config and requires a session for private endpoints", async () => {
  const config = await fetch(`${origin}/api/config`);
  assert.equal(config.status, 200);
  assert.equal((await config.json()).direct, false);

  const metrics = await fetch(`${origin}/api/metrics`);
  assert.equal(metrics.status, 401);

  const unauthenticated = await fetch(`${origin}/api/ideas`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: "{}",
  });
  assert.equal(unauthenticated.status, 401);

  const rejected = await fetch(`${origin}/api/ideas`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: "https://attacker.example",
    },
    body: "{}",
  });
  assert.equal(rejected.status, 403);
});

test("Express requires an employee session for same-origin idea submissions", async () => {
  const response = await fetch(`${origin}/api/ideas`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Origin: origin,
    },
    body: JSON.stringify({ dept: "Otro" }),
  });
  assert.equal(response.status, 401);
});
