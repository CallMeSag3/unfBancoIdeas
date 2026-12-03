const recipients = [
  "anton.patrignani@unifianza.com.co",
  "olga.angarita@unifianza.com.co",
];

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

export function createIdeaEmail(data, from) {
  const title = data.title.replace(/[\r\n]+/g, " ");
  const author = escapeHtml(data.author);
  const authorDepartment = escapeHtml(data.authorDept || data.dept);
  const targetDepartment = escapeHtml(data.dept);
  const escapedTitle = escapeHtml(title);
  const idea = escapeHtml(data.idea).replace(/\r?\n/g, "<br>");
  const ideaText = data.idea.replace(/\r\n/g, "\n");

  return {
    from,
    to: recipients,
    subject: `[Unova] ${title}`,
    text: `Nueva idea recibida\n\n${title}\n\n${ideaText}\n\nEnviada por ${data.author}\nDepartamento de quien propone: ${data.authorDept || data.dept}\nDepartamento asignado: ${data.dept}`,
    html: `<!doctype html>
<html lang="es">
  <body style="margin:0;background:#f5f7f8;font-family:Arial,Helvetica,sans-serif;color:#19354d">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;width:100%;background:#fff;border:1px solid #dce3e6;border-radius:12px">
          <tr><td style="padding:32px">
            <p style="margin:0;color:#477952;font-size:12px;font-weight:bold;letter-spacing:2px">UNOVA · INNOVACIÓN</p>
            <h1 style="margin:16px 0;color:#19354d;font-size:28px">Nueva idea recibida</h1>
            <p style="margin:0;color:#536978;font-size:15px;line-height:24px">Se recibió una propuesta en el Banco de ideas de Unifianza.</p>
            <hr style="margin:24px 0;border:0;border-top:1px solid #e2e8eb">
            <p style="margin:0 0 5px;color:#6b7b84;font-size:12px">TÍTULO</p>
            <h2 style="margin:0 0 20px;color:#19354d;font-size:20px">${escapedTitle}</h2>
            <p style="margin:0 0 5px;color:#6b7b84;font-size:12px">PROPUESTA</p>
            <p style="margin:0;color:#304b5b;font-size:15px;line-height:24px">${idea}</p>
            <hr style="margin:24px 0;border:0;border-top:1px solid #e2e8eb">
            <p style="margin:0;color:#536978;font-size:14px;line-height:22px">Enviada por ${author}</p>
            <p style="margin:5px 0 0;color:#536978;font-size:14px;line-height:22px">Departamento de quien propone: ${authorDepartment}</p>
            <p style="margin:5px 0 0;color:#536978;font-size:14px;line-height:22px">Departamento asignado: ${targetDepartment}</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
  };
}

export async function sendIdeaEmail(data, env) {
  if (!env.SMTP2GO_API_KEY || !env.SMTP2GO_FROM) return "not_configured";

  try {
    const email = createIdeaEmail(data, env.SMTP2GO_FROM);
    const response = await fetch("https://api.smtp2go.com/v3/email/send", {
      method: "POST",
      headers: {
        "X-Smtp2go-Api-Key": env.SMTP2GO_API_KEY,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        sender: email.from,
        to: email.to,
        subject: email.subject,
        html_body: email.html,
        text_body: email.text,
        fastaccept: false,
      }),
    });
    if (!response.ok) {
      console.error("SMTP2GO rejected idea notification:", response.status);
      return "failed";
    }
    const result = await response.json();
    if (result.data?.failed > 0 || result.data?.succeeded !== 1) {
      console.error("SMTP2GO did not accept idea notification:", response.status);
      return "failed";
    }
    return "sent";
  } catch (error) {
    console.error("SMTP2GO idea notification failed:", error);
    return "failed";
  }
}
