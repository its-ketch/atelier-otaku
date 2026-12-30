import { siteContentSchema } from '@atelier/shared';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, fieldIssuesFromError } from '../api.ts';
import { imageUrl } from '../format.ts';
import { type ProcessedImage, processImageFile } from '../image-pipeline.ts';
import type { ContentImage, ContentResponse, MeResponse, SiteContent } from '../types.ts';

interface ContentFormState {
  heroKicker: string;
  heroTitle: string;
  heroSubtitle: string;
  heroCaption: string;
  aboutEyebrow: string;
  aboutTitle: string;
  aboutLead: string;
  aboutBody: string;
  aboutProcessEyebrow: string;
  aboutProcessTitle: string;
  aboutCard1Title: string;
  aboutCard1Body: string;
  aboutCard2Title: string;
  aboutCard2Body: string;
  aboutCard3Title: string;
  aboutCard3Body: string;
  commissionIntro: string;
  commissionProcess: string;
  announcement: string;
  instagram: string;
  wallapop: string;
  tiktok: string;
  x: string;
  email: string;
  instagramDmUrl: string;
}

interface PendingImage {
  image: ProcessedImage;
  altText: string;
}

const LEGACY_HERO_KICKER = 'Hecho a mano en Madrid';
const LEGACY_HERO_CAPTION = '✦ Colección hecha a mano · Piezas únicas ✦';
const LEGACY_ABOUT_EYEBROW = 'El taller';
const LEGACY_ABOUT_LEAD =
  'Piezas pequeñas, únicas y hechas con calma en Madrid. Así nace cada creación de Atelier Otaku.';
const LEGACY_PROCESS_EYEBROW = 'Cómo trabajo';
const LEGACY_PROCESS_TITLE = 'Hecho a mano, pieza a pieza';
const LEGACY_PROCESS_CARDS = [
  {
    title: 'Diseño y montaje',
    body: 'Cada pieza se piensa, se monta y se revisa a mano. No hay producción en serie: las pequeñas variaciones son parte del encanto de lo artesanal.',
  },
  {
    title: 'Materiales',
    body: 'Trabajo con resina, cuentas de vidrio, acero inoxidable y latón ligero. En cada ficha indico los materiales concretos de esa pieza.',
  },
  {
    title: 'Cuidados',
    body: 'Evita el agua, los perfumes y los golpes fuertes. Guarda tus piezas en un lugar seco y limpia las partes metálicas con un paño suave.',
  },
];

const EMPTY_FORM: ContentFormState = {
  heroKicker: '',
  heroTitle: '',
  heroSubtitle: '',
  heroCaption: '',
  aboutEyebrow: '',
  aboutTitle: '',
  aboutLead: '',
  aboutBody: '',
  aboutProcessEyebrow: '',
  aboutProcessTitle: '',
  aboutCard1Title: '',
  aboutCard1Body: '',
  aboutCard2Title: '',
  aboutCard2Body: '',
  aboutCard3Title: '',
  aboutCard3Body: '',
  commissionIntro: '',
  commissionProcess: '',
  announcement: '',
  instagram: '',
  wallapop: '',
  tiktok: '',
  x: '',
  email: '',
  instagramDmUrl: '',
};

function formFromResponse(response: ContentResponse): ContentFormState {
  const { content } = response;
  const hero = content.hero;
  const about = content.about;
  const cards = about?.processCards ?? LEGACY_PROCESS_CARDS;
  const card = (index: number) => cards[index] ?? { title: '', body: '' };
  return {
    heroKicker: hero ? (hero.kicker ?? LEGACY_HERO_KICKER) : '',
    heroTitle: hero?.title ?? '',
    heroSubtitle: hero?.subtitle ?? '',
    heroCaption: hero ? (hero.caption ?? LEGACY_HERO_CAPTION) : '',
    aboutEyebrow: about ? (about.eyebrow ?? LEGACY_ABOUT_EYEBROW) : '',
    aboutTitle: about?.title ?? '',
    aboutLead: about ? (about.lead ?? LEGACY_ABOUT_LEAD) : '',
    aboutBody: about?.body ?? '',
    aboutProcessEyebrow: about ? (about.processEyebrow ?? LEGACY_PROCESS_EYEBROW) : '',
    aboutProcessTitle: about ? (about.processTitle ?? LEGACY_PROCESS_TITLE) : '',
    aboutCard1Title: card(0).title,
    aboutCard1Body: card(0).body,
    aboutCard2Title: card(1).title,
    aboutCard2Body: card(1).body,
    aboutCard3Title: card(2).title,
    aboutCard3Body: card(2).body,
    commissionIntro: content.commission?.intro ?? '',
    commissionProcess: content.commission?.process ?? '',
    announcement: content.announcement ?? '',
    instagram: content.socialLinks?.instagram ?? '',
    wallapop: content.socialLinks?.wallapop ?? '',
    tiktok: content.socialLinks?.tiktok ?? '',
    x: content.socialLinks?.x ?? '',
    email: content.socialLinks?.email ?? '',
    instagramDmUrl: content.socialLinks?.instagramDmUrl ?? '',
  };
}

const FIELD_ERROR_PATH: Record<keyof ContentFormState, string> = {
  heroKicker: 'hero.kicker',
  heroTitle: 'hero.title',
  heroSubtitle: 'hero.subtitle',
  heroCaption: 'hero.caption',
  aboutEyebrow: 'about.eyebrow',
  aboutTitle: 'about.title',
  aboutLead: 'about.lead',
  aboutBody: 'about.body',
  aboutProcessEyebrow: 'about.processEyebrow',
  aboutProcessTitle: 'about.processTitle',
  aboutCard1Title: 'about.processCards.0.title',
  aboutCard1Body: 'about.processCards.0.body',
  aboutCard2Title: 'about.processCards.1.title',
  aboutCard2Body: 'about.processCards.1.body',
  aboutCard3Title: 'about.processCards.2.title',
  aboutCard3Body: 'about.processCards.2.body',
  commissionIntro: 'commission.intro',
  commissionProcess: 'commission.process',
  announcement: 'announcement',
  instagram: 'social.instagram',
  wallapop: 'social.wallapop',
  tiktok: 'social.tiktok',
  x: 'social.x',
  email: 'social.email',
  instagramDmUrl: 'social.instagramDmUrl',
};

function emptyToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function issueMap(error: unknown): Record<string, string> {
  const issues = fieldIssuesFromError(error);
  const result: Record<string, string> = {};
  for (const issue of issues) {
    const path = issue.path.replace(/^content\./, '').replace(/^socialLinks\./, 'social.');
    if (!result[path]) result[path] = issue.message;
  }
  return result;
}

interface TextFieldProps {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  maxLength?: number;
  multiline?: boolean;
  rows?: number;
  full?: boolean;
  required?: boolean;
  type?: 'text' | 'email' | 'url';
  inputMode?: 'text' | 'email' | 'url' | 'decimal';
  placeholder?: string;
}

function TextField({
  id,
  label,
  value,
  onChange,
  error,
  hint,
  maxLength,
  multiline,
  rows = 3,
  full,
  required = true,
  type = 'text',
  inputMode,
  placeholder,
}: TextFieldProps) {
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [errorId, hintId].filter(Boolean).join(' ') || undefined;
  return (
    <div className={`field${full ? ' field-full' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {multiline ? (
        <textarea
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={maxLength}
          rows={rows}
          required={required}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        />
      ) : (
        <input
          id={id}
          type={type}
          inputMode={inputMode}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          maxLength={maxLength}
          required={required}
          placeholder={placeholder}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
        />
      )}
      {hint ? (
        <p className="field-hint" id={hintId}>
          {hint}
        </p>
      ) : null}
      {error ? (
        <p className="field-error" id={errorId} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

interface ImageSlotProps {
  title: string;
  idPrefix: string;
  me: MeResponse;
  activeImage: ContentImage | undefined;
  activeImageId: string | null;
  activeAltText: string;
  onAltTextChange: (value: string) => void;
  pending: PendingImage | null;
  onPick: (file: File) => void;
  onDiscardPending: () => void;
  onRemoveActive: () => void;
  busy: boolean;
  error: string | undefined;
  altError: string | undefined;
  hint: string;
}

function ImageSlot({
  title,
  idPrefix,
  me,
  activeImage,
  activeImageId,
  activeAltText,
  onAltTextChange,
  pending,
  onPick,
  onDiscardPending,
  onRemoveActive,
  busy,
  error,
  altError,
  hint,
}: ImageSlotProps) {
  const fileInputId = `${idPrefix}-image-file`;
  const altInputId = `${idPrefix}-image-alt`;
  const altValue = pending ? pending.altText : activeAltText;
  const previewUrl = pending
    ? pending.image.previewUrl
    : activeImageId && activeImage
      ? imageUrl(me.mediaBaseUrl, activeImage)
      : null;
  const hasImage = Boolean(pending || activeImageId);
  return (
    <div className="content-image-editor">
      <div className="content-image-preview">
        {previewUrl ? (
          <img src={previewUrl} alt="" width="220" height="220" />
        ) : (
          <span className="muted small">Sin imagen seleccionada.</span>
        )}
      </div>
      <div className="content-image-controls">
        <div className="field">
          <label htmlFor={fileInputId}>{title}</label>
          <input
            id={fileInputId}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onPick(file);
            }}
            aria-describedby={`${idPrefix}-image-hint`}
          />
          <p className="field-hint" id={`${idPrefix}-image-hint`}>
            {hint}
          </p>
          {error ? (
            <p className="field-error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
        <div className="actions">
          {pending ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={busy}
              onClick={onDiscardPending}
            >
              Descartar nueva imagen
            </button>
          ) : activeImageId ? (
            <button
              type="button"
              className="btn btn-sm btn-ghost"
              disabled={busy}
              onClick={onRemoveActive}
            >
              Quitar imagen
            </button>
          ) : null}
        </div>
        {hasImage ? (
          <div className="field">
            <label htmlFor={altInputId}>Texto alternativo</label>
            <input
              id={altInputId}
              type="text"
              value={altValue}
              maxLength={300}
              required
              onChange={(event) => onAltTextChange(event.target.value)}
              placeholder="Describe la imagen para quienes no pueden verla"
              aria-invalid={Boolean(altError)}
              aria-describedby={altError ? `${altInputId}-error` : undefined}
            />
            {altError ? (
              <p className="field-error" id={`${altInputId}-error`} role="alert">
                {altError}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Contenido({ me }: { me: MeResponse }) {
  const [data, setData] = useState<ContentResponse | null>(null);
  const [form, setForm] = useState<ContentFormState>(EMPTY_FORM);
  const [heroImageId, setHeroImageId] = useState<string | null>(null);
  const [aboutImageId, setAboutImageId] = useState<string | null>(null);
  const [heroAlt, setHeroAlt] = useState('');
  const [aboutAlt, setAboutAlt] = useState('');
  const [heroPending, setHeroPending] = useState<PendingImage | null>(null);
  const [aboutPending, setAboutPending] = useState<PendingImage | null>(null);
  const [removedImageIds, setRemovedImageIds] = useState<string[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [imageErrors, setImageErrors] = useState<{ hero?: string; about?: string }>({});
  const [processingSlot, setProcessingSlot] = useState<'hero' | 'about' | null>(null);
  const [saving, setSaving] = useState(false);
  const [savingStatus, setSavingStatus] = useState('');
  const [reloadNonce, setReloadNonce] = useState(0);
  const pendingUrlsRef = useRef(new Set<string>());

  useEffect(() => {
    const urls = pendingUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  useEffect(() => {
    void reloadNonce;
    let active = true;
    setLoadError(null);
    api
      .content()
      .then((response) => {
        if (!active) return;
        setData(response);
        setForm(formFromResponse(response));
        const images = new Map(response.contentImages.map((image) => [image.id, image]));
        const nextHeroId = response.content.hero?.imageId ?? null;
        const nextAboutId = response.content.about?.imageId ?? null;
        setHeroImageId(nextHeroId);
        setAboutImageId(nextAboutId);
        setHeroAlt(nextHeroId ? (images.get(nextHeroId)?.altText ?? '') : '');
        setAboutAlt(nextAboutId ? (images.get(nextAboutId)?.altText ?? '') : '');
        setHeroPending(null);
        setAboutPending(null);
        setRemovedImageIds([]);
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : 'No se pudo cargar el contenido');
        }
      });
    return () => {
      active = false;
    };
  }, [reloadNonce]);

  const releasePreview = (previewUrl: string) => {
    if (pendingUrlsRef.current.delete(previewUrl)) URL.revokeObjectURL(previewUrl);
  };

  const updateField = <K extends keyof ContentFormState>(key: K, value: ContentFormState[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    setSuccessMessage(null);
    setFormError(null);
    const path = FIELD_ERROR_PATH[key];
    setFieldErrors((previous) => {
      if (!(path in previous)) return previous;
      const next = { ...previous };
      delete next[path];
      return next;
    });
  };

  const updateImageAlt = (slot: 'hero' | 'about', value: string) => {
    if (slot === 'hero') {
      if (heroPending) setHeroPending({ ...heroPending, altText: value });
      else setHeroAlt(value);
    } else if (aboutPending) {
      setAboutPending({ ...aboutPending, altText: value });
    } else {
      setAboutAlt(value);
    }
    setSuccessMessage(null);
    setFieldErrors((previous) => {
      const key = `${slot}ImageAlt`;
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const handlePick = async (slot: 'hero' | 'about', file: File) => {
    if (processingSlot !== null || saving) return;
    setProcessingSlot(slot);
    setImageErrors((previous) => ({ ...previous, [slot]: undefined }));
    setFormError(null);
    setSuccessMessage(null);
    try {
      const processed = await processImageFile(file);
      pendingUrlsRef.current.add(processed.previewUrl);
      const next: PendingImage = { image: processed, altText: '' };
      if (slot === 'hero') {
        if (heroPending) releasePreview(heroPending.image.previewUrl);
        setHeroPending(next);
      } else {
        if (aboutPending) releasePreview(aboutPending.image.previewUrl);
        setAboutPending(next);
      }
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'No se pudo preparar la imagen seleccionada';
      setImageErrors((previous) => ({ ...previous, [slot]: message }));
    } finally {
      setProcessingSlot(null);
    }
  };

  const discardPending = (slot: 'hero' | 'about') => {
    if (slot === 'hero') {
      if (heroPending) releasePreview(heroPending.image.previewUrl);
      setHeroPending(null);
    } else {
      if (aboutPending) releasePreview(aboutPending.image.previewUrl);
      setAboutPending(null);
    }
    setFieldErrors((previous) => {
      const key = `${slot}ImageAlt`;
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const removeActiveImage = (slot: 'hero' | 'about') => {
    if (slot === 'hero' && heroImageId) {
      setRemovedImageIds((previous) =>
        previous.includes(heroImageId) ? previous : [...previous, heroImageId],
      );
      setHeroImageId(null);
      setHeroAlt('');
    } else if (slot === 'about' && aboutImageId) {
      setRemovedImageIds((previous) =>
        previous.includes(aboutImageId) ? previous : [...previous, aboutImageId],
      );
      setAboutImageId(null);
      setAboutAlt('');
    }
    setSuccessMessage(null);
  };

  const applySavedResponse = (response: ContentResponse) => {
    setData(response);
    setForm(formFromResponse(response));
    const images = new Map(response.contentImages.map((image) => [image.id, image]));
    const nextHeroId = response.content.hero?.imageId ?? null;
    const nextAboutId = response.content.about?.imageId ?? null;
    setHeroImageId(nextHeroId);
    setAboutImageId(nextAboutId);
    setHeroAlt(nextHeroId ? (images.get(nextHeroId)?.altText ?? '') : '');
    setAboutAlt(nextAboutId ? (images.get(nextAboutId)?.altText ?? '') : '');
    setRemovedImageIds([]);
  };

  const handleSave = async () => {
    if (saving || processingSlot !== null) return;
    setFieldErrors({});
    setFormError(null);
    setSuccessMessage(null);

    const candidate: SiteContent = {
      hero: {
        kicker: form.heroKicker.trim(),
        title: form.heroTitle.trim(),
        subtitle: form.heroSubtitle.trim(),
        caption: form.heroCaption.trim(),
        imageId: heroPending ? null : heroImageId,
      },
      about: {
        eyebrow: form.aboutEyebrow.trim(),
        title: form.aboutTitle.trim(),
        lead: form.aboutLead.trim(),
        body: form.aboutBody.trim(),
        processEyebrow: form.aboutProcessEyebrow.trim(),
        processTitle: form.aboutProcessTitle.trim(),
        processCards: [
          { title: form.aboutCard1Title.trim(), body: form.aboutCard1Body.trim() },
          { title: form.aboutCard2Title.trim(), body: form.aboutCard2Body.trim() },
          { title: form.aboutCard3Title.trim(), body: form.aboutCard3Body.trim() },
        ],
        imageId: aboutPending ? null : aboutImageId,
      },
      commission: {
        intro: form.commissionIntro.trim(),
        process: form.commissionProcess.trim(),
      },
      socialLinks: {
        instagram: emptyToNull(form.instagram),
        wallapop: emptyToNull(form.wallapop),
        tiktok: emptyToNull(form.tiktok),
        x: emptyToNull(form.x),
        email: emptyToNull(form.email),
        instagramDmUrl: emptyToNull(form.instagramDmUrl),
      },
      announcement: form.announcement.trim(),
    };
    const parsed = siteContentSchema.safeParse(candidate);
    const errors: Record<string, string> = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const rawPath = issue.path.map(String).join('.');
        const path = rawPath.replace(/^socialLinks\./, 'social.');
        if (!errors[path]) errors[path] = issue.message;
      }
    }
    if (heroPending && heroPending.altText.trim() === '') {
      errors.heroImageAlt = 'Escribe un texto alternativo para la imagen de portada.';
    } else if (!heroPending && heroImageId && heroAlt.trim() === '') {
      errors.heroImageAlt = 'Escribe un texto alternativo para la imagen de portada.';
    }
    if (aboutPending && aboutPending.altText.trim() === '') {
      errors.aboutImageAlt = 'Escribe un texto alternativo para la imagen de Sobre mí.';
    } else if (!aboutPending && aboutImageId && aboutAlt.trim() === '') {
      errors.aboutImageAlt = 'Escribe un texto alternativo para la imagen de Sobre mí.';
    }
    if (Object.keys(errors).length > 0 || !parsed.success) {
      setFieldErrors(errors);
      setFormError('Revisa los campos marcados antes de guardar.');
      return;
    }

    setSaving(true);
    const cleanupIds = new Set(removedImageIds);
    const uploadedIds: string[] = [];
    try {
      const imagesById = new Map((data?.contentImages ?? []).map((image) => [image.id, image]));
      let nextHeroId = heroImageId;
      let nextAboutId = aboutImageId;

      const uploadPending = async (slot: 'hero' | 'about', pending: PendingImage) => {
        setSavingStatus(
          slot === 'hero' ? 'Subiendo imagen de portada…' : 'Subiendo imagen de Sobre mí…',
        );
        const response = await api.uploadContentImage(
          {
            altText: pending.altText.trim(),
            format: pending.image.format,
            variantWidths: pending.image.variantWidths,
            width: pending.image.width,
            height: pending.image.height,
          },
          pending.image.variants.map((variant) => ({
            width: variant.width,
            blob: variant.blob,
          })),
          (ratio) => {
            setSavingStatus(
              `${slot === 'hero' ? 'Subiendo portada' : 'Subiendo Sobre mí'}… ${Math.round(ratio * 100)}%`,
            );
          },
        );
        uploadedIds.push(response.image.id);
        return response.image.id as string;
      };

      if (heroPending) {
        nextHeroId = await uploadPending('hero', heroPending);
        if (heroImageId) cleanupIds.add(heroImageId);
      } else if (heroImageId) {
        const active = imagesById.get(heroImageId);
        const altText = heroAlt.trim();
        if (active && active.altText !== altText) {
          setSavingStatus('Actualizando texto alternativo de portada…');
          await api.updateContentImageAlt(heroImageId, altText);
        }
      }

      if (aboutPending) {
        nextAboutId = await uploadPending('about', aboutPending);
        if (aboutImageId) cleanupIds.add(aboutImageId);
      } else if (aboutImageId) {
        const active = imagesById.get(aboutImageId);
        const altText = aboutAlt.trim();
        if (active && active.altText !== altText) {
          setSavingStatus('Actualizando texto alternativo de Sobre mí…');
          await api.updateContentImageAlt(aboutImageId, altText);
        }
      }

      setSavingStatus('Guardando contenido…');
      await api.saveContent({
        ...candidate,
        hero: { ...candidate.hero, imageId: nextHeroId },
        about: { ...candidate.about, imageId: nextAboutId },
      });

      if (heroPending) releasePreview(heroPending.image.previewUrl);
      if (aboutPending) releasePreview(aboutPending.image.previewUrl);
      setHeroPending(null);
      setAboutPending(null);

      for (const id of cleanupIds) {
        try {
          await api.deleteContentImage(id);
        } catch {
          // The image may still be referenced by the other slot; keep saving.
        }
      }

      const refreshed = await api.content();
      applySavedResponse(refreshed);
      setSuccessMessage(
        'Contenido guardado. Recuerda pulsar «Publicar cambios» en Resumen para actualizar la web pública.',
      );
    } catch (error) {
      for (const id of uploadedIds) {
        try {
          await api.deleteContentImage(id);
        } catch {
          // Newly uploaded image may already be referenced or already removed.
        }
      }
      if (error instanceof ApiError) {
        setFieldErrors((previous) => ({ ...previous, ...issueMap(error) }));
      }
      setFormError(error instanceof Error ? error.message : 'No se pudo guardar el contenido');
    } finally {
      setSaving(false);
      setSavingStatus('');
    }
  };

  if (loadError) {
    return (
      <section className="panel" role="alert">
        <h2>No se pudo cargar el contenido</h2>
        <p>{loadError}</p>
        <button type="button" className="btn" onClick={() => setReloadNonce((value) => value + 1)}>
          Reintentar
        </button>
      </section>
    );
  }

  if (!data) return <p className="muted">Cargando contenido…</p>;

  const imagesById = new Map(data.contentImages.map((image) => [image.id, image]));
  const topIssues = Object.entries(fieldErrors);

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">Textos e imágenes</p>
          <h1>Contenido</h1>
          <p className="muted">
            Edita los textos e imágenes del sitio. Los cambios se publican al pulsar «Publicar
            cambios» en Resumen.
          </p>
        </div>
      </div>

      <form
        className="product-form content-form"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSave();
        }}
        noValidate
      >
        <fieldset className="product-form-fields" disabled={saving}>
          {formError || topIssues.length > 0 ? (
            <div className="notice notice-danger" role="alert">
              <p>{formError ?? 'Revisa los campos marcados antes de guardar.'}</p>
              {topIssues.length > 0 ? (
                <ul>
                  {topIssues.map(([path, message]) => (
                    <li key={path}>
                      <code>{path}</code> — {message}
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {successMessage ? (
            <p className="notice notice-success" role="status">
              {successMessage}
            </p>
          ) : null}

          {savingStatus ? (
            <p className="notice notice-neutral" role="status">
              {savingStatus}
            </p>
          ) : null}

          <section className="panel" aria-labelledby="content-hero-heading">
            <h2 id="content-hero-heading">Portada (hero)</h2>
            <div className="form-grid">
              <TextField
                id="hero-kicker"
                label="Antetítulo"
                value={form.heroKicker}
                onChange={(value) => updateField('heroKicker', value)}
                error={fieldErrors['hero.kicker']}
                maxLength={80}
                required={false}
                full
                hint="Texto pequeño sobre el título; déjalo vacío para ocultarlo."
              />
              <TextField
                id="hero-title"
                label="Título"
                value={form.heroTitle}
                onChange={(value) => updateField('heroTitle', value)}
                error={fieldErrors['hero.title']}
                maxLength={140}
                full
              />
              <TextField
                id="hero-subtitle"
                label="Subtítulo"
                value={form.heroSubtitle}
                onChange={(value) => updateField('heroSubtitle', value)}
                error={fieldErrors['hero.subtitle']}
                maxLength={280}
                multiline
                rows={3}
                full
              />
              <TextField
                id="hero-caption"
                label="Frase bajo la imagen"
                value={form.heroCaption}
                onChange={(value) => updateField('heroCaption', value)}
                error={fieldErrors['hero.caption']}
                maxLength={140}
                required={false}
                full
                hint="Aparece bajo la imagen principal; déjala vacía para ocultarla."
              />
              <div className="field field-full">
                <ImageSlot
                  title="Imagen principal"
                  idPrefix="hero"
                  me={me}
                  activeImage={heroImageId ? imagesById.get(heroImageId) : undefined}
                  activeImageId={heroImageId}
                  activeAltText={heroAlt}
                  onAltTextChange={(value) => updateImageAlt('hero', value)}
                  pending={heroPending}
                  onPick={(file) => void handlePick('hero', file)}
                  onDiscardPending={() => discardPending('hero')}
                  onRemoveActive={() => removeActiveImage('hero')}
                  busy={saving || processingSlot !== null}
                  error={imageErrors.hero}
                  altError={fieldErrors.heroImageAlt}
                  hint="Si no hay imagen propia, la portada usa la primera pieza destacada disponible. JPEG, PNG o WebP."
                />
              </div>
            </div>
          </section>

          <section className="panel" aria-labelledby="content-about-heading">
            <h2 id="content-about-heading">Sobre mí</h2>
            <div className="form-grid">
              <TextField
                id="about-eyebrow"
                label="Antetítulo"
                value={form.aboutEyebrow}
                onChange={(value) => updateField('aboutEyebrow', value)}
                error={fieldErrors['about.eyebrow']}
                maxLength={60}
                required={false}
                full
                hint="Texto pequeño sobre el título; déjalo vacío para ocultarlo."
              />
              <TextField
                id="about-title"
                label="Título"
                value={form.aboutTitle}
                onChange={(value) => updateField('aboutTitle', value)}
                error={fieldErrors['about.title']}
                maxLength={140}
                full
              />
              <TextField
                id="about-lead"
                label="Entradilla"
                value={form.aboutLead}
                onChange={(value) => updateField('aboutLead', value)}
                error={fieldErrors['about.lead']}
                maxLength={280}
                multiline
                rows={2}
                required={false}
                full
                hint="Frase destacada bajo el título; déjala vacía para ocultarla."
              />
              <TextField
                id="about-body"
                label="Texto"
                value={form.aboutBody}
                onChange={(value) => updateField('aboutBody', value)}
                error={fieldErrors['about.body']}
                maxLength={4000}
                multiline
                rows={8}
                full
                hint="Texto plano; los saltos de línea se conservan."
              />
              <h3 className="form-subheading field-full">Proceso</h3>
              <TextField
                id="about-process-eyebrow"
                label="Antetítulo de la sección"
                value={form.aboutProcessEyebrow}
                onChange={(value) => updateField('aboutProcessEyebrow', value)}
                error={fieldErrors['about.processEyebrow']}
                maxLength={60}
                required={false}
                full
                hint="Déjalo vacío para ocultarlo."
              />
              <TextField
                id="about-process-title"
                label="Título de la sección"
                value={form.aboutProcessTitle}
                onChange={(value) => updateField('aboutProcessTitle', value)}
                error={fieldErrors['about.processTitle']}
                maxLength={140}
                required={false}
                full
                hint="Déjalo vacío para ocultarlo."
              />
              <TextField
                id="about-card-1-title"
                label="Tarjeta 1 — título"
                value={form.aboutCard1Title}
                onChange={(value) => updateField('aboutCard1Title', value)}
                error={fieldErrors['about.processCards.0.title']}
                maxLength={100}
              />
              <TextField
                id="about-card-1-body"
                label="Tarjeta 1 — texto"
                value={form.aboutCard1Body}
                onChange={(value) => updateField('aboutCard1Body', value)}
                error={fieldErrors['about.processCards.0.body']}
                maxLength={1000}
                multiline
                rows={4}
              />
              <TextField
                id="about-card-2-title"
                label="Tarjeta 2 — título"
                value={form.aboutCard2Title}
                onChange={(value) => updateField('aboutCard2Title', value)}
                error={fieldErrors['about.processCards.1.title']}
                maxLength={100}
              />
              <TextField
                id="about-card-2-body"
                label="Tarjeta 2 — texto"
                value={form.aboutCard2Body}
                onChange={(value) => updateField('aboutCard2Body', value)}
                error={fieldErrors['about.processCards.1.body']}
                maxLength={1000}
                multiline
                rows={4}
              />
              <TextField
                id="about-card-3-title"
                label="Tarjeta 3 — título"
                value={form.aboutCard3Title}
                onChange={(value) => updateField('aboutCard3Title', value)}
                error={fieldErrors['about.processCards.2.title']}
                maxLength={100}
              />
              <TextField
                id="about-card-3-body"
                label="Tarjeta 3 — texto"
                value={form.aboutCard3Body}
                onChange={(value) => updateField('aboutCard3Body', value)}
                error={fieldErrors['about.processCards.2.body']}
                maxLength={1000}
                multiline
                rows={4}
              />
              <div className="field field-full">
                <ImageSlot
                  title="Retrato o foto del taller"
                  idPrefix="about"
                  me={me}
                  activeImage={aboutImageId ? imagesById.get(aboutImageId) : undefined}
                  activeImageId={aboutImageId}
                  activeAltText={aboutAlt}
                  onAltTextChange={(value) => updateImageAlt('about', value)}
                  pending={aboutPending}
                  onPick={(file) => void handlePick('about', file)}
                  onDiscardPending={() => discardPending('about')}
                  onRemoveActive={() => removeActiveImage('about')}
                  busy={saving || processingSlot !== null}
                  error={imageErrors.about}
                  altError={fieldErrors.aboutImageAlt}
                  hint="Opcional. JPEG, PNG o WebP."
                />
              </div>
            </div>
          </section>

          <section className="panel" aria-labelledby="content-commission-heading">
            <h2 id="content-commission-heading">Encargos</h2>
            <div className="form-grid">
              <TextField
                id="commission-intro"
                label="Introducción"
                value={form.commissionIntro}
                onChange={(value) => updateField('commissionIntro', value)}
                error={fieldErrors['commission.intro']}
                maxLength={1000}
                multiline
                rows={4}
                full
              />
              <TextField
                id="commission-process"
                label="Proceso"
                value={form.commissionProcess}
                onChange={(value) => updateField('commissionProcess', value)}
                error={fieldErrors['commission.process']}
                maxLength={4000}
                multiline
                rows={8}
                full
                hint="Separa los pasos con una línea en blanco; la primera línea de cada bloque es el título."
              />
            </div>
          </section>

          <section className="panel" aria-labelledby="content-social-heading">
            <h2 id="content-social-heading">Anuncio y redes</h2>
            <div className="form-grid">
              <TextField
                id="content-announcement"
                label="Frase de anuncio (opcional)"
                value={form.announcement}
                onChange={(value) => updateField('announcement', value)}
                error={fieldErrors.announcement}
                maxLength={200}
                required={false}
                full
                hint="Se muestra como barra bajo el encabezado. Déjala vacía para ocultarla."
              />
              <TextField
                id="social-instagram"
                label="Instagram"
                type="url"
                inputMode="url"
                value={form.instagram}
                onChange={(value) => updateField('instagram', value)}
                error={fieldErrors['social.instagram']}
                required={false}
                placeholder="https://www.instagram.com/otaku.atelier/"
              />
              <TextField
                id="social-wallapop"
                label="Wallapop"
                type="url"
                inputMode="url"
                value={form.wallapop}
                onChange={(value) => updateField('wallapop', value)}
                error={fieldErrors['social.wallapop']}
                required={false}
                placeholder="https://es.wallapop.com/user/..."
              />
              <TextField
                id="social-tiktok"
                label="TikTok"
                type="url"
                inputMode="url"
                value={form.tiktok}
                onChange={(value) => updateField('tiktok', value)}
                error={fieldErrors['social.tiktok']}
                required={false}
                placeholder="https://www.tiktok.com/@atelierotaku"
              />
              <TextField
                id="social-x"
                label="X"
                type="url"
                inputMode="url"
                value={form.x}
                onChange={(value) => updateField('x', value)}
                error={fieldErrors['social.x']}
                required={false}
                placeholder="https://x.com/AtelierOtaku"
              />
              <TextField
                id="social-email"
                label="Email"
                type="email"
                inputMode="email"
                value={form.email}
                onChange={(value) => updateField('email', value)}
                error={fieldErrors['social.email']}
                required={false}
                placeholder="hola@atelierotaku.es"
              />
              <TextField
                id="social-instagram-dm"
                label="Enlace de DM de Instagram"
                type="url"
                inputMode="url"
                value={form.instagramDmUrl}
                onChange={(value) => updateField('instagramDmUrl', value)}
                error={fieldErrors['social.instagramDmUrl']}
                required={false}
                placeholder="https://ig.me/m/otaku.atelier"
              />
            </div>
          </section>
        </fieldset>

        <div className="form-actions">
          <button
            type="submit"
            className="btn btn-accent"
            disabled={saving || processingSlot !== null}
          >
            {saving ? 'Guardando…' : 'Guardar contenido'}
          </button>
          <button
            type="button"
            className="btn btn-ghost"
            disabled={saving}
            onClick={() => setReloadNonce((value) => value + 1)}
          >
            Descartar cambios
          </button>
        </div>
      </form>
    </>
  );
}
