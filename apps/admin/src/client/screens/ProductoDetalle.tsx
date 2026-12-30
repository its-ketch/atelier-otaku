import {
  type ImageFormat,
  MAX_PRODUCT_IMAGES,
  type ProductCreateInput,
  type ProductImageMeta,
  type ProductUpdateInput,
  productCreateInputSchema,
  slugify,
  type WallapopPreview,
  wallapopItemUrlSchema,
} from '@atelier/shared';
import { useEffect, useRef, useState } from 'react';
import { ApiError, api, fieldIssuesFromError, wallapopImageProxyUrl } from '../api.ts';
import {
  AVAILABILITY_LABELS,
  formatDate,
  formatPrice,
  imageUrl,
  PRODUCT_STATUS_LABELS,
} from '../format.ts';
import {
  ImageProcessingError,
  type ProcessedImage,
  type ProcessedVariant,
  processImageFile,
} from '../image-pipeline.ts';
import { Link, useRouter } from '../router.tsx';
import type {
  AdminImage,
  AdminProduct,
  Category,
  FieldIssue,
  MeResponse,
  ProductWarning,
} from '../types.ts';
import {
  applyWallapopFill,
  formatPriceCentsInput,
  planWallapopFill,
  WALLAPOP_FILL_LABELS,
  type WallapopFillKey,
} from '../wallapop-fill.ts';

type FormStatus = 'draft' | 'published' | 'archived';
type FormAvailability = 'available' | 'reserved' | 'sold';

interface FormValues {
  title: string;
  slug: string;
  description: string;
  price: string;
  categoryId: string;
  status: FormStatus;
  availability: FormAvailability;
  isFeatured: boolean;
  wallapopUrl: string;
  instagramUrl: string;
  materials: string;
  dimensions: string;
  care: string;
}

interface ExistingPhoto {
  kind: 'existing';
  id: string;
  baseKey: string;
  format: ImageFormat;
  variantWidths: number[];
  width: number | null;
  height: number | null;
  altText: string;
  originalAltText: string;
}

interface PendingPhoto {
  kind: 'pending';
  tempId: string;
  fileName: string;
  previewUrl: string;
  format: ImageFormat;
  variantWidths: number[];
  width: number;
  height: number;
  variants: ProcessedVariant[];
  altText: string;
  status: 'pending' | 'uploading' | 'error';
  progress: number;
  error: string | null;
}

type PhotoItem = ExistingPhoto | PendingPhoto;

const EMPTY_FORM: FormValues = {
  title: '',
  slug: '',
  description: '',
  price: '',
  categoryId: '',
  status: 'draft',
  availability: 'available',
  isFeatured: false,
  wallapopUrl: '',
  instagramUrl: '',
  materials: '',
  dimensions: '',
  care: '',
};

function parsePriceToCents(value: string): number | null {
  const normalized = value.trim().replace(',', '.');
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized)) return null;
  const [whole = '0', decimals = ''] = normalized.split('.');
  const paddedDecimals = `${decimals}00`;
  const cents = Number(whole) * 100 + Number(paddedDecimals.slice(0, 2));
  return Number.isSafeInteger(cents) ? cents : null;
}

function formFromProduct(product: AdminProduct): FormValues {
  return {
    title: product.title,
    slug: product.slug,
    description: product.description,
    price: formatPriceCentsInput(product.priceCents),
    categoryId: product.categoryId,
    status: product.status as FormStatus,
    availability: product.availability as FormAvailability,
    isFeatured: product.isFeatured,
    wallapopUrl: product.wallapopUrl ?? '',
    instagramUrl: product.instagramUrl ?? '',
    materials: product.materials ?? '',
    dimensions: product.dimensions ?? '',
    care: product.care ?? '',
  };
}

function existingFromImage(image: AdminImage, originalAltText = image.altText): ExistingPhoto {
  return {
    kind: 'existing',
    id: image.id,
    baseKey: image.baseKey,
    format: image.format as ImageFormat,
    variantWidths: image.variantWidths,
    width: image.width,
    height: image.height,
    altText: image.altText,
    originalAltText,
  };
}

function pendingFromProcessed(processed: ProcessedImage, tempId: string): PendingPhoto {
  return {
    kind: 'pending',
    tempId,
    fileName: processed.fileName,
    previewUrl: processed.previewUrl,
    format: processed.format,
    variantWidths: processed.variantWidths,
    width: processed.width,
    height: processed.height,
    variants: processed.variants,
    altText: '',
    status: 'pending',
    progress: 0,
    error: null,
  };
}

function issuesToMap(issues: FieldIssue[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const issue of issues) {
    const key = issue.path || 'form';
    if (!map[key]) map[key] = issue.message;
  }
  return map;
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ImageProcessingError) return error.message;
  return error instanceof Error ? error.message : fallback;
}

function PhotoPreview({ me, photo }: { me: MeResponse; photo: PhotoItem }) {
  if (photo.kind === 'pending') {
    return <img src={photo.previewUrl} alt="" width="120" height="120" />;
  }
  const url = imageUrl(me.mediaBaseUrl, photo);
  return url ? (
    <img src={url} alt={photo.altText || 'Vista previa'} width="120" height="120" />
  ) : (
    <span className="muted small">Sin vista previa</span>
  );
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p className="field-error" id={id} role="alert">
      {message}
    </p>
  );
}

function ArchivedProductView({ me, product }: { me: MeResponse; product: AdminProduct }) {
  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            <Link to="/productos" className="text-link">
              Productos
            </Link>
          </p>
          <h1>{product.title}</h1>
          <div className="badge-row">
            <span className="badge badge-status-archived">
              {PRODUCT_STATUS_LABELS[product.status] ?? product.status}
            </span>
            <span className={`badge badge-avail-${product.availability}`}>
              {AVAILABILITY_LABELS[product.availability] ?? product.availability}
            </span>
          </div>
        </div>
      </div>
      <section className="panel">
        <p className="notice notice-neutral">
          Esta pieza está archivada: se conserva como historial y no se puede editar ni eliminar.
        </p>
        <dl className="meta-list">
          <div>
            <dt>Precio</dt>
            <dd>{formatPrice(product.priceCents, product.currency)}</dd>
          </div>
          <div>
            <dt>Categoría</dt>
            <dd>{product.categoryName}</dd>
          </div>
          <div>
            <dt>Slug</dt>
            <dd>
              <code>{product.slug}</code>
            </dd>
          </div>
          <div>
            <dt>Actualizado</dt>
            <dd>{formatDate(product.updatedAt)}</dd>
          </div>
        </dl>
        <div className="gallery-strip">
          {product.images.map((image) => {
            const url = imageUrl(me.mediaBaseUrl, image);
            return url ? (
              <figure key={image.id} className="gallery-item">
                <img src={url} alt={image.altText} width="200" height="200" />
              </figure>
            ) : null;
          })}
        </div>
        <div className="actions">
          <Link to="/productos" className="btn">
            Volver a productos
          </Link>
        </div>
      </section>
    </>
  );
}

export function ProductForm({ me, productId }: { me: MeResponse; productId?: string }) {
  const { navigate } = useRouter();
  const [categories, setCategories] = useState<Category[] | null>(null);
  const [savedProduct, setSavedProduct] = useState<AdminProduct | null>(null);
  const [draftId, setDraftId] = useState<string | null>(productId ?? null);
  const [form, setForm] = useState<FormValues>(EMPTY_FORM);
  const [images, setImages] = useState<PhotoItem[]>([]);
  const [slugTouched, setSlugTouched] = useState(Boolean(productId));
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [saving, setSaving] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<ProductWarning[]>([]);
  const [photoErrors, setPhotoErrors] = useState<string[]>([]);
  const [processingPhotos, setProcessingPhotos] = useState<string | null>(null);
  const [categoryTouched, setCategoryTouched] = useState(Boolean(productId));
  const [wallapopLoading, setWallapopLoading] = useState(false);
  const [wallapopError, setWallapopError] = useState<string | null>(null);
  const [wallapopStatus, setWallapopStatus] = useState<string | null>(null);
  const [wallapopPreview, setWallapopPreview] = useState<WallapopPreview | null>(null);
  const [wallapopOverwriteConfirm, setWallapopOverwriteConfirm] = useState(false);
  const [selectedWallapopImages, setSelectedWallapopImages] = useState<Record<string, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const pendingUrlsRef = useRef(new Set<string>());

  useEffect(() => {
    void reloadNonce;
    let active = true;
    setLoading(true);
    setLoadError(null);
    setNotFound(false);
    const productRequest = productId
      ? api.product(productId).then((response) => response.product)
      : Promise.resolve(null);
    Promise.all([api.categories(), productRequest])
      .then(([categoryResponse, product]) => {
        if (!active) return;
        setCategories(categoryResponse.categories);
        if (product) {
          setSavedProduct(product);
          setDraftId(product.id);
          setForm(formFromProduct(product));
          setImages(product.images.map((image) => existingFromImage(image)));
          setSlugTouched(true);
          setCategoryTouched(true);
        } else {
          setSavedProduct(null);
          setDraftId(null);
          setForm({
            ...EMPTY_FORM,
            categoryId: categoryResponse.categories[0]?.id ?? '',
          });
          setImages([]);
          setSlugTouched(false);
          setCategoryTouched(false);
        }
        setWallapopPreview(null);
        setWallapopError(null);
        setWallapopStatus(null);
        setWallapopOverwriteConfirm(false);
        setSelectedWallapopImages({});
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (error instanceof ApiError && error.status === 404) {
          setNotFound(true);
        } else {
          setLoadError(error instanceof Error ? error.message : 'No se pudo cargar el producto');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [productId, reloadNonce]);

  useEffect(() => {
    const urls = pendingUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  const trackPendingUrl = (url: string) => {
    pendingUrlsRef.current.add(url);
    return url;
  };

  const releasePendingUrl = (url: string) => {
    if (pendingUrlsRef.current.delete(url)) URL.revokeObjectURL(url);
  };

  const clearFieldError = (key: string) => {
    setFieldErrors((previous) => {
      if (!(key in previous)) return previous;
      const next = { ...previous };
      delete next[key];
      return next;
    });
  };

  const updateForm = <K extends keyof FormValues>(key: K, value: FormValues[K]) => {
    setForm((previous) => ({ ...previous, [key]: value }));
    if (key === 'categoryId') setCategoryTouched(true);
    clearFieldError(key);
    setFormError(null);
    setWallapopStatus(null);
    setWallapopOverwriteConfirm(false);
    if (key !== 'status') setSuccessMessage(null);
  };

  const clearWallapopPreview = () => {
    setWallapopPreview(null);
    setWallapopError(null);
    setWallapopStatus(null);
    setWallapopOverwriteConfirm(false);
    setSelectedWallapopImages({});
  };

  const handleWallapopUrlChange = (value: string) => {
    updateForm('wallapopUrl', value);
    clearWallapopPreview();
  };

  const handleTitleChange = (value: string) => {
    setForm((previous) => ({
      ...previous,
      title: value,
      slug: slugTouched ? previous.slug : '',
    }));
    clearFieldError('title');
    setFormError(null);
  };

  const handlePhotoFiles = async (fileList: FileList | null) => {
    const files = Array.from(fileList ?? []);
    if (files.length === 0 || processingPhotos !== null || wallapopLoading) return;
    setPhotoErrors([]);
    clearFieldError('images');
    const remaining = MAX_PRODUCT_IMAGES - images.length;
    if (remaining <= 0) {
      setPhotoErrors([`Ya tienes el máximo de ${MAX_PRODUCT_IMAGES} fotos.`]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    const accepted = files.slice(0, remaining);
    const extraMessages =
      files.length > accepted.length
        ? [`Solo puedes añadir ${remaining} foto(s) más (máximo ${MAX_PRODUCT_IMAGES}).`]
        : [];
    setProcessingPhotos(`Preparando ${accepted.length} foto(s)…`);
    const errors: string[] = [...extraMessages];
    for (let index = 0; index < accepted.length; index += 1) {
      const file = accepted[index];
      if (!file) continue;
      setProcessingPhotos(`Preparando «${file.name}» (${index + 1}/${accepted.length})…`);
      try {
        const processed = await processImageFile(file);
        trackPendingUrl(processed.previewUrl);
        const tempId = crypto.randomUUID();
        setImages((previous) => [...previous, pendingFromProcessed(processed, tempId)]);
      } catch (error) {
        errors.push(`${file.name}: ${errorMessage(error, 'No se pudo preparar la imagen')}`);
      }
    }
    setProcessingPhotos(null);
    if (errors.length > 0) setPhotoErrors(errors);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleWallapopPreview = async () => {
    if (wallapopLoading || saving || processingPhotos !== null) return;
    const parsed = wallapopItemUrlSchema.safeParse(form.wallapopUrl);
    if (!parsed.success) {
      const message =
        'Pega una URL válida de un anuncio de Wallapop (https://es.wallapop.com/item/…).';
      setWallapopError(message);
      setFieldErrors((previous) => ({ ...previous, wallapopUrl: message }));
      return;
    }
    setWallapopLoading(true);
    setWallapopError(null);
    setWallapopStatus('Leyendo el anuncio de Wallapop…');
    setWallapopOverwriteConfirm(false);
    setWallapopPreview(null);
    setSelectedWallapopImages({});
    try {
      const response = await api.previewWallapop(parsed.data);
      const remaining = Math.max(0, MAX_PRODUCT_IMAGES - images.length);
      const selection: Record<string, boolean> = {};
      response.preview.images.forEach((image, index) => {
        selection[image.url] = index < remaining;
      });
      setWallapopPreview(response.preview);
      setSelectedWallapopImages(selection);
      setForm((previous) => ({ ...previous, wallapopUrl: response.preview.wallapopUrl }));
      clearFieldError('wallapopUrl');
      setWallapopStatus('Datos del anuncio leídos. Revisa la vista previa antes de aplicarlos.');
    } catch (error) {
      setWallapopPreview(null);
      setSelectedWallapopImages({});
      setWallapopStatus(null);
      setWallapopError(
        errorMessage(
          error,
          'No se pudo leer el anuncio de Wallapop. Puedes rellenar los datos a mano.',
        ),
      );
    } finally {
      setWallapopLoading(false);
    }
  };

  const handleApplyWallapopFill = (overwrite: boolean) => {
    if (!wallapopPreview || !categories) return;
    const fields = {
      title: form.title,
      description: form.description,
      price: form.price,
      categoryId: form.categoryId,
      wallapopUrl: form.wallapopUrl,
    };
    const plan = planWallapopFill(fields, wallapopPreview, categories, {
      treatCategoryAsEmpty: !categoryTouched,
    });
    const keys = overwrite ? [...plan.emptyKeys, ...plan.conflictKeys] : plan.emptyKeys;
    if (keys.length === 0) {
      setWallapopStatus('No hay campos que rellenar con estos datos.');
      setWallapopOverwriteConfirm(false);
      return;
    }
    const nextFields = applyWallapopFill(fields, plan, overwrite ? 'all' : 'empty');
    const changedKeys = (Object.keys(fields) as WallapopFillKey[]).filter(
      (key) => nextFields[key] !== fields[key],
    );
    if (changedKeys.length === 0) {
      setWallapopStatus('No hay campos que rellenar con estos datos.');
      setWallapopOverwriteConfirm(false);
      return;
    }
    const errorKey: Record<WallapopFillKey, string> = {
      title: 'title',
      description: 'description',
      price: 'priceCents',
      categoryId: 'categoryId',
      wallapopUrl: 'wallapopUrl',
    };
    setForm((previous) => ({ ...previous, ...nextFields }));
    if (changedKeys.includes('categoryId')) setCategoryTouched(true);
    setFieldErrors((previous) => {
      const next = { ...previous };
      for (const key of changedKeys) delete next[errorKey[key]];
      return next;
    });
    setFormError(null);
    setSuccessMessage(null);
    setWallapopOverwriteConfirm(false);
    setWallapopStatus(
      overwrite
        ? 'Datos de Wallapop aplicados, incluidos los campos ya rellenados. Revisa antes de guardar.'
        : 'Datos de Wallapop aplicados en los campos vacíos. Revisa antes de guardar.',
    );
  };

  const discardWallapopPreview = () => {
    clearWallapopPreview();
  };

  const handleImportWallapopPhotos = async () => {
    if (!wallapopPreview || saving || wallapopLoading || processingPhotos !== null) return;
    const selectedUrls = wallapopPreview.images
      .filter((image) => selectedWallapopImages[image.url])
      .map((image) => image.url);
    if (selectedUrls.length === 0) {
      setWallapopError('Selecciona al menos una foto del anuncio para importar.');
      return;
    }
    const remaining = MAX_PRODUCT_IMAGES - images.length;
    if (remaining <= 0) {
      setWallapopError(`Ya tienes el máximo de ${MAX_PRODUCT_IMAGES} fotos.`);
      return;
    }
    const accepted = selectedUrls.slice(0, remaining);
    const errors: string[] = [];
    if (selectedUrls.length > accepted.length) {
      errors.push(`Solo puedes añadir ${remaining} foto(s) más (máximo ${MAX_PRODUCT_IMAGES}).`);
    }
    setWallapopError(null);
    setPhotoErrors([]);
    setSuccessMessage(null);
    const succeeded: string[] = [];
    let imported = 0;
    setProcessingPhotos(`Importando fotos de Wallapop (0/${accepted.length})…`);
    try {
      for (let index = 0; index < accepted.length; index += 1) {
        const url = accepted[index];
        if (!url) continue;
        setProcessingPhotos(`Importando foto de Wallapop (${index + 1}/${accepted.length})…`);
        try {
          const blob = await api.fetchWallapopImage(url);
          const contentType = blob.type.startsWith('image/') ? blob.type : 'image/jpeg';
          const extension = contentType.includes('png')
            ? 'png'
            : contentType.includes('webp')
              ? 'webp'
              : 'jpg';
          const file = new File([blob], `wallapop-${index + 1}.${extension}`, {
            type: contentType,
          });
          const processed = await processImageFile(file);
          trackPendingUrl(processed.previewUrl);
          const pending = pendingFromProcessed(processed, crypto.randomUUID());
          imported += 1;
          const suffix = ` (foto ${imported})`;
          const base = (wallapopPreview.title.trim() || 'Foto de Wallapop').slice(
            0,
            Math.max(1, 300 - suffix.length),
          );
          pending.altText = `${base}${suffix}`;
          setImages((previous) => [...previous, pending]);
          succeeded.push(url);
        } catch (error) {
          errors.push(`Foto ${index + 1}: ${errorMessage(error, 'No se pudo importar la foto')}`);
        }
      }
    } finally {
      setProcessingPhotos(null);
    }
    if (errors.length > 0) setPhotoErrors(errors);
    if (imported > 0) {
      setWallapopPreview((previous) =>
        previous
          ? {
              ...previous,
              images: previous.images.filter((image) => !succeeded.includes(image.url)),
            }
          : previous,
      );
      setSelectedWallapopImages((previous) => {
        const next = { ...previous };
        for (const url of succeeded) delete next[url];
        return next;
      });
      setWallapopStatus(
        `${imported} foto(s) de Wallapop añadidas como pendientes de subir al guardar. Revisa y guarda los cambios.`,
      );
    }
  };

  const removePhoto = (photo: PhotoItem) => {
    if (photo.kind === 'pending') releasePendingUrl(photo.previewUrl);
    setImages((previous) =>
      previous.filter((item) =>
        item.kind === 'pending'
          ? photo.kind !== 'pending' || item.tempId !== photo.tempId
          : photo.kind !== 'existing' || item.id !== photo.id,
      ),
    );
    clearFieldError('images');
  };

  const movePhoto = (index: number, direction: -1 | 1) => {
    setImages((previous) => {
      const target = index + direction;
      if (index < 0 || index >= previous.length || target < 0 || target >= previous.length) {
        return previous;
      }
      const next = [...previous];
      const current = next[index];
      const other = next[target];
      if (!current || !other) return previous;
      next[index] = other;
      next[target] = current;
      return next;
    });
  };

  const makeCover = (index: number) => {
    if (index <= 0) return;
    setImages((previous) => {
      const next = [...previous];
      const [item] = next.splice(index, 1);
      if (item) next.unshift(item);
      return next;
    });
  };

  const updatePhotoAlt = (photo: PhotoItem, altText: string) => {
    setImages((previous) =>
      previous.map((item) => {
        if (photo.kind === 'pending') {
          return item.kind === 'pending' && item.tempId === photo.tempId
            ? { ...item, altText }
            : item;
        }
        return item.kind === 'existing' && item.id === photo.id ? { ...item, altText } : item;
      }),
    );
  };

  const handleSave = async () => {
    if (saving || wallapopLoading || processingPhotos !== null) return;
    setFieldErrors({});
    setFormError(null);
    setSuccessMessage(null);
    setWarnings([]);

    const errors: Record<string, string> = {};
    let priceCents = 0;
    if (form.price.trim() !== '') {
      const parsedPrice = parsePriceToCents(form.price);
      if (parsedPrice === null) {
        errors.priceCents = 'Introduce un precio válido, por ejemplo 14,50.';
      } else {
        priceCents = parsedPrice;
      }
    }
    if (!form.title.trim()) errors.title = 'El título es obligatorio.';
    if (!form.categoryId) errors.categoryId = 'Selecciona una categoría.';
    if (form.status === 'published' && priceCents <= 0 && !errors.priceCents) {
      errors.priceCents = 'El precio debe ser mayor que 0 para publicar.';
    }
    if (form.status === 'published' && images.length === 0) {
      errors.images = 'Añade al menos una foto para publicar la pieza.';
    }

    const candidate: ProductCreateInput = {
      title: form.title.trim(),
      slug: form.slug.trim() === '' ? null : form.slug.trim(),
      description: form.description,
      priceCents,
      categoryId: form.categoryId,
      availability: form.availability,
      isFeatured: form.isFeatured,
      wallapopUrl: form.wallapopUrl.trim() === '' ? null : form.wallapopUrl.trim(),
      instagramUrl: form.instagramUrl.trim() === '' ? null : form.instagramUrl.trim(),
      materials: form.materials.trim() === '' ? null : form.materials.trim(),
      dimensions: form.dimensions.trim() === '' ? null : form.dimensions.trim(),
      care: form.care.trim() === '' ? null : form.care.trim(),
    };
    const parsed = productCreateInputSchema.safeParse(candidate);
    let targetInput: ProductCreateInput | null = null;
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const key = issue.path.map(String).join('.') || 'form';
        if (!errors[key]) errors[key] = issue.message;
      }
    } else {
      targetInput = parsed.data;
    }
    if (Object.keys(errors).length > 0 || !targetInput) {
      setFieldErrors(errors);
      setFormError('Revisa los campos marcados antes de guardar.');
      return;
    }

    setSaving(true);
    const targetStatus = form.status;
    const collectedWarnings: ProductWarning[] = [];
    let currentId = draftId;
    let currentProduct = savedProduct;

    try {
      if (!currentId) {
        const created = await api.createProduct(targetInput);
        currentId = created.product.id;
        currentProduct = created.product;
        setDraftId(currentId);
        setSavedProduct(created.product);
        setForm((previous) => ({
          ...previous,
          slug: created.product.slug,
          status: previous.status,
        }));
        setSlugTouched(true);
      } else {
        const updated = await api.updateProduct(currentId, targetInput);
        currentProduct = updated.product;
        setSavedProduct(updated.product);
        collectedWarnings.push(...updated.warnings);
        setForm((previous) => ({ ...previous, slug: updated.product.slug }));
      }

      if (!currentId) throw new Error('No se pudo identificar el producto');

      let baselineImages = [...(currentProduct?.images ?? [])];
      const localExistingIds = new Set(
        images
          .filter((item): item is ExistingPhoto => item.kind === 'existing')
          .map((item) => item.id),
      );
      const removedImages = baselineImages.filter((image) => !localExistingIds.has(image.id));
      for (const removed of removedImages) {
        try {
          const response = await api.deleteProductImage(currentId, removed.id);
          baselineImages = response.images;
          setSavedProduct((previous) =>
            previous ? { ...previous, images: response.images } : previous,
          );
        } catch (error) {
          if (error instanceof ApiError && error.status === 404) {
            baselineImages = baselineImages.filter((image) => image.id !== removed.id);
            setSavedProduct((previous) =>
              previous ? { ...previous, images: baselineImages } : previous,
            );
            continue;
          }
          throw error;
        }
      }

      const uploadedIds = new Map<string, string>();
      for (const photo of images) {
        if (photo.kind !== 'pending') continue;
        setImages((previous) =>
          previous.map((item) =>
            item.kind === 'pending' && item.tempId === photo.tempId
              ? { ...item, status: 'uploading', progress: 0, error: null }
              : item,
          ),
        );
        try {
          const meta: ProductImageMeta = {
            altText: photo.altText.trim(),
            format: photo.format,
            variantWidths: photo.variantWidths,
            width: photo.width,
            height: photo.height,
          };
          const response = await api.uploadProductImage(
            currentId,
            meta,
            photo.variants.map((variant) => ({ width: variant.width, blob: variant.blob })),
            (ratio) => {
              setImages((previous) =>
                previous.map((item) =>
                  item.kind === 'pending' && item.tempId === photo.tempId
                    ? { ...item, progress: ratio }
                    : item,
                ),
              );
            },
          );
          uploadedIds.set(photo.tempId, response.image.id);
          releasePendingUrl(photo.previewUrl);
          const existing = existingFromImage(response.image);
          baselineImages = [...baselineImages, response.image];
          setImages((previous) =>
            previous.map((item) =>
              item.kind === 'pending' && item.tempId === photo.tempId ? existing : item,
            ),
          );
          setSavedProduct((previous) =>
            previous ? { ...previous, images: baselineImages } : previous,
          );
        } catch (error) {
          const message = errorMessage(error, 'No se pudo subir la imagen');
          setImages((previous) =>
            previous.map((item) =>
              item.kind === 'pending' && item.tempId === photo.tempId
                ? { ...item, status: 'error', error: message }
                : item,
            ),
          );
          throw error;
        }
      }

      for (const photo of images) {
        if (photo.kind !== 'existing') continue;
        const altText = photo.altText.trim();
        if (altText === photo.originalAltText) continue;
        const response = await api.updateProductImageAlt(currentId, photo.id, altText);
        setImages((previous) =>
          previous.map((item) =>
            item.kind === 'existing' && item.id === photo.id
              ? {
                  ...item,
                  altText: response.image.altText,
                  originalAltText: response.image.altText,
                }
              : item,
          ),
        );
      }

      const orderedIds: string[] = [];
      for (const photo of images) {
        if (photo.kind === 'existing') orderedIds.push(photo.id);
        else {
          const uploadedId = uploadedIds.get(photo.tempId);
          if (uploadedId) orderedIds.push(uploadedId);
        }
      }
      if (orderedIds.length > 0) {
        const response = await api.reorderProductImages(currentId, orderedIds);
        baselineImages = response.images;
        setSavedProduct((previous) =>
          previous ? { ...previous, images: response.images } : previous,
        );
      }

      const statusBefore = currentProduct?.status ?? 'draft';
      if (targetStatus !== statusBefore) {
        const statusUpdate: ProductUpdateInput = { status: targetStatus };
        const updated = await api.updateProduct(currentId, statusUpdate);
        currentProduct = updated.product;
        setSavedProduct(updated.product);
        collectedWarnings.push(...updated.warnings);
      }

      const finalResponse = await api.product(currentId);
      const finalProduct = finalResponse.product;
      setSavedProduct(finalProduct);
      setDraftId(finalProduct.id);
      setForm(formFromProduct(finalProduct));
      setImages(finalProduct.images.map((image) => existingFromImage(image)));
      setSlugTouched(true);
      setCategoryTouched(true);
      clearWallapopPreview();
      setWarnings(collectedWarnings);
      setSuccessMessage(
        'Cambios guardados. Recuerda pulsar «Publicar cambios» en Resumen para actualizar la web pública.',
      );
      if (!productId) {
        navigate(`/productos/${finalProduct.id}`, { replace: true });
      }
    } catch (error) {
      const issues = fieldIssuesFromError(error);
      if (issues.length > 0) setFieldErrors(issuesToMap(issues));
      setFormError(errorMessage(error, 'No se pudo guardar el producto'));
      if (currentId) {
        try {
          const fresh = await api.product(currentId);
          setDraftId(fresh.product.id);
          setSavedProduct(fresh.product);
        } catch {
          // Keep the local editor state if the refresh also fails.
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!draftId || !savedProduct || savedProduct.status !== 'draft') return;
    const confirmed = window.confirm(
      '¿Eliminar este borrador y todas sus fotos? Esta acción no se puede deshacer.',
    );
    if (!confirmed) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.deleteProduct(draftId);
      navigate('/productos');
    } catch (error) {
      setFormError(errorMessage(error, 'No se pudo eliminar el borrador'));
      setSaving(false);
    }
  };

  if (loading) return <p className="muted">Cargando producto…</p>;

  if (notFound) {
    return (
      <section className="panel">
        <h2>Producto no encontrado</h2>
        <p className="muted">No existe ninguna pieza con ese identificador.</p>
        <Link to="/productos" className="btn">
          Volver a productos
        </Link>
      </section>
    );
  }

  if (loadError || !categories) {
    return (
      <section className="panel" role="alert">
        <h2>No se pudo cargar el producto</h2>
        <p>{loadError ?? 'No se pudieron cargar las categorías'}</p>
        <button type="button" className="btn" onClick={() => setReloadNonce((value) => value + 1)}>
          Reintentar
        </button>
        <Link to="/productos" className="btn btn-ghost">
          Volver a productos
        </Link>
      </section>
    );
  }

  if (savedProduct?.status === 'archived') {
    return <ArchivedProductView me={me} product={savedProduct} />;
  }

  const statusOptions: FormStatus[] =
    savedProduct?.status === 'published' ? ['published', 'archived'] : ['draft', 'published'];
  const slugPreview = slugify(form.title.trim());
  const topIssues = Object.entries(fieldErrors);
  const contactWarning =
    form.status === 'published' &&
    form.wallapopUrl.trim() === '' &&
    form.instagramUrl.trim() === '';
  const publishedSlugWarning =
    savedProduct?.status === 'published' &&
    form.slug.trim() !== '' &&
    form.slug.trim() !== savedProduct.slug;
  const wallapopPlan = wallapopPreview
    ? planWallapopFill(
        {
          title: form.title,
          description: form.description,
          price: form.price,
          categoryId: form.categoryId,
          wallapopUrl: form.wallapopUrl,
        },
        wallapopPreview,
        categories,
        { treatCategoryAsEmpty: !categoryTouched },
      )
    : null;
  const wallapopSelectedCount = wallapopPreview
    ? wallapopPreview.images.filter((image) => selectedWallapopImages[image.url]).length
    : 0;
  const wallapopRemainingSlots = Math.max(0, MAX_PRODUCT_IMAGES - images.length);
  const wallapopSuggestedCategory = wallapopPreview
    ? categories.find((category) => category.slug === wallapopPreview.categoryHintSlug)
    : undefined;
  const wallapopBusy = saving || wallapopLoading || processingPhotos !== null;

  return (
    <>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            <Link to="/productos" className="text-link">
              Productos
            </Link>
          </p>
          <h1>{savedProduct ? savedProduct.title : 'Nuevo producto'}</h1>
          {savedProduct ? (
            <div className="badge-row">
              <span className={`badge badge-status-${savedProduct.status}`}>
                {PRODUCT_STATUS_LABELS[savedProduct.status] ?? savedProduct.status}
              </span>
              <span className={`badge badge-avail-${savedProduct.availability}`}>
                {AVAILABILITY_LABELS[savedProduct.availability] ?? savedProduct.availability}
              </span>
            </div>
          ) : null}
        </div>
      </div>

      <p className="notice notice-neutral">
        {savedProduct
          ? 'Los cambios se guardan en la base de datos y solo salen a la web al pulsar «Publicar cambios» en Resumen.'
          : 'Guarda el borrador para poder subir las fotos. Podrás publicarlo cuando esté completo.'}
      </p>

      <form
        className="product-form"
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

          {warnings.map((warning) => (
            <p key={warning.code} className="notice notice-warning" role="status">
              {warning.message}
            </p>
          ))}

          {contactWarning ? (
            <p className="notice notice-warning">
              Esta pieza no tiene enlace de Wallapop ni de Instagram. Se publicará sin botón de
              compra directa.
            </p>
          ) : null}

          <section className="panel" aria-labelledby="product-basic-heading">
            <h2 id="product-basic-heading">Datos de la pieza</h2>
            <div className="form-grid">
              <div className="field field-full">
                <label htmlFor="product-title">Título</label>
                <input
                  id="product-title"
                  type="text"
                  value={form.title}
                  onChange={(event) => handleTitleChange(event.target.value)}
                  required
                  maxLength={140}
                  aria-invalid={Boolean(fieldErrors.title)}
                  aria-describedby={fieldErrors.title ? 'product-title-error' : undefined}
                />
                <FieldError id="product-title-error" message={fieldErrors.title} />
              </div>

              <div className="field field-full">
                <label htmlFor="product-slug">Slug (URL)</label>
                <input
                  id="product-slug"
                  type="text"
                  value={form.slug}
                  onChange={(event) => {
                    setSlugTouched(true);
                    updateForm('slug', event.target.value);
                  }}
                  placeholder={
                    !slugTouched && slugPreview
                      ? `Se generará: ${slugPreview}`
                      : 'se-generará-al-guardar'
                  }
                  maxLength={80}
                  aria-invalid={Boolean(fieldErrors.slug)}
                  aria-describedby={
                    fieldErrors.slug
                      ? 'product-slug-error'
                      : publishedSlugWarning
                        ? 'product-slug-warning'
                        : 'product-slug-hint'
                  }
                />
                <p className="field-hint" id="product-slug-hint">
                  Minúsculas, números y guiones. Se usa en la dirección pública de la pieza.
                </p>
                {publishedSlugWarning ? (
                  <p className="field-hint field-warning" id="product-slug-warning">
                    Esta pieza ya está publicada: cambiar el slug cambia su URL y no hay
                    redirecciones.
                  </p>
                ) : null}
                <FieldError id="product-slug-error" message={fieldErrors.slug} />
              </div>

              <div className="field">
                <label htmlFor="product-category">Categoría</label>
                <select
                  id="product-category"
                  value={form.categoryId}
                  onChange={(event) => updateForm('categoryId', event.target.value)}
                  required
                  aria-invalid={Boolean(fieldErrors.categoryId)}
                  aria-describedby={fieldErrors.categoryId ? 'product-category-error' : undefined}
                >
                  <option value="">Selecciona una categoría</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
                <FieldError id="product-category-error" message={fieldErrors.categoryId} />
              </div>

              <div className="field">
                <label htmlFor="product-status">Estado</label>
                <select
                  id="product-status"
                  value={form.status}
                  onChange={(event) => updateForm('status', event.target.value as FormStatus)}
                  disabled={saving}
                  aria-describedby="product-status-hint"
                >
                  {statusOptions.map((status) => (
                    <option key={status} value={status}>
                      {PRODUCT_STATUS_LABELS[status] ?? status}
                    </option>
                  ))}
                </select>
                <p className="field-hint" id="product-status-hint">
                  «Publicada» la incluye en el próximo snapshot; «Archivada» la oculta de la web
                  conservando el historial.
                </p>
              </div>

              <div className="field">
                <label htmlFor="product-price">Precio (€)</label>
                <input
                  id="product-price"
                  type="text"
                  inputMode="decimal"
                  value={form.price}
                  onChange={(event) => updateForm('price', event.target.value)}
                  placeholder="14,50"
                  aria-invalid={Boolean(fieldErrors.priceCents)}
                  aria-describedby={
                    fieldErrors.priceCents ? 'product-price-error' : 'product-price-hint'
                  }
                />
                <p className="field-hint" id="product-price-hint">
                  Puedes dejar 0 en un borrador; para publicar debe ser mayor que 0.
                </p>
                <FieldError id="product-price-error" message={fieldErrors.priceCents} />
              </div>

              <div className="field">
                <label htmlFor="product-availability">Disponibilidad</label>
                <select
                  id="product-availability"
                  value={form.availability}
                  onChange={(event) =>
                    updateForm('availability', event.target.value as FormAvailability)
                  }
                  aria-describedby="product-availability-hint"
                >
                  <option value="available">Disponible</option>
                  <option value="reserved">Reservado</option>
                  <option value="sold">Vendido</option>
                </select>
                <p className="field-hint" id="product-availability-hint">
                  Las piezas vendidas siguen visibles en gris y con el texto de estado.
                </p>
              </div>

              <div className="field field-checkbox field-full">
                <label htmlFor="product-featured">
                  <input
                    id="product-featured"
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(event) => updateForm('isFeatured', event.target.checked)}
                  />
                  Destacada en la portada
                </label>
                <p className="field-hint">Se muestra entre las primeras piezas disponibles.</p>
              </div>

              <div className="field">
                <label htmlFor="product-wallapop">URL de Wallapop</label>
                <input
                  id="product-wallapop"
                  type="url"
                  inputMode="url"
                  value={form.wallapopUrl}
                  onChange={(event) => handleWallapopUrlChange(event.target.value)}
                  placeholder="https://es.wallapop.com/item/..."
                  aria-invalid={Boolean(fieldErrors.wallapopUrl)}
                  aria-describedby={
                    fieldErrors.wallapopUrl
                      ? 'product-wallapop-error product-wallapop-hint'
                      : 'product-wallapop-hint'
                  }
                />
                <p className="field-hint" id="product-wallapop-hint">
                  Pega el enlace del anuncio y pulsa «Rellenar desde Wallapop». Se rellenan solo los
                  campos vacíos; revisa antes de guardar.
                </p>
                <div className="actions wallapop-assist-actions">
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={wallapopBusy || form.wallapopUrl.trim() === ''}
                    onClick={() => void handleWallapopPreview()}
                  >
                    {wallapopLoading ? 'Leyendo anuncio…' : 'Rellenar desde Wallapop'}
                  </button>
                </div>
                <FieldError id="product-wallapop-error" message={fieldErrors.wallapopUrl} />
                {wallapopError ? (
                  <p className="field-error" role="alert">
                    {wallapopError}
                  </p>
                ) : null}
              </div>

              <div className="field">
                <label htmlFor="product-instagram">URL de Instagram (opcional)</label>
                <input
                  id="product-instagram"
                  type="url"
                  inputMode="url"
                  value={form.instagramUrl}
                  onChange={(event) => updateForm('instagramUrl', event.target.value)}
                  placeholder="https://www.instagram.com/p/..."
                  aria-invalid={Boolean(fieldErrors.instagramUrl)}
                  aria-describedby={
                    fieldErrors.instagramUrl ? 'product-instagram-error' : undefined
                  }
                />
                <FieldError id="product-instagram-error" message={fieldErrors.instagramUrl} />
              </div>

              <div className="field field-full">
                <label htmlFor="product-description">Descripción</label>
                <textarea
                  id="product-description"
                  value={form.description}
                  onChange={(event) => updateForm('description', event.target.value)}
                  maxLength={5000}
                  rows={5}
                  aria-invalid={Boolean(fieldErrors.description)}
                  aria-describedby={
                    fieldErrors.description ? 'product-description-error' : undefined
                  }
                />
                <FieldError id="product-description-error" message={fieldErrors.description} />
              </div>

              <div className="field">
                <label htmlFor="product-materials">Materiales (opcional)</label>
                <textarea
                  id="product-materials"
                  value={form.materials}
                  onChange={(event) => updateForm('materials', event.target.value)}
                  maxLength={2000}
                  rows={3}
                  aria-invalid={Boolean(fieldErrors.materials)}
                  aria-describedby={fieldErrors.materials ? 'product-materials-error' : undefined}
                />
                <FieldError id="product-materials-error" message={fieldErrors.materials} />
              </div>

              <div className="field">
                <label htmlFor="product-dimensions">Medidas aproximadas (opcional)</label>
                <textarea
                  id="product-dimensions"
                  value={form.dimensions}
                  onChange={(event) => updateForm('dimensions', event.target.value)}
                  maxLength={1000}
                  rows={3}
                  aria-invalid={Boolean(fieldErrors.dimensions)}
                  aria-describedby={fieldErrors.dimensions ? 'product-dimensions-error' : undefined}
                />
                <FieldError id="product-dimensions-error" message={fieldErrors.dimensions} />
              </div>

              <div className="field field-full">
                <label htmlFor="product-care">Cuidados (opcional)</label>
                <textarea
                  id="product-care"
                  value={form.care}
                  onChange={(event) => updateForm('care', event.target.value)}
                  maxLength={2000}
                  rows={3}
                  aria-invalid={Boolean(fieldErrors.care)}
                  aria-describedby={fieldErrors.care ? 'product-care-error' : undefined}
                />
                <FieldError id="product-care-error" message={fieldErrors.care} />
              </div>
            </div>
          </section>

          {wallapopPreview && wallapopPlan ? (
            <section className="panel" aria-labelledby="wallapop-preview-heading">
              <h2 id="wallapop-preview-heading">Vista previa de Wallapop</h2>
              <p className="muted small">
                Revisa los datos del anuncio. No se guarda ni publica nada automáticamente.
              </p>
              <dl className="meta-list wallapop-preview-meta">
                <div>
                  <dt>Título</dt>
                  <dd>{wallapopPreview.title}</dd>
                </div>
                <div>
                  <dt>Precio</dt>
                  <dd>{formatPrice(wallapopPreview.priceCents, 'EUR')}</dd>
                </div>
                <div>
                  <dt>Categoría sugerida</dt>
                  <dd>{wallapopSuggestedCategory?.name ?? 'Sin coincidencia'}</dd>
                </div>
                <div>
                  <dt>Fotos en el anuncio</dt>
                  <dd>{wallapopPreview.images.length}</dd>
                </div>
              </dl>
              {wallapopPreview.description ? (
                <p className="wallapop-preview-description">{wallapopPreview.description}</p>
              ) : null}
              {wallapopStatus ? (
                <p className="notice notice-neutral" role="status">
                  {wallapopStatus}
                </p>
              ) : null}
              <div className="actions">
                <button
                  type="button"
                  className="btn btn-sm btn-accent"
                  disabled={wallapopBusy || wallapopPlan.emptyKeys.length === 0}
                  onClick={() => handleApplyWallapopFill(false)}
                >
                  Rellenar campos vacíos
                </button>
                {wallapopPlan.conflictKeys.length > 0 ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={wallapopBusy}
                    onClick={() => setWallapopOverwriteConfirm(true)}
                  >
                    Sobrescribir campos rellenados…
                  </button>
                ) : null}
                <button
                  type="button"
                  className="btn btn-sm btn-ghost"
                  disabled={wallapopBusy}
                  onClick={discardWallapopPreview}
                >
                  Descartar vista previa
                </button>
              </div>
              {wallapopPlan.emptyKeys.length === 0 &&
              wallapopPlan.conflictKeys.length === 0 &&
              wallapopPreview.images.length === 0 ? (
                <p className="muted small">Los campos ya coinciden con el anuncio.</p>
              ) : null}
              {wallapopOverwriteConfirm ? (
                <div className="notice notice-warning" role="alert">
                  <p>
                    Se reemplazarán estos campos ya rellenados:{' '}
                    {wallapopPlan.conflictKeys.map((key) => WALLAPOP_FILL_LABELS[key]).join(', ')}.
                  </p>
                  <div className="actions">
                    <button
                      type="button"
                      className="btn btn-sm btn-danger"
                      disabled={wallapopBusy}
                      onClick={() => handleApplyWallapopFill(true)}
                    >
                      Sí, reemplazar
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      disabled={wallapopBusy}
                      onClick={() => setWallapopOverwriteConfirm(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              ) : null}
              {wallapopPreview.images.length > 0 ? (
                <div className="wallapop-photos">
                  <h3>Fotos del anuncio</h3>
                  <p className="muted small">
                    Se descargan a través del admin y se procesan en tu navegador como el resto de
                    fotos; la web pública nunca enlaza directamente a Wallapop.
                  </p>
                  <p className="field-hint">
                    {wallapopRemainingSlots === 0
                      ? `Ya tienes el máximo de ${MAX_PRODUCT_IMAGES} fotos.`
                      : `Puedes añadir hasta ${wallapopRemainingSlots} foto(s) más (máximo ${MAX_PRODUCT_IMAGES}).`}
                  </p>
                  <div className="wallapop-photo-grid">
                    {wallapopPreview.images.map((image, index) => {
                      const checked = Boolean(selectedWallapopImages[image.url]);
                      const disabled =
                        wallapopBusy ||
                        (!checked && wallapopSelectedCount >= wallapopRemainingSlots);
                      return (
                        <label
                          key={image.url}
                          className={`wallapop-photo-option${checked ? ' is-selected' : ''}`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            onChange={(event) => {
                              const nextChecked = event.target.checked;
                              setSelectedWallapopImages((previous) => ({
                                ...previous,
                                [image.url]: nextChecked,
                              }));
                              setWallapopError(null);
                            }}
                          />
                          <img
                            src={wallapopImageProxyUrl(image.url)}
                            alt=""
                            loading="lazy"
                            width="96"
                            height="96"
                          />
                          <span>Foto {index + 1}</span>
                        </label>
                      );
                    })}
                  </div>
                  <div className="actions">
                    <button
                      type="button"
                      className="btn btn-sm"
                      disabled={
                        wallapopBusy || wallapopSelectedCount === 0 || wallapopRemainingSlots === 0
                      }
                      onClick={() => void handleImportWallapopPhotos()}
                    >
                      Importar fotos seleccionadas ({wallapopSelectedCount})
                    </button>
                  </div>
                </div>
              ) : (
                <p className="muted small">Este anuncio no tiene fotos disponibles.</p>
              )}
            </section>
          ) : null}

          <section className="panel" aria-labelledby="product-photos-heading">
            <div className="panel-head">
              <div>
                <h2 id="product-photos-heading">Fotos</h2>
                <p className="muted small">
                  La primera foto es la portada. Máximo {MAX_PRODUCT_IMAGES} fotos; JPEG, PNG o WebP
                  de hasta 15 MB.
                </p>
              </div>
              <span className="badge badge-neutral">
                {images.length} / {MAX_PRODUCT_IMAGES}
              </span>
            </div>

            <div className="field">
              <label htmlFor="product-photos">Añadir fotos</label>
              <input
                ref={fileInputRef}
                id="product-photos"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                multiple
                disabled={
                  saving ||
                  wallapopLoading ||
                  processingPhotos !== null ||
                  images.length >= MAX_PRODUCT_IMAGES
                }
                onChange={(event) => void handlePhotoFiles(event.target.files)}
                aria-describedby={
                  fieldErrors.images ? 'product-photos-error' : 'product-photos-hint'
                }
              />
              <p className="field-hint" id="product-photos-hint">
                Se orientan, se quitan los datos EXIF y se preparan variantes 480/960/1600 px. El
                original no se sube.
              </p>
              <FieldError id="product-photos-error" message={fieldErrors.images} />
            </div>

            {processingPhotos ? (
              <p className="notice notice-neutral" role="status">
                {processingPhotos}
              </p>
            ) : null}

            {photoErrors.length > 0 ? (
              <div className="notice notice-danger" role="alert">
                <p>Algunas fotos no se pudieron preparar:</p>
                <ul>
                  {photoErrors.map((message) => (
                    <li key={message}>{message}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            {images.length === 0 ? (
              <p className="empty-state">Aún no hay fotos. Añade al menos una para publicar.</p>
            ) : (
              <ul className="photo-list">
                {images.map((photo, index) => {
                  const photoKey = photo.kind === 'existing' ? photo.id : photo.tempId;
                  const altId = `photo-alt-${photoKey}`;
                  const altLabelId = `photo-alt-label-${photoKey}`;
                  return (
                    <li key={photoKey} className="photo-card">
                      <div className="photo-preview">
                        <PhotoPreview me={me} photo={photo} />
                        {index === 0 ? <span className="photo-cover-badge">Portada</span> : null}
                      </div>
                      <div className="photo-details">
                        <div className="photo-meta">
                          <strong>{index === 0 ? 'Portada' : `Foto ${index + 1}`}</strong>
                          {photo.kind === 'pending' ? (
                            <span className="muted small">{photo.fileName}</span>
                          ) : null}
                        </div>
                        <label className="photo-alt-label" id={altLabelId} htmlFor={altId}>
                          Texto alternativo
                        </label>
                        <input
                          id={altId}
                          type="text"
                          value={photo.altText}
                          onChange={(event) => updatePhotoAlt(photo, event.target.value)}
                          maxLength={300}
                          placeholder="Describe lo que se ve en la foto"
                          aria-labelledby={altLabelId}
                        />
                        {photo.kind === 'pending' ? (
                          <>
                            <p className="photo-status" role="status">
                              {photo.status === 'uploading'
                                ? `Subiendo… ${Math.round(photo.progress * 100)}%`
                                : photo.status === 'error'
                                  ? `Error: ${photo.error ?? 'No se pudo subir'}`
                                  : 'Lista para subir al guardar'}
                            </p>
                            {photo.status === 'uploading' ? (
                              <progress
                                max={1}
                                value={photo.progress}
                                aria-label="Progreso de subida"
                              />
                            ) : null}
                            {photo.status === 'error' ? (
                              <button
                                type="button"
                                className="btn btn-sm"
                                disabled={saving}
                                onClick={() => void handleSave()}
                              >
                                Reintentar subida
                              </button>
                            ) : null}
                          </>
                        ) : null}
                        <div className="photo-actions">
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={index === 0 || saving}
                            onClick={() => movePhoto(index, -1)}
                            aria-label={`Subir foto ${index + 1}`}
                          >
                            Subir
                          </button>
                          <button
                            type="button"
                            className="btn btn-sm"
                            disabled={index === images.length - 1 || saving}
                            onClick={() => movePhoto(index, 1)}
                            aria-label={`Bajar foto ${index + 1}`}
                          >
                            Bajar
                          </button>
                          {index > 0 ? (
                            <button
                              type="button"
                              className="btn btn-sm"
                              disabled={saving}
                              onClick={() => makeCover(index)}
                            >
                              Usar como portada
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="btn btn-sm btn-danger"
                            disabled={saving}
                            onClick={() => removePhoto(photo)}
                            aria-label={`Quitar foto ${index + 1}`}
                          >
                            Quitar
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </fieldset>

        <div className="form-actions">
          <button
            type="submit"
            className="btn btn-accent"
            disabled={saving || wallapopLoading || processingPhotos !== null}
          >
            {saving
              ? 'Guardando…'
              : savedProduct
                ? 'Guardar cambios'
                : form.status === 'published'
                  ? 'Guardar y publicar pieza'
                  : 'Guardar borrador'}
          </button>
          <Link to="/productos" className="btn btn-ghost">
            Volver a productos
          </Link>
          {savedProduct?.status === 'draft' && draftId ? (
            <button
              type="button"
              className="btn btn-danger"
              disabled={saving}
              onClick={() => void handleDeleteDraft()}
            >
              Eliminar borrador
            </button>
          ) : null}
        </div>
      </form>
    </>
  );
}

export function ProductoDetalle({ me, id }: { me: MeResponse; id: string }) {
  return <ProductForm me={me} productId={id} />;
}

export function ProductoNuevo({ me }: { me: MeResponse }) {
  return <ProductForm me={me} />;
}
