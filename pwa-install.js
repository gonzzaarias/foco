(() => {
  const standalone = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  let installPrompt = null;

  const isIOS = () =>
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

  const createDialog = () => {
    let dialog = document.querySelector(".pwa-install-modal");
    if (dialog) return dialog;

    dialog = document.createElement("dialog");
    dialog.className = "pwa-install-modal";
    dialog.setAttribute("aria-labelledby", "pwa-install-title");
    dialog.innerHTML = `
      <div class="pwa-install-modal-header">
        <div>
          <h2 id="pwa-install-title">Instalá Tramo en tu celular</h2>
          <p data-pwa-install-copy></p>
        </div>
        <button class="pwa-install-close" type="button" aria-label="Cerrar">×</button>
      </div>
      <ol data-pwa-install-steps></ol>
      <div class="pwa-install-actions">
        <a class="pwa-install-open" href="/web/">Abrir Tramo Web</a>
      </div>
      <p class="pwa-install-modal-note">La instalación agrega un acceso en tu pantalla de inicio. Tus datos no se sincronizan automáticamente con la app de escritorio.</p>
    `;
    document.body.append(dialog);
    dialog.querySelector(".pwa-install-close").addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) dialog.close();
    });
    return dialog;
  };

  const showGuide = () => {
    const dialog = createDialog();
    const copy = dialog.querySelector("[data-pwa-install-copy]");
    const steps = dialog.querySelector("[data-pwa-install-steps]");

    if (isIOS()) {
      copy.textContent = "En iPhone o iPad, agregala desde el menú Compartir:";
      steps.innerHTML = "<li>Tocá Compartir en el navegador.</li><li>Elegí Agregar a pantalla de inicio.</li><li>Confirmá con Agregar.</li>";
    } else {
      copy.textContent = "En Chrome o Edge, elegí instalar Tramo para abrirlo como una aplicación:";
      steps.innerHTML = "<li>Abrí el menú del navegador.</li><li>Tocá Instalar Tramo o Agregar a pantalla de inicio.</li><li>Confirmá la instalación.</li>";
    }

    if (typeof dialog.showModal === "function") dialog.showModal();
  };

  const installButton = document.querySelector("[data-pwa-install]");
  if (installButton && !standalone()) {
    installButton.hidden = false;
    installButton.addEventListener("click", async () => {
      if (!installPrompt) {
        showGuide();
        return;
      }
      installPrompt.prompt();
      const result = await installPrompt.userChoice;
      installPrompt = null;
      if (result?.outcome === "accepted") installButton.hidden = true;
    });
  } else if (installButton) {
    installButton.hidden = true;
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    const button = document.querySelector("[data-pwa-install]");
    if (button && !standalone()) button.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    const button = document.querySelector("[data-pwa-install]");
    if (button) button.hidden = true;
  });

  if ("serviceWorker" in navigator && window.location.protocol === "https:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" }).catch(() => {});
    }, { once: true });
  }
})();
