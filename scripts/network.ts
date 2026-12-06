import { get } from 'node:https';
import { lookup } from 'node:dns';
import { isIP } from 'node:net';
import { default as ipaddr } from 'ipaddr.js';

export interface HtmlResponse { html: string; url: string; }

export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === 'unicast';
  } catch {
    return false;
  }
}

export function validateUrl(input: string): URL {
  const url = new URL(input);
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '').toLowerCase();
  if (url.protocol !== 'https:' || (url.port && url.port !== '443') || url.username || url.password) {
    throw new Error('unsupported_url');
  }
  if (hostname === 'localhost' || /\.(localhost|local|internal|test|invalid)$/.test(hostname) || (isIP(hostname) && !isPublicAddress(hostname))) {
    throw new Error('private_destination');
  }
  return url;
}

export async function queryHtml(input: string, redirects = 0, signal?: AbortSignal): Promise<HtmlResponse> {
  const url = validateUrl(input);
  if (redirects > 3) throw new Error('too_many_redirects');
  const requestSignal = AbortSignal.any([AbortSignal.timeout(20000), ...(signal ? [signal] : [])]);
  return new Promise((resolve, reject) => {
    const request = get(url, {
      timeout: 20000,
      signal: requestSignal,
      headers: {
        'User-Agent': 'CommitNews/0.1 (daily article discovery)',
        Accept: 'text/html,application/xhtml+xml',
      },
      lookup: (hostname, options, callback) => {
        lookup(hostname, { all: true }, (error, addresses) => {
          if (error) { callback(error, '', 4); return; }
          const first = addresses[0];
          if (!first || addresses.some((address) => !isPublicAddress(address.address))) {
            callback(new Error('private_destination'), '', 4);
            return;
          }
          if (options.all) callback(null, addresses);
          else callback(null, first.address, first.family);
        });
      },
    }, async (response) => {
      const status = response.statusCode ?? 0;
      if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
        response.resume();
        try {
          const next = new URL(response.headers.location, url);
          resolve(await queryHtml(next.href, redirects + 1, requestSignal));
        } catch (error) {
          reject(error);
        }
        return;
      }
      if (status !== 200) {
        response.resume();
        reject(new Error('source_http_' + status));
        return;
      }
      const contentType = response.headers['content-type'] ?? '';
      if (!/text\/html|application\/xhtml\+xml/i.test(contentType)) {
        response.resume();
        reject(new Error('unsupported_content_type'));
        return;
      }
      const result = { html: '', bytes: 0 };
      response.setEncoding('utf8');
      response.on('data', (chunk: unknown) => {
        if (typeof chunk !== 'string') { request.destroy(new Error('invalid_response')); return; }
        result.bytes += Buffer.byteLength(chunk);
        if (result.bytes > 2_000_000) { request.destroy(new Error('response_too_large')); return; }
        result.html += chunk;
      });
      response.on('end', () => resolve({ html: result.html, url: url.href }));
      response.on('error', reject);
    });
    request.on('timeout', () => request.destroy(new Error('source_timeout')));
    request.on('error', (error) => reject(requestSignal.aborted ? new Error('source_timeout') : error));
  });
}
