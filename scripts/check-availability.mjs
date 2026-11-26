// Public readiness only: no cookies, passwords, library contents or API keys.
const endpoint = "https://ailu-y-tomy.onrender.com/api/health";
let healthy = false;
for (let attempt = 1; attempt <= 5; attempt++) {
  try {
    const response = await fetch(endpoint, {
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("HTTP " + response.status);
    }
    const result = await response.json();
    if (result.status !== "ok") throw new Error("Estado no disponible");
    console.log("El sitio y su base de datos responden correctamente.");
    healthy = true;
    break;
  } catch {
    console.log("Comprobación " + attempt + "/5 sin respuesta saludable.");
    if (attempt < 5) await new Promise(resolve => setTimeout(resolve, 15_000));
  }
}
if (!healthy) {
  console.error("El sitio requiere revisión: comprobar Supabase y Render. No se modificó contenido.");
  process.exitCode = 1;
}
