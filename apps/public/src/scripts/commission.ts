import {
  commissionSubmissionSchema,
  MAX_COMMISSION_IMAGE_BYTES,
  MAX_SOURCE_BYTES,
} from '@atelier/shared';

interface TurnstileApi {
  render(
    container: HTMLElement,
    options: {
      sitekey: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
      theme?: 'light' | 'auto';
    },
  ): string;
  reset(widgetId?: string): void;
}

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const ACCEPTED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_REFERENCE_EDGE = 1600;

function isFile(value: FormDataEntryValue | null): value is File {
  return typeof value === 'object' && value !== null && 'size' in value && value.size > 0;
}

async function decodeImage(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fall back to HTMLImageElement decoding below.
    }
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('No se pudo leer la imagen. Prueba con otra foto.'));
      image.src = objectUrl;
    });
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), type, quality);
  });
}

async function compressImage(file: File): Promise<File> {
  if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Formato no admitido. Usa una imagen JPEG, PNG o WebP.');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('La imagen es demasiado grande (máximo 15 MB).');
  }

  const decoded = await decodeImage(file);
  const sourceWidth = 'width' in decoded ? decoded.width : 0;
  const sourceHeight = 'height' in decoded ? decoded.height : 0;
  if (!sourceWidth || !sourceHeight) {
    throw new Error('No se pudo leer la imagen. Prueba con otra foto.');
  }
  const scale = Math.min(1, MAX_REFERENCE_EDGE / Math.max(sourceWidth, sourceHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(sourceWidth * scale));
  canvas.height = Math.max(1, Math.round(sourceHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) throw new Error('No se pudo procesar la imagen en este navegador.');
  context.drawImage(decoded, 0, 0, canvas.width, canvas.height);
  if ('close' in decoded && typeof decoded.close === 'function') decoded.close();

  let output: Blob | null = await canvasToBlob(canvas, 'image/webp', 0.82);
  if (!output || output.type !== 'image/webp') {
    output = await canvasToBlob(canvas, 'image/jpeg', 0.85);
  }
  if (output && output.size > MAX_COMMISSION_IMAGE_BYTES) {
    output = await canvasToBlob(canvas, output.type, 0.65);
  }
  if (!output) throw new Error('No se pudo comprimir la imagen.');
  if (output.size > MAX_COMMISSION_IMAGE_BYTES) {
    throw new Error(
      'La imagen sigue siendo demasiado grande después de comprimirla (máximo 5 MB).',
    );
  }

  const extension = output.type === 'image/webp' ? 'webp' : 'jpg';
  const baseName = file.name.replace(/\.[^.]+$/, '') || 'referencia';
  return new File([output], `${baseName}.${extension}`, { type: output.type });
}

function fieldMessage(field: PropertyKey | undefined): string {
  switch (field) {
    case 'name':
      return 'Introduce tu nombre (entre 2 y 80 caracteres).';
    case 'contact':
      return 'Introduce un email válido o un usuario de Instagram.';
    case 'message':
      return 'Cuéntame un poco más sobre tu idea (mínimo 20 caracteres).';
    case 'budget':
      return 'El presupuesto es demasiado largo.';
    case 'consent':
      return 'Debes aceptar la política de privacidad para enviar la solicitud.';
    default:
      return 'Revisa los datos del formulario.';
  }
}

async function initCommissionForm(): Promise<void> {
  const root = document.querySelector<HTMLElement>('[data-commission-root]');
  const form = document.querySelector<HTMLFormElement>('[data-commission-form]');
  if (!root || !form) return;

  const status = form.querySelector<HTMLElement>('[data-form-status]');
  const submitButton = form.querySelector<HTMLButtonElement>('[data-submit-button]');
  const turnstileSlot = form.querySelector<HTMLElement>('[data-turnstile]');
  const startedAt = Date.now();

  let turnstileToken = '';
  let turnstileWidgetId: string | null = null;

  const setStatus = (message: string, kind: 'error' | 'success' | 'info' = 'error') => {
    if (!status) return;
    status.hidden = message.length === 0;
    status.textContent = message;
    status.className = `form-status ${kind}`;
  };

  const ensureTurnstile = async () => {
    if (!turnstileSlot) return;
    const siteKey = turnstileSlot.dataset.sitekey;
    if (!siteKey) return;
    try {
      if (!window.turnstile) {
        await new Promise<void>((resolve, reject) => {
          const existing = document.querySelector<HTMLScriptElement>(
            'script[data-turnstile-script]',
          );
          if (existing) {
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error('script')), { once: true });
            return;
          }
          const script = document.createElement('script');
          script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
          script.async = true;
          script.defer = true;
          script.dataset.turnstileScript = 'true';
          script.addEventListener('load', () => resolve(), { once: true });
          script.addEventListener('error', () => reject(new Error('script')), { once: true });
          document.head.appendChild(script);
        });
      }
      if (!window.turnstile) throw new Error('unavailable');
      turnstileWidgetId = window.turnstile.render(turnstileSlot, {
        sitekey: siteKey,
        callback: (token) => {
          turnstileToken = token;
        },
        'expired-callback': () => {
          turnstileToken = '';
        },
        'error-callback': () => {
          turnstileToken = '';
        },
        theme: 'light',
      });
    } catch {
      setStatus(
        'No se pudo cargar la verificación anti-spam. Recarga la página o escríbeme por Instagram.',
      );
    }
  };

  void ensureTurnstile();

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setStatus('');

    const data = new FormData(form);
    if (turnstileSlot && !turnstileToken) {
      setStatus('Completa la verificación anti-spam antes de enviar.');
      return;
    }

    const name = String(data.get('name') ?? '');
    const contact = String(data.get('contact') ?? '');
    const message = String(data.get('message') ?? '');
    const budget = String(data.get('budget') ?? '').trim();
    const consent = data.get('consent') === 'true';

    const parsed = commissionSubmissionSchema.safeParse({
      name,
      contact,
      message,
      budget: budget.length > 0 ? budget : null,
      consent,
    });
    if (!parsed.success) {
      setStatus(fieldMessage(parsed.error.issues[0]?.path[0]));
      return;
    }

    let referenceFile: File | null = null;
    const fileEntry = data.get('reference');
    if (isFile(fileEntry)) {
      try {
        referenceFile = await compressImage(fileEntry);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : 'No se pudo preparar la imagen.');
        return;
      }
    }

    const payload = new FormData();
    payload.set('name', name.trim());
    payload.set('contact', contact.trim());
    payload.set('message', message.trim());
    if (budget.length > 0) payload.set('budget', budget);
    payload.set('consent', 'true');
    payload.set('website', String(data.get('website') ?? ''));
    payload.set('startedAt', String(startedAt));
    if (turnstileToken) payload.set('turnstileToken', turnstileToken);
    if (referenceFile) payload.set('reference', referenceFile);

    const previousLabel = submitButton?.textContent ?? 'Enviar solicitud';
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = 'Enviando…';
    }

    try {
      const response = await fetch(import.meta.env.DEV ? '/api/commissions/' : '/api/commissions', {
        method: 'POST',
        body: payload,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => null);
        const serverMessage =
          body !== null &&
          typeof body === 'object' &&
          'error' in body &&
          typeof body.error === 'string'
            ? body.error
            : null;
        throw new Error(
          serverMessage ??
            'No se pudo enviar la solicitud. Inténtalo de nuevo o escríbeme por Instagram.',
        );
      }

      const firstWord = name.trim().split(/\s+/)[0] || 'hola';
      const success = document.createElement('div');
      success.className = 'form-success';
      success.setAttribute('role', 'status');
      success.tabIndex = -1;
      const heading = document.createElement('h2');
      heading.textContent = `¡Gracias, ${firstWord}!`;
      const messageReceived = document.createElement('p');
      messageReceived.textContent =
        'He recibido tu solicitud de encargo. Te responderé por el medio de contacto que me has indicado lo antes posible.';
      const reminder = document.createElement('p');
      reminder.textContent =
        'Recuerda que hasta que confirmemos los detalles no hay ningún pago ni compromiso.';
      success.append(heading, messageReceived, reminder);
      form.hidden = true;
      root.append(success);
      success.focus();
    } catch (error) {
      setStatus(
        error instanceof Error
          ? error.message
          : 'No se pudo enviar la solicitud. Inténtalo de nuevo o escríbeme por Instagram.',
      );
      if (turnstileWidgetId && window.turnstile) {
        window.turnstile.reset(turnstileWidgetId);
        turnstileToken = '';
      }
    } finally {
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = previousLabel;
      }
    }
  });
}

void initCommissionForm();
