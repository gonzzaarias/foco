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

  const installButtons = [...document.querySelectorAll("[data-pwa-install]")];
  const setInstallButtonsVisible = (visible) => {
    installButtons.forEach((button) => { button.hidden = !visible; });
  };

  if (!standalone()) {
    setInstallButtonsVisible(true);
    installButtons.forEach((button) => {
      button.addEventListener("click", async () => {
        if (!installPrompt) {
          showGuide();
          return;
        }
        installPrompt.prompt();
        const result = await installPrompt.userChoice;
        installPrompt = null;
        if (result?.outcome === "accepted") setInstallButtonsVisible(false);
      });
    });
  } else {
    setInstallButtonsVisible(false);
  }

  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event;
    if (!standalone()) setInstallButtonsVisible(true);
  });

  window.addEventListener("appinstalled", () => {
    installPrompt = null;
    setInstallButtonsVisible(false);
  });

  if ("serviceWorker" in navigator && window.location.protocol === "https:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/service-worker.js", { scope: "/" }).catch(() => {});
    }, { once: true });
  }
})();
