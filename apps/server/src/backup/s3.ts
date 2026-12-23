import { createHash, createHmac } from 'node:crypto';
import { createReadStream, statSync } from 'node:fs';
import { Readable } from 'node:stream';

/**
 * Минимальный клиент S3 для Railway Bucket: загрузить, скачать, перечислить, удалить.
 * Подпись запросов — AWS Signature Version 4. Внешних библиотек нет, чтобы не тянуть AWS SDK.
 */
export interface S3Config {
  endpoint: string; // переменная ENDPOINT бакета, например https://t3.storageapi.dev
  region: string; // Railway: auto
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  /** virtual — bucket.storage.railway.app/key (по умолчанию); path — storage.railway.app/bucket/key (старые бакеты). */
  urlStyle: 'virtual' | 'path';
}

/** Настройки из переменных, которые Railway подставляет из бакета (вкладка Credentials / Variable References). */
export function s3ConfigFromEnv(env: NodeJS.ProcessEnv = process.env): S3Config {
  // Подходят и имена AWS (AWS_ACCESS_KEY_ID …), и имена переменных самого бакета Railway (ACCESS_KEY_ID, BUCKET …).
  const pick = (...keys: string[]) => keys.map((k) => env[k]).find((v) => v && v.trim())?.trim();
  const need = (label: string, ...keys: string[]) => {
    const v = pick(...keys);
    if (!v) throw new Error(`Не задана переменная ${keys[0]} (${label} бакета)`);
    return v;
  };
  return {
    endpoint: need('адрес', 'AWS_ENDPOINT_URL', 'ENDPOINT').replace(/\/+$/, ''),
    region: pick('AWS_DEFAULT_REGION', 'AWS_REGION', 'REGION') || 'auto',
    bucket: need('имя', 'AWS_S3_BUCKET_NAME', 'BUCKET'),
    accessKeyId: need('ключ', 'AWS_ACCESS_KEY_ID', 'ACCESS_KEY_ID'),
    secretAccessKey: need('секрет', 'AWS_SECRET_ACCESS_KEY', 'SECRET_ACCESS_KEY'),
    urlStyle: pick('AWS_S3_URL_STYLE', 'S3_URL_STYLE') === 'path' ? 'path' : 'virtual',
  };
}

export const sha256hex = (data: string | Buffer) => createHash('sha256').update(data).digest('hex');
const hmac = (key: Buffer | string, data: string) => createHmac('sha256', key).update(data).digest();

/** Кодирование по правилам SigV4: всё, кроме A-Z a-z 0-9 - _ . ~, в %XX (в пути «/» не кодируется). */
export function uriEncode(s: string, keepSlash = false): string {
  let out = '';
  for (const b of Buffer.from(s, 'utf8')) {
    const c = String.fromCharCode(b);
    if (/[A-Za-z0-9\-_.~]/.test(c) || (keepSlash && c === '/')) out += c;
    else out += '%' + b.toString(16).toUpperCase().padStart(2, '0');
  }
  return out;
}

export interface SignInput {
  method: string;
  host: string;
  path: string; // уже закодированный путь, начинается с /
  query?: Record<string, string>;
  headers?: Record<string, string>; // дополнительные заголовки, которые тоже подписываются
  payloadHash: string;
  date: Date;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
}

/** Возвращает заголовки запроса с подписью (Authorization, x-amz-date, x-amz-content-sha256, host). */
export function signV4(i: SignInput): Record<string, string> {
  const amzDate = i.date.toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20130524T000000Z
  const day = amzDate.slice(0, 8);
  const headers: Record<string, string> = { host: i.host, 'x-amz-content-sha256': i.payloadHash, 'x-amz-date': amzDate };
  for (const [k, v] of Object.entries(i.headers ?? {})) headers[k.toLowerCase()] = String(v).trim();
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((n) => `${n}:${headers[n]}\n`).join('');
  const signedHeaders = names.join(';');
  const q = i.query ?? {};
  const canonicalQuery = Object.keys(q)
    .sort()
    .map((k) => `${uriEncode(k)}=${uriEncode(q[k])}`)
    .join('&');
  const canonicalRequest = [i.method, i.path, canonicalQuery, canonicalHeaders, signedHeaders, i.payloadHash].join('\n');
  const scope = `${day}/${i.region}/s3/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, scope, sha256hex(canonicalRequest)].join('\n');
  const kSigning = hmac(hmac(hmac(hmac('AWS4' + i.secretAccessKey, day), i.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  return {
    ...headers,
    authorization: `AWS4-HMAC-SHA256 Credential=${i.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

export function createS3(cfg: S3Config, fetchImpl: typeof fetch = fetch) {
  const base = new URL(cfg.endpoint);
  const target = (key: string) => {
    const k = key ? uriEncode(key, true) : '';
    return cfg.urlStyle === 'virtual'
      ? { host: `${cfg.bucket}.${base.host}`, path: `/${k}` }
      : { host: base.host, path: `/${uriEncode(cfg.bucket)}${k ? `/${k}` : ''}` };
  };

  async function request(method: string, key: string, opts: { query?: Record<string, string>; headers?: Record<string, string>; body?: BodyInit; payloadHash?: string } = {}) {
    const { host, path } = target(key);
    const payloadHash = opts.payloadHash ?? sha256hex('');
    const headers = signV4({
      method, host, path, query: opts.query, headers: opts.headers, payloadHash, date: new Date(),
      region: cfg.region, accessKeyId: cfg.accessKeyId, secretAccessKey: cfg.secretAccessKey,
    });
    delete (headers as Record<string, string | undefined>).host; // fetch ставит его сам
    const qs = opts.query && Object.keys(opts.query).length
      ? '?' + Object.keys(opts.query).sort().map((k) => `${uriEncode(k)}=${uriEncode(opts.query![k])}`).join('&')
      : '';
    const res = await fetchImpl(`${base.protocol}//${host}${path}${qs}`, {
      method, headers, body: opts.body, ...(opts.body instanceof Readable || isStream(opts.body) ? { duplex: 'half' } : {}),
    } as RequestInit);
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new Error(`S3 ${method} ${key || '/'}: HTTP ${res.status} ${text.slice(0, 300)}`);
    }
    return res;
  }

  return {
    /** Загрузить файл с диска. Хэш считается заранее — так подпись проверяет и содержимое. */
    async putFile(key: string, file: string, sha256: string, contentType = 'application/gzip') {
      const size = statSync(file).size;
      const body = Readable.toWeb(createReadStream(file)) as unknown as BodyInit;
      await request('PUT', key, { body, payloadHash: sha256, headers: { 'content-length': String(size), 'content-type': contentType } });
      return size;
    },
    async getStream(key: string) {
      const res = await request('GET', key);
      return Readable.fromWeb(res.body as never);
    },
    /** Все объекты с префиксом (с постраничной выдачей). */
    async list(prefix: string): Promise<{ key: string; size: number; lastModified: Date }[]> {
      const out: { key: string; size: number; lastModified: Date }[] = [];
      let token: string | undefined;
      do {
        const query: Record<string, string> = { 'list-type': '2', prefix };
        if (token) query['continuation-token'] = token;
        const xml = await (await request('GET', '', { query })).text();
        for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
          const tag = (t: string) => new RegExp(`<${t}>([\\s\\S]*?)</${t}>`).exec(m[1])?.[1] ?? '';
          out.push({ key: decodeXml(tag('Key')), size: Number(tag('Size')), lastModified: new Date(tag('LastModified')) });
        }
        token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? decodeXml(/<NextContinuationToken>([\s\S]*?)<\/NextContinuationToken>/.exec(xml)?.[1] ?? '') : undefined;
      } while (token);
      return out.sort((a, b) => a.key.localeCompare(b.key));
    },
    async remove(key: string) {
      await request('DELETE', key);
    },
  };
}

const isStream = (b: unknown) => !!b && typeof (b as ReadableStream).getReader === 'function';
const decodeXml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
