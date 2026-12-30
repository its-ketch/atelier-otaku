interface GalleryItem {
  src: string;
  srcset: string;
  alt: string;
}

function setupGallery(root: HTMLElement): void {
  const thumbs = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-gallery-thumb]'));
  const mainImage = root.querySelector<HTMLImageElement>('[data-gallery-main]');
  const openButton = root.querySelector<HTMLButtonElement>('[data-gallery-open]');
  const dialog = document.querySelector<HTMLDialogElement>('dialog[data-lightbox]');
  if (!dialog) return;

  const lightboxImage = dialog.querySelector<HTMLImageElement>('[data-lightbox-image]');
  const counter = dialog.querySelector<HTMLElement>('[data-lightbox-counter]');
  const prevButton = dialog.querySelector<HTMLButtonElement>('[data-lightbox-prev]');
  const nextButton = dialog.querySelector<HTMLButtonElement>('[data-lightbox-next]');
  const closeButton = dialog.querySelector<HTMLButtonElement>('[data-lightbox-close]');
  if (!lightboxImage || !counter || !prevButton || !nextButton || !closeButton) return;

  const items: GalleryItem[] =
    thumbs.length > 0
      ? thumbs.map((thumb) => ({
          src: thumb.dataset.src ?? '',
          srcset: thumb.dataset.srcset ?? '',
          alt: thumb.dataset.alt ?? '',
        }))
      : mainImage
        ? [
            {
              src: mainImage.currentSrc || mainImage.src,
              srcset: mainImage.srcset,
              alt: mainImage.alt,
            },
          ]
        : [];

  if (items.length === 0) return;

  let currentIndex = 0;
  let opener: HTMLElement | null = null;

  const renderLightbox = () => {
    const item = items[currentIndex];
    if (!item) return;
    lightboxImage.src = item.src;
    if (item.srcset) lightboxImage.srcset = item.srcset;
    else lightboxImage.removeAttribute('srcset');
    lightboxImage.alt = item.alt;
    counter.textContent = `${currentIndex + 1} / ${items.length}`;
    prevButton.hidden = items.length < 2;
    nextButton.hidden = items.length < 2;
  };

  const showImage = (index: number) => {
    const item = items[index];
    if (!item) return;
    currentIndex = index;
    if (mainImage) {
      mainImage.src = item.src;
      if (item.srcset) mainImage.srcset = item.srcset;
      else mainImage.removeAttribute('srcset');
      mainImage.alt = item.alt;
    }
    thumbs.forEach((thumb, thumbIndex) => {
      thumb.setAttribute('aria-current', thumbIndex === index ? 'true' : 'false');
    });
  };

  const openLightbox = (trigger: HTMLElement) => {
    opener = trigger;
    renderLightbox();
    if (!dialog.open) dialog.showModal();
    closeButton.focus();
  };

  const step = (delta: number) => {
    if (items.length < 2) return;
    currentIndex = (currentIndex + delta + items.length) % items.length;
    renderLightbox();
  };

  thumbs.forEach((thumb, index) => {
    thumb.addEventListener('click', () => {
      showImage(index);
    });
  });

  openButton?.addEventListener('click', () => openLightbox(openButton));
  mainImage?.addEventListener('click', () => openLightbox(mainImage));
  prevButton.addEventListener('click', () => step(-1));
  nextButton.addEventListener('click', () => step(1));
  closeButton.addEventListener('click', () => dialog.close());

  dialog.addEventListener('close', () => {
    opener?.focus();
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      step(-1);
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      step(1);
    }
  });

  let pointerStartX: number | null = null;
  const lightboxInner = dialog.querySelector<HTMLElement>('.lightbox-inner');
  lightboxInner?.addEventListener('pointerdown', (event) => {
    if ((event.target as HTMLElement | null)?.closest('button')) return;
    pointerStartX = event.clientX;
  });
  lightboxInner?.addEventListener('pointerup', (event) => {
    if (pointerStartX === null) return;
    const delta = event.clientX - pointerStartX;
    pointerStartX = null;
    if (Math.abs(delta) < 44) return;
    step(delta < 0 ? 1 : -1);
  });
  lightboxInner?.addEventListener('pointercancel', () => {
    pointerStartX = null;
  });
}

document.querySelectorAll<HTMLElement>('[data-gallery]').forEach(setupGallery);
