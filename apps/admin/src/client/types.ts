export interface Identity {
  email: string;
  isLocalDev: boolean;
}

export interface MeResponse {
  identity: Identity;
  environment: string | null;
  isLocalDev: boolean;
  mediaBaseUrl: string;
}

export interface PublishEvent {
  id: string;
  actorEmail: string;
  snapshotKey: string;
  snapshotRevision: string;
  requestedAt: string;
  status: string;
  confirmedAt: string | null;
  note: string | null;
}

export interface CurrentPointer {
  revision: string;
  snapshotKey: string;
  publishedAt: string;
}

export interface PublishIssue {
  path: string;
  message: string;
}

export interface FieldIssue {
  path: string;
  message: string;
}

export interface ProductWarning {
  code: string;
  message: string;
}

export type PublishConfirmation =
  'not_published' | 'live' | 'pending' | 'unconfirmed' | 'hook_failed';

export interface PublishState {
  latestEvent: PublishEvent | null;
  currentPointer: CurrentPointer | null;
  live: boolean;
  hasUnpublishedChanges: boolean;
  pendingRevision: string | null;
  validationErrors: PublishIssue[];
  manifestRevision: string | null;
  manifestError: string | null;
  confirmation: PublishConfirmation;
  confirmationDeadline: string | null;
}

export interface SummaryResponse {
  counts: {
    products: { draft: number; published: number; archived: number; total: number };
    availability: { available: number; reserved: number; sold: number };
    commissions: { new: number; replied: number; archived: number; total: number };
  };
  publish: PublishState;
  environment: string | null;
  isLocalDev: boolean;
}

export interface AdminImage {
  id: string;
  baseKey: string;
  altText: string;
  format: string;
  variantWidths: number[];
  width: number | null;
  height: number | null;
  position: number;
}

export interface AdminProduct {
  id: string;
  slug: string;
  title: string;
  description: string;
  priceCents: number;
  currency: string;
  categoryId: string;
  categoryName: string;
  categorySlug: string;
  status: string;
  availability: string;
  isFeatured: boolean;
  wallapopUrl: string | null;
  instagramUrl: string | null;
  materials: string | null;
  dimensions: string | null;
  care: string | null;
  publishedAt: string | null;
  soldAt: string | null;
  createdAt: string;
  updatedAt: string;
  images: AdminImage[];
}

export interface Category {
  id: string;
  slug: string;
  name: string;
  position: number;
  productCount: number;
}

export type CommissionStatus = 'new' | 'replied' | 'archived';

export interface Commission {
  id: string;
  name: string;
  contact: string;
  contactType: 'email' | 'instagram';
  message: string;
  budget: string | null;
  referenceImageKey: string | null;
  status: CommissionStatus;
  consentAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface ContentImage {
  id: string;
  baseKey: string;
  altText: string;
  format: string;
  variantWidths: number[];
  width: number | null;
  height: number | null;
  createdAt: string;
}

export interface HeroContent {
  kicker?: string;
  title: string;
  subtitle: string;
  caption?: string;
  imageId: string | null;
}

export interface AboutProcessCard {
  title: string;
  body: string;
}

export interface AboutContent {
  eyebrow?: string;
  title: string;
  lead?: string;
  body: string;
  processEyebrow?: string;
  processTitle?: string;
  processCards?: AboutProcessCard[];
  imageId: string | null;
}

export interface CommissionContent {
  intro: string;
  process: string;
}

export interface SocialLinks {
  instagram: string | null;
  wallapop: string | null;
  tiktok: string | null;
  x: string | null;
  email: string | null;
  instagramDmUrl: string | null;
}

export interface SiteContent {
  hero: HeroContent;
  about: AboutContent;
  commission: CommissionContent;
  socialLinks: SocialLinks;
  announcement: string;
}

export interface ContentResponse {
  content: {
    hero: HeroContent | null;
    about: AboutContent | null;
    commission: CommissionContent | null;
    socialLinks: SocialLinks | null;
    announcement: string | null;
  };
  contentImages: ContentImage[];
}

export interface OutboxMessage {
  id: string;
  from?: string;
  to?: string[];
  subject?: string;
  text?: string;
  reply_to?: string;
  uploadedAt?: string | null;
}
