import { describe, expect, it } from 'vitest';
import { checkBaseUrl } from '../../../src/services/analysis/baseUrl';

describe('checkBaseUrl', () => {
  it.each([
    ['https://openrouter.ai/api/v1', 'https://openrouter.ai/api/v1', false],
    ['  https://api.groq.com/openai/v1/  ', 'https://api.groq.com/openai/v1', false],
    ['https://openrouter.ai', 'https://openrouter.ai', false],
    ['http://192.168.1.10:11434/v1', 'http://192.168.1.10:11434/v1', true],
    ['http://192.168.1.10:11434/v1/', 'http://192.168.1.10:11434/v1', true],
    ['http://localhost:1234/v1', 'http://localhost:1234/v1', true],
    ['http://127.0.0.1:8080/v1', 'http://127.0.0.1:8080/v1', true],
    ['http://10.0.0.5/v1', 'http://10.0.0.5/v1', true],
    ['http://172.16.0.1/v1', 'http://172.16.0.1/v1', true],
    ['http://172.31.255.255/v1', 'http://172.31.255.255/v1', true],
    ['http://169.254.10.20/v1', 'http://169.254.10.20/v1', true],
    ['http://[::1]:11434/v1', 'http://[::1]:11434/v1', true],
    ['http://ollama.local:11434/v1', 'http://ollama.local:11434/v1', true],
    // The parser normalizes these to 127.0.0.1, which is loopback.
    ['http://0x7f.1/v1', 'http://127.0.0.1/v1', true],
    ['http://2130706433/v1', 'http://127.0.0.1/v1', true],
  ])('accepts %s', (input, baseURL, cleartext) => {
    expect(checkBaseUrl(input)).toEqual({ ok: true, baseURL, cleartext });
  });

  it.each([
    ['https://user:pw@example.com/v1', 'has-credentials'],
    ['https://user@example.com/v1', 'has-credentials'],
    ['http://user:pw@localhost/v1', 'has-credentials'],
    ['https://example.com/v1?x=1', 'has-credentials'],
    ['https://example.com/v1#frag', 'has-credentials'],
    ['http://example.com/v1', 'public-http'],
    ['http://8.8.8.8/v1', 'public-http'],
    ['http://100.64.0.1/v1', 'public-http'],
    ['http://172.32.0.1/v1', 'public-http'],
    ['http://172.15.0.1/v1', 'public-http'],
    ['http://127.0.0.1.nip.io/v1', 'public-http'],
    ['http://localhost.example.com/v1', 'public-http'],
    ['http://[fd00::1]/v1', 'public-http'],
    ['http://[fe80::1]/v1', 'public-http'],
    ['not a url', 'invalid'],
    ['', 'invalid'],
    ['openrouter.ai/api/v1', 'invalid'],
    ['ftp://example.com/v1', 'invalid'],
    ['file:///v1', 'invalid'],
    ['javascript:alert(1)', 'invalid'],
  ])('rejects %s as %s', (input, reason) => {
    expect(checkBaseUrl(input)).toEqual({ ok: false, reason });
  });
});
