// Tests for card.js, driven by vectors.json (the same file Assets/Tests/EditMode/ScoreCardLinkTests.cs reads).
//   Node 18+:  node web/card/card.test.mjs
//   Browser:   serve this folder (for example `python -m http.server` inside web/card) and open test.html

export async function runTests(SkyCard, vectors, makeRealCanvas) {
  const results = [];
  async function test(name, fn) {
    try { await fn(); results.push({ name, ok: true }); }
    catch (e) { results.push({ name, ok: false, error: String((e && e.message) || e) }); }
  }
  function eq(actual, expected, what) {
    const a = JSON.stringify(actual), b = JSON.stringify(expected);
    if (a !== b) throw new Error(`${what}: expected ${b} but got ${a}`);
  }
  function ok(condition, what) { if (!condition) throw new Error(what); }

  // A canvas that only records fillText, so the card can be checked without a browser.
  function fakeCanvas() {
    const texts = [];
    const gradient = { addColorStop() {} };
    const target = {
      measureText: (t) => ({ width: String(t).length * 12 }),
      fillText: (t) => { texts.push(String(t)); },
      createLinearGradient: () => gradient,
      createRadialGradient: () => gradient,
    };
    const ctx = new Proxy(target, { get: (t, p) => (p in t ? t[p] : () => {}) });
    return { width: 0, height: 0, texts, getContext: () => ctx };
  }
  async function drawn(url, verified) {
    const card = SkyCard.parseCard(url);
    ok(card, 'the url should parse: ' + url);
    const canvas = fakeCanvas();
    await SkyCard.renderCard(canvas, card, verified);
    return canvas;
  }
  const urlOf = (label) => vectors.valid.find((v) => v.label === label).url;

  await test('key and tier names match vectors.json', async () => {
    eq(SkyCard.KEY, vectors.key, 'key');
    eq(SkyCard.TIERS, vectors.tiers, 'tiers');
  });

  await test('known query gives the known checksum', async () => {
    eq(await SkyCard.mac('?n=Dogyun&s=12500&t=2&d=261203'), 's2ukf5g', 'mac');
  });

  await test('valid vectors parse to the expected card and verify', async () => {
    ok(vectors.valid.length > 5, 'vectors missing');
    for (const v of vectors.valid) {
      eq(SkyCard.parseCard(v.url), v.card, v.label);
      eq(await SkyCard.verifyCard(v.url), true, v.label + ' verified');
    }
  });

  await test('tampered vectors still parse but do not verify', async () => {
    ok(vectors.tampered.length > 5, 'vectors missing');
    for (const t of vectors.tampered) {
      ok(SkyCard.parseCard(t.url) !== null, t.label + ' should parse');
      eq(await SkyCard.verifyCard(t.url), false, t.label + ' verified');
    }
  });

  await test('malformed vectors do not parse', async () => {
    ok(vectors.malformed.length > 10, 'vectors missing');
    for (const m of vectors.malformed) eq(SkyCard.parseCard(m.url), null, m.label);
  });

  await test('a search string alone (location.search) works like the full url', async () => {
    const url = urlOf('two pros');
    const search = url.slice(url.indexOf('?'));
    eq(SkyCard.parseCard(search), SkyCard.parseCard(url), 'search');
    eq(await SkyCard.verifyCard(search), true, 'verified');
    eq(SkyCard.parseCard(''), null, 'empty');
    eq(SkyCard.parseCard(null), null, 'null');
  });

  await test('date is shown as yyyy.mm.dd', async () => {
    eq(SkyCard.formatDate('261203'), '2026.12.03', 'date');
    eq(SkyCard.formatDate('270101'), '2027.01.01', 'date');
  });

  await test('the card canvas is 1080x1920 and shows the main content', async () => {
    const canvas = await drawn(urlOf('plain'), true);
    eq([canvas.width, canvas.height], [1080, 1920], 'size');
    for (const text of ['SKY TOSS', 'Dogyun', '12,500', 'SILVER', '2026.12.03', 'Play at the Cloud9 booth'])
      ok(canvas.texts.includes(text), 'missing text: ' + text);
    ok(!canvas.texts.includes('UNVERIFIED'), 'a verified card must not say UNVERIFIED');
    ok(!canvas.texts.some((t) => t.includes('MORE PRO')), 'no more-pros line without m');
    ok(!canvas.texts.some((t) => t.startsWith('BEAT C9')), 'no beat lines without pros');
  });

  await test('an unverified card says UNVERIFIED', async () => {
    const canvas = await drawn(urlOf('plain'), false);
    ok(canvas.texts.includes('UNVERIFIED'), 'missing UNVERIFIED');
  });

  await test('beaten pros are listed and m shows +N MORE PROS', async () => {
    const canvas = await drawn(urlOf('pros dropped with m'), true);
    for (const text of ['BEAT C9 JOJOPYUN', 'BEAT C9 SNEAKY', 'BEAT C9 BLABER', 'BEAT C9 BERSERKER', '+2 MORE PROS', 'CLOUD9'])
      ok(canvas.texts.includes(text), 'missing text: ' + text);
  });

  await test('one more pro is singular', async () => {
    const card = { name: 'Mina', score: 1, tier: 0, date: '261203', pros: [], more: 1 };
    const canvas = fakeCanvas();
    await SkyCard.renderCard(canvas, card, true);
    ok(canvas.texts.includes('+1 MORE PRO'), 'missing +1 MORE PRO');
  });

  await test('a hand-made url with many pros draws at most five and counts the rest', async () => {
    const pros = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const card = { name: 'Mina', score: 1, tier: 0, date: '261203', pros, more: 0 };
    const canvas = fakeCanvas();
    await SkyCard.renderCard(canvas, card, false);
    eq(canvas.texts.filter((t) => t.startsWith('BEAT C9')).length, 5, 'beat lines');
    ok(canvas.texts.includes('+3 MORE PROS'), 'missing +3 MORE PROS');
  });

  await test('korean and comma names are drawn as typed', async () => {
    const korean = await drawn(urlOf('korean name'), true);
    ok(korean.texts.includes('도균'), 'korean name');
    const comma = await drawn(urlOf('commas encoded'), true);
    ok(comma.texts.includes('A,B'), 'comma name');
    ok(comma.texts.includes('BEAT C9 ZVEN, JR'), 'comma pro');
  });

  if (makeRealCanvas) {
    await test('a real canvas renders 1080x1920 with opaque pixels', async () => {
      const canvas = makeRealCanvas();
      await SkyCard.renderCard(canvas, SkyCard.parseCard(urlOf('pros dropped with m')), true);
      eq([canvas.width, canvas.height], [1080, 1920], 'size');
      const data = canvas.getContext('2d').getImageData(540, 960, 1, 1).data;
      eq(data[3], 255, 'alpha at the centre');
    });
  }

  return results;
}

if (typeof process !== 'undefined' && process.versions && process.versions.node && typeof document === 'undefined') {
  const { pathToFileURL, fileURLToPath } = await import('node:url');
  if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { createRequire } = await import('node:module');
    const { readFileSync } = await import('node:fs');
    const SkyCard = createRequire(import.meta.url)('./card.js');
    const vectors = JSON.parse(readFileSync(fileURLToPath(new URL('./vectors.json', import.meta.url)), 'utf8'));
    const results = await runTests(SkyCard, vectors, null);
    for (const r of results) console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + (r.ok ? '' : '\n     ' + r.error));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} passed`);
    process.exitCode = failed ? 1 : 0;
  }
}
