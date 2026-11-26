import { describe, expect, it } from 'vitest';
import { OPML_MAX_BYTES, parseOpmlFeeds } from '../../../src/core';
import { readFixture } from '../feed/fixtures';

const encode = (text: string) => new TextEncoder().encode(text);

function opml(body: string): Uint8Array {
  return encode(`<?xml version="1.0"?><opml version="2.0"><head/><body>${body}</body></opml>`);
}

// `levels` outlines, each inside the one before, each with its own feed at https://d<depth>.example/.
function nested(levels: number): Uint8Array {
  let open = '';
  for (let depth = 1; depth <= levels; depth++) {
    open += `<outline text="Level ${depth}" xmlUrl="https://d${depth}.example/feed">`;
  }
  return opml(open + '</outline>'.repeat(levels));
}

describe('parseOpmlFeeds', () => {
  it('flattens nested folders, keeps duplicates and counts invalid addresses', () => {
    expect(parseOpmlFeeds(readFixture('subscriptions-nested.opml'))).toEqual({
      ok: true,
      entries: [
        {
          url: 'https://fixtures.local/rss2-utf8-content.xml',
          title: 'UTF-8 content',
          siteUrl: 'https://fixtures.local/',
        },
        {
          url: 'https://fixtures.local/atom-xml-base.xml',
          title: 'Atom with xml:base',
          siteUrl: null,
        },
        {
          url: 'https://fixtures.local/rdf-rss1.xml',
          title: 'RSS 1.0',
          siteUrl: 'https://fixtures.local/',
        },
        {
          url: 'https://fixtures.local/rss2-utf8-content.xml/',
          title: 'UTF-8 content again',
          siteUrl: null,
        },
      ],
      invalid: 2,
    });
  });

  it('gives empty for a file without feeds', () => {
    expect(parseOpmlFeeds(readFixture('subscriptions-empty.opml'))).toEqual({
      ok: false,
      error: 'empty',
    });
    expect(parseOpmlFeeds(opml('<outline text="Folder"><outline text="Sub"/></outline>'))).toEqual({
      ok: false,
      error: 'empty',
    });
  });

  it('gives unreadable for an HTML page', () => {
    expect(parseOpmlFeeds(readFixture('not-opml.opml'))).toEqual({
      ok: false,
      error: 'unreadable',
    });
    expect(parseOpmlFeeds(encode('<html><body><p>Hello</p></body></html>'))).toEqual({
      ok: false,
      error: 'unreadable',
    });
  });

  it('gives unreadable for an OPML with neither head nor body content', () => {
    expect(parseOpmlFeeds(encode('<opml version="2.0"><body/></opml>'))).toEqual({
      ok: false,
      error: 'unreadable',
    });
    expect(parseOpmlFeeds(encode('<rss version="2.0"><channel/></rss>'))).toEqual({
      ok: false,
      error: 'unreadable',
    });
  });

  it('takes the title, else the text, as plain text', () => {
    const result = parseOpmlFeeds(
      opml(
        '<outline title="&lt;b&gt;Bold&lt;/b&gt;  title" text="Text" xmlUrl="https://a.example/1"/>' +
          '<outline text=" Only   text " xmlUrl="https://a.example/2"/>' +
          '<outline text="" xmlUrl="https://a.example/3"/>',
      ),
    );
    expect(result.ok && result.entries.map((entry) => entry.title)).toEqual([
      'Bold title',
      'Only text',
      null,
    ]);
  });

  it('keeps htmlUrl only when it is an absolute http(s) URL', () => {
    const result = parseOpmlFeeds(
      opml(
        '<outline text="a" xmlUrl="https://a.example/1" htmlUrl="http://a.example/"/>' +
          '<outline text="b" xmlUrl="https://a.example/2" htmlUrl="/relative"/>' +
          '<outline text="c" xmlUrl="https://a.example/3" htmlUrl="javascript:alert(1)"/>',
      ),
    );
    expect(result.ok && result.entries.map((entry) => entry.siteUrl)).toEqual([
      'http://a.example/',
      null,
      null,
    ]);
  });

  it('normalizes feed addresses like typed ones', () => {
    const result = parseOpmlFeeds(
      opml(
        '<outline text="a" xmlUrl="  example.com/feed "/>' +
          '<outline text="b" xmlUrl="data:text/xml,hi"/>' +
          '<outline text="c" xmlUrl="https://"/>',
      ),
    );
    expect(result).toEqual({
      ok: true,
      entries: [{ url: 'https://example.com/feed', title: 'a', siteUrl: null }],
      invalid: 2,
    });
  });

  describe('hostile files', () => {
    it('gives too-large for a body over OPML_MAX_BYTES, before decoding', () => {
      expect(parseOpmlFeeds(new Uint8Array(OPML_MAX_BYTES + 1))).toEqual({
        ok: false,
        error: 'too-large',
      });
    });

    it.each([
      [
        'a DOCTYPE',
        '<?xml version="1.0"?><!DOCTYPE opml><opml version="2.0"><body><outline text="a" xmlUrl="https://a.example/"/></body></opml>',
      ],
      [
        'a lowercase doctype',
        '<!doctype opml><opml version="2.0"><body><outline text="a" xmlUrl="https://a.example/"/></body></opml>',
      ],
      [
        'an ENTITY',
        '<opml version="2.0"><body><!ENTITY x "y"><outline text="a" xmlUrl="https://a.example/"/></body></opml>',
      ],
      [
        'a lowercase entity',
        '<opml version="2.0"><body><!entity x "y"><outline text="a" xmlUrl="https://a.example/"/></body></opml>',
      ],
      [
        'a billion-laughs sample',
        `<?xml version="1.0"?>
<!DOCTYPE lolz [
  <!ENTITY lol "lol">
  <!ENTITY lol1 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
  <!ENTITY lol2 "&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;&lol1;">
  <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
  <!ENTITY lol4 "&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;">
  <!ENTITY lol5 "&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;">
  <!ENTITY lol6 "&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;">
  <!ENTITY lol7 "&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;">
  <!ENTITY lol8 "&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;">
  <!ENTITY lol9 "&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;">
]>
<opml version="2.0"><body><outline text="&lol9;" xmlUrl="https://a.example/"/></body></opml>`,
      ],
    ])('gives unreadable for %s', (_, text) => {
      expect(parseOpmlFeeds(encode(text))).toEqual({ ok: false, error: 'unreadable' });
    });

    it('gives unreadable for random bytes, and never throws', () => {
      let seed = 42;
      const random = () => {
        seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
        return seed % 256;
      };
      for (let run = 0; run < 50; run++) {
        const bytes = Uint8Array.from({ length: 64 + run * 37 }, random);
        expect(parseOpmlFeeds(bytes)).toEqual({ ok: false, error: 'unreadable' });
      }
      expect(parseOpmlFeeds(new Uint8Array())).toEqual({ ok: false, error: 'unreadable' });
    });

    it('returns a result for 100 levels of nested outlines, without a stack overflow', () => {
      // feedsmith's XML parser refuses more than 100 nested tags (opml and body count too), so a
      // file this deep is unreadable rather than a crash.
      expect(() => parseOpmlFeeds(nested(100))).not.toThrow();
      expect(parseOpmlFeeds(nested(100))).toEqual({ ok: false, error: 'unreadable' });
    });

    it('reads feeds down to depth 64 and none nested below it', () => {
      // 98 outlines are the deepest nesting the XML parser accepts.
      const result = parseOpmlFeeds(nested(98));
      expect(result.ok).toBe(true);
      const urls = result.ok ? result.entries.map((entry) => entry.url) : [];
      expect(urls).toHaveLength(64);
      expect(urls[0]).toBe('https://d1.example/feed');
      expect(urls[63]).toBe('https://d64.example/feed');
    });
  });
});
