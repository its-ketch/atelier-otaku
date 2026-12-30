const shareButtons = document.querySelectorAll<HTMLButtonElement>('[data-share]');

for (const button of shareButtons) {
  button.hidden = false;
  button.addEventListener('click', async () => {
    const url = button.dataset.url ?? window.location.href;
    const status = document.querySelector<HTMLElement>('[data-share-status]');
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title: document.title, url });
        if (status) status.textContent = 'Enlace compartido.';
        return;
      }
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        if (status) status.textContent = 'Enlace copiado al portapapeles.';
        return;
      }
      if (status) status.textContent = `Copia este enlace: ${url}`;
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      if (status) {
        status.textContent = 'No se pudo compartir. Copia el enlace de la barra de direcciones.';
      }
    }
  });
}
