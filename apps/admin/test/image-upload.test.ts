import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MAX_VARIANT_BYTES } from '@atelier/shared';
import {
  parseImageUploadForm,
  validateContentImageUpload,
  validateProductImageUpload,
} from '../src/worker/image-upload.ts';

function bytes(...parts: number[][]): Uint8Array {
  return Uint8Array.from(parts.flat());
}

function ascii(text: string): number[] {
  return [...text].map((char) => char.charCodeAt(0));
}

function u16be(value: number): number[] {
  return [(value >>> 8) & 0xff, value & 0xff];
}

function u32le(value: number): number[] {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff];
}

function jpegHeader(width: number, height: number): Uint8Array {
  return bytes([0xff, 0xd8, 0xff, 0xc0], u16be(8), [0x08], u16be(height), u16be(width), [0x01]);
}

function webpLosslessHeader(width: number, height: number): Uint8Array {
  const bits = ((width - 1) | ((height - 1) << 14)) >>> 0;
  return bytes(
    ascii('RIFF'),
    u32le(17),
    ascii('WEBP'),
    ascii('VP8L'),
    u32le(5),
    [0x2f],
    u32le(bits),
  );
}

const WEBP_META = {
  altText: 'Pieza de prueba',
  format: 'webp',
  variantWidths: [480, 640],
  width: 640,
  height: 480,
};

function imageFile(bytesValue: Uint8Array, name: string, type = 'image/webp'): File {
  return new File([bytesValue], name, { type });
}

function buildForm(meta: unknown, files: Record<string, File | string>): FormData {
  const form = new FormData();
  form.append('meta', typeof meta === 'string' ? meta : JSON.stringify(meta));
  for (const [key, value] of Object.entries(files)) form.append(key, value);
  return form;
}

function buildWebpForm(meta: unknown = WEBP_META): FormData {
  return buildForm(meta, {
    'variant-480': imageFile(webpLosslessHeader(480, 360), '480.webp'),
    'variant-640': imageFile(webpLosslessHeader(640, 480), '640.webp'),
  });
}

function uploadRequest(form: FormData): Request {
  return new Request('http://localhost:8787/api/products/test/images', {
    method: 'POST',
    body: form,
  });
}

async function validateForm(form: FormData) {
  const parsed = await parseImageUploadForm(uploadRequest(form));
  if (!parsed.ok) throw new Error('Unexpected upload form parsing failure');
  return validateProductImageUpload(parsed.form);
}

test('valid WebP and JPEG uploads pass form parsing and header validation', async () => {
  const webpResult = await validateForm(buildWebpForm());
  assert.equal(webpResult.ok, true);
  if (webpResult.ok) {
    assert.deepEqual(
      webpResult.uploads.map((upload) => upload.width),
      [480, 640],
    );
    assert.equal(webpResult.uploads[0]?.bytes instanceof Uint8Array, true);
  }

  const jpegMeta = { ...WEBP_META, format: 'jpeg' };
  const jpegForm = buildForm(jpegMeta, {
    'variant-480': imageFile(jpegHeader(480, 360), '480.jpg', 'image/jpeg'),
    'variant-640': imageFile(jpegHeader(640, 480), '640.jpg', 'image/jpeg'),
  });
  const jpegResult = await validateForm(jpegForm);
  assert.equal(jpegResult.ok, true);
});

test('content image uploads require alt text', async () => {
  const validParsed = await parseImageUploadForm(uploadRequest(buildWebpForm()));
  assert.equal(validParsed.ok, true);
  if (validParsed.ok) {
    const valid = await validateContentImageUpload(validParsed.form);
    assert.equal(valid.ok, true);
  }

  const noAltForm = buildWebpForm({ ...WEBP_META, altText: '   ' });
  const parsed = await parseImageUploadForm(uploadRequest(noAltForm));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    const result = await validateContentImageUpload(parsed.form);
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.equal(result.status, 422);
      assert.equal(result.fieldErrors?.[0]?.path, 'altText');
    }
  }
});

test('multipart content type, malformed bodies and size limits are enforced', async () => {
  const jsonRequest = new Request('http://localhost:8787/api/products/test/images', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  });
  const wrongType = await parseImageUploadForm(jsonRequest);
  assert.equal(wrongType.ok, false);
  if (!wrongType.ok) assert.equal(wrongType.status, 415);

  const malformedRequest = new Request('http://localhost:8787/api/products/test/images', {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/form-data; boundary=missing' },
    body: 'not-a-multipart-body',
  });
  const malformed = await parseImageUploadForm(malformedRequest);
  assert.equal(malformed.ok, false);
  if (!malformed.ok) assert.equal(malformed.status, 400);

  const limitedRequest = new Request('http://localhost:8787/api/products/test/images', {
    method: 'POST',
    headers: { 'Content-Type': 'multipart/form-data; boundary=limit' },
    body: new Uint8Array(1024),
  });
  const limited = await parseImageUploadForm(limitedRequest, 128);
  assert.equal(limited.ok, false);
  if (!limited.ok) assert.equal(limited.status, 413);
});

test('upload field names, duplicates and missing variants are rejected', async () => {
  const extra = buildWebpForm();
  extra.append('extra', 'not-allowed');
  const extraResult = await validateForm(extra);
  assert.equal(extraResult.ok, false);
  if (!extraResult.ok) assert.equal(extraResult.status, 400);

  const duplicateMeta = buildWebpForm();
  duplicateMeta.append('meta', JSON.stringify(WEBP_META));
  const duplicateMetaResult = await validateForm(duplicateMeta);
  assert.equal(duplicateMetaResult.ok, false);
  if (!duplicateMetaResult.ok) assert.equal(duplicateMetaResult.status, 400);

  const stringVariant = buildForm(WEBP_META, {
    'variant-480': 'not-a-file',
    'variant-640': imageFile(webpLosslessHeader(640, 480), '640.webp'),
  });
  const stringVariantResult = await validateForm(stringVariant);
  assert.equal(stringVariantResult.ok, false);
  if (!stringVariantResult.ok) assert.equal(stringVariantResult.status, 400);

  const undeclared = buildForm(WEBP_META, {
    'variant-480': imageFile(webpLosslessHeader(480, 360), '480.webp'),
    'variant-960': imageFile(webpLosslessHeader(960, 720), '960.webp'),
  });
  const undeclaredResult = await validateForm(undeclared);
  assert.equal(undeclaredResult.ok, false);
  if (!undeclaredResult.ok) assert.equal(undeclaredResult.status, 422);

  const missing = buildForm(WEBP_META, {
    'variant-480': imageFile(webpLosslessHeader(480, 360), '480.webp'),
  });
  const missingResult = await validateForm(missing);
  assert.equal(missingResult.ok, false);
  if (!missingResult.ok) assert.equal(missingResult.status, 422);

  const invalidJson = buildForm('{', {});
  const invalidJsonResult = await validateForm(invalidJson);
  assert.equal(invalidJsonResult.ok, false);
  if (!invalidJsonResult.ok) assert.equal(invalidJsonResult.status, 400);
});

test('metadata widths must match the source width rule', async () => {
  const upscaled = buildForm(
    { ...WEBP_META, variantWidths: [480, 1600], width: 640 },
    {
      'variant-480': imageFile(webpLosslessHeader(480, 360), '480.webp'),
      'variant-1600': imageFile(webpLosslessHeader(1600, 1200), '1600.webp'),
    },
  );
  const result = await validateForm(upscaled);
  assert.equal(result.ok, false);
  if (!result.ok) {
    assert.equal(result.status, 422);
    assert.equal(result.fieldErrors?.[0]?.path, 'variantWidths');
  }
});

test('file format, header dimensions and payload integrity are verified', async () => {
  const wrongFormatMeta = { ...WEBP_META, format: 'jpeg' };
  const wrongFormat = await validateForm(buildWebpForm(wrongFormatMeta));
  assert.equal(wrongFormat.ok, false);
  if (!wrongFormat.ok && wrongFormat.status === 422) {
    assert.match(wrongFormat.error, /formato declarado/);
  }

  const spoofedDimensions = buildForm(WEBP_META, {
    'variant-480': imageFile(webpLosslessHeader(640, 480), '480.webp'),
    'variant-640': imageFile(webpLosslessHeader(640, 480), '640.webp'),
  });
  const spoofedResult = await validateForm(spoofedDimensions);
  assert.equal(spoofedResult.ok, false);
  if (!spoofedResult.ok) assert.equal(spoofedResult.status, 422);

  const malformed = buildForm(WEBP_META, {
    'variant-480': imageFile(bytes([0xff, 0xd8, 0xff, 0xe0]), '480.webp'),
    'variant-640': imageFile(webpLosslessHeader(640, 480), '640.webp'),
  });
  const malformedResult = await validateForm(malformed);
  assert.equal(malformedResult.ok, false);
  if (!malformedResult.ok) assert.equal(malformedResult.status, 422);

  const singleMeta = {
    altText: 'Pieza',
    format: 'webp',
    variantWidths: [480],
    width: 480,
    height: 480,
  };
  const oversizedHeader = webpLosslessHeader(480, 480);
  const oversizedBytes = new Uint8Array(MAX_VARIANT_BYTES + 1);
  oversizedBytes.set(oversizedHeader);
  const oversized = buildForm(singleMeta, {
    'variant-480': imageFile(oversizedBytes, '480.webp'),
  });
  const oversizedResult = await validateForm(oversized);
  assert.equal(oversizedResult.ok, false);
  if (!oversizedResult.ok) assert.equal(oversizedResult.status, 413);
});
