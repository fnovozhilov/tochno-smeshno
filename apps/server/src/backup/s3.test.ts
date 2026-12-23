import { describe, expect, it } from 'vitest';
import { createS3, s3ConfigFromEnv, sha256hex, signV4, uriEncode } from './s3.js';

// Примеры из документации AWS «Signature Calculations for the Authorization Header (single chunk)».
const base = {
  host: 'examplebucket.s3.amazonaws.com',
  date: new Date('2013-05-24T00:00:00Z'),
  region: 'us-east-1',
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};
const sig = (h: Record<string, string>) => /Signature=([0-9a-f]+)/.exec(h.authorization)![1];
const EMPTY = sha256hex('');

describe('подпись S3 (SigV4) по образцам AWS', () => {
  it('GET объекта с Range', () => {
    const h = signV4({ ...base, method: 'GET', path: '/test.txt', headers: { Range: 'bytes=0-9' }, payloadHash: EMPTY });
    expect(sig(h)).toBe('f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41');
  });
  it('PUT объекта', () => {
    const body = 'Welcome to Amazon S3.';
    const h = signV4({
      ...base, method: 'PUT', path: '/' + uriEncode('test$file.text', true),
      headers: { Date: 'Fri, 24 May 2013 00:00:00 GMT', 'x-amz-storage-class': 'REDUCED_REDUNDANCY' }, payloadHash: sha256hex(body),
    });
    expect(sig(h)).toBe('98ad721746da40c64f1a55b78f14c238d841ea1380cd77a1b5971af0ece108bd');
  });
  it('GET с параметром без значения (lifecycle)', () => {
    const h = signV4({ ...base, method: 'GET', path: '/', query: { lifecycle: '' }, payloadHash: EMPTY });
    expect(sig(h)).toBe('fea454ca298b7da1c68078a5d1bdbfbbe0d65c699e0f91ac7a200a0136783543');
  });
  it('список объектов (max-keys, prefix)', () => {
    const h = signV4({ ...base, method: 'GET', path: '/', query: { 'max-keys': '2', prefix: 'J' }, payloadHash: EMPTY });
    expect(sig(h)).toBe('34b48302e7b5fa45bde8084f4b7868a86f0a534bc59db6670ed5711ef69dc6f7');
  });
});

describe('адреса Railway Bucket', () => {
  const cfg = { endpoint: 'https://storage.railway.app', region: 'auto', bucket: 'ts-backups-abc123', accessKeyId: 'AK', secretAccessKey: 'SK' };
  const capture = () => {
    const calls: { url: string; init: RequestInit }[] = [];
    const f = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response('<ListBucketResult><IsTruncated>false</IsTruncated><Contents><Key>backups/a&amp;b.sql.gz</Key><Size>5</Size><LastModified>2026-12-24T00:00:00.000Z</LastModified></Contents></ListBucketResult>');
    }) as unknown as typeof fetch;
    return { calls, f };
  };
  it('virtual-hosted: имя бакета в домене', async () => {
    const { calls, f } = capture();
    const list = await createS3({ ...cfg, urlStyle: 'virtual' }, f).list('backups/');
    expect(calls[0].url).toBe('https://ts-backups-abc123.storage.railway.app/?list-type=2&prefix=backups%2F');
    expect((calls[0].init.headers as Record<string, string>).authorization).toMatch(/Credential=AK\/\d{8}\/auto\/s3\/aws4_request/);
    expect(list).toEqual([{ key: 'backups/a&b.sql.gz', size: 5, lastModified: new Date('2026-12-24T00:00:00.000Z') }]);
  });
  it('path-style для старых бакетов', async () => {
    const { calls, f } = capture();
    await createS3({ ...cfg, urlStyle: 'path' }, f).remove('backups/x y.sql.gz');
    expect(calls[0].url).toBe('https://storage.railway.app/ts-backups-abc123/backups/x%20y.sql.gz');
    expect(calls[0].init.method).toBe('DELETE');
  });
});

describe('переменные бакета', () => {
  it('понимает имена Railway (ссылки ${{backups.*}})', () => {
    const c = s3ConfigFromEnv({ ENDPOINT: 'https://t3.storageapi.dev/', BUCKET: 'backups-x1', ACCESS_KEY_ID: 'k', SECRET_ACCESS_KEY: 's', REGION: 'auto' });
    expect(c).toEqual({ endpoint: 'https://t3.storageapi.dev', region: 'auto', bucket: 'backups-x1', accessKeyId: 'k', secretAccessKey: 's', urlStyle: 'virtual' });
  });
  it('понятная ошибка, если чего-то нет', () => {
    expect(() => s3ConfigFromEnv({ ENDPOINT: 'https://e' })).toThrow(/AWS_S3_BUCKET_NAME/);
  });
});
