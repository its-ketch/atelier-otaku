import {
  instagramDmUrlSchema,
  instagramUrlSchema,
  tiktokUrlSchema,
  wallapopUrlSchema,
  xUrlSchema,
} from './urls.ts';
import { z } from './zod.ts';

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const optionalText = (max: number) => z.string().trim().max(max).optional();

const aboutProcessCardSchema = z
  .object({
    title: text(1, 100),
    body: text(1, 1000),
  })
  .strict();

export const heroContentSchema = z
  .object({
    kicker: optionalText(80),
    title: text(1, 140),
    subtitle: text(1, 280),
    caption: optionalText(140),
    imageId: z.uuid().nullable(),
  })
  .strict();

export const aboutContentSchema = z
  .object({
    eyebrow: optionalText(60),
    title: text(1, 140),
    lead: optionalText(280),
    body: text(1, 4000),
    processEyebrow: optionalText(60),
    processTitle: optionalText(140),
    processCards: z.array(aboutProcessCardSchema).length(3).optional(),
    imageId: z.uuid().nullable(),
  })
  .strict();

export const commissionContentSchema = z
  .object({
    intro: text(1, 1000),
    process: text(1, 4000),
  })
  .strict();

export const socialLinksSchema = z
  .object({
    instagram: instagramUrlSchema.nullable(),
    wallapop: wallapopUrlSchema.nullable(),
    tiktok: tiktokUrlSchema.nullable(),
    x: xUrlSchema.nullable(),
    email: z.string().trim().email().max(254).nullable(),
    instagramDmUrl: instagramDmUrlSchema.nullable(),
  })
  .strict();

export const announcementContentSchema = z.string().trim().max(200);

export const siteContentSchema = z
  .object({
    hero: heroContentSchema,
    about: aboutContentSchema,
    commission: commissionContentSchema,
    socialLinks: socialLinksSchema,
    announcement: announcementContentSchema,
  })
  .strict();

export const siteContentUpdateInputSchema = z.object({ content: siteContentSchema }).strict();

export type HeroContent = z.infer<typeof heroContentSchema>;
export type AboutContent = z.infer<typeof aboutContentSchema>;
export type CommissionContent = z.infer<typeof commissionContentSchema>;
export type SocialLinks = z.infer<typeof socialLinksSchema>;
export type SiteContent = z.infer<typeof siteContentSchema>;
