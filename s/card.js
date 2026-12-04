// Sky Toss score card: reads the link from the booth QR code, checks its short checksum and draws the
// 1080x1920 (9:16) Instagram-story image. No build step, no external requests.
//
// The link format, the checksum and the 134-byte budget are defined by Assets/Scripts/ScoreCardLink.cs;
// vectors.json is the contract both sides are tested against.
//   ?n=<name>&s=<score>&t=<tier 0-6>&d=<yyMMdd>&p=<pro1,pro2>&m=<more>&k=<mac>
// The key below is public, so "UNVERIFIED" only catches casual edits of a score. To rotate it, change it here,
// in ScoreCardLink.Key and in vectors.json, and recompute the vectors (see README.md).
(function (root) {
  'use strict';

  var KEY = 'SkyToss-card-v1-2f9c1b7d';
  var TIERS = ['IRON', 'BRONZE', 'SILVER', 'GOLD', 'PLATINUM', 'DIAMOND', 'CLOUD9'];
  var BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
  var WIDTH = 1080, HEIGHT = 1920, MAX_BEAT_LINES = 5;
  // The white card and the pros section: a headline from this many pros (listed + m), or one line for none.
  var CARD_TOP = 390, CARD_HEIGHT = 1290, HEADLINE_PROS = 3;
  var NO_PROS_LINE = 'Challenge a pro at the booth next time!';

  // ------------------------------------------------------------------ parsing

  function queryOf(input) {
    if (typeof input !== 'string') return null;
    var start = input.indexOf('?');
    if (start < 0) return null;
    var query = input.slice(start);
    var hash = query.indexOf('#');
    return hash >= 0 ? query.slice(0, hash) : query;
  }

  function decode(text) {
    try { return decodeURIComponent(text); } catch (e) { return null; }
  }

  function isDigits(text, min, max) {
    return typeof text === 'string' && text.length >= min && text.length <= max && /^[0-9]+$/.test(text);
  }

  function validDate(code) {
    if (!isDigits(code, 6, 6)) return false;
    var month = Number(code.slice(2, 4)), day = Number(code.slice(4, 6));
    return month >= 1 && month <= 12 && day >= 1 && day <= 31;
  }

  // Accepts the full link or just location.search. Returns { name, score, tier, date, pros, more } or null.
  function parseCard(input) {
    var query = queryOf(input);
    if (query === null || query.length < 2) return null;
    var values = new Map();
    var parts = query.slice(1).split('&');
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (part === '') continue;
      var equals = part.indexOf('=');
      var key = equals < 0 ? part : part.slice(0, equals);
      if (values.has(key)) return null;
      values.set(key, equals < 0 ? '' : part.slice(equals + 1));
    }

    var name = values.has('n') ? decode(values.get('n')) : null;
    if (name === null || name.length === 0) return null;
    if (!isDigits(values.get('s'), 1, 9)) return null;
    if (!isDigits(values.get('t'), 1, 1)) return null;
    var tier = Number(values.get('t'));
    if (tier >= TIERS.length) return null;
    var date = values.get('d');
    if (!validDate(date)) return null;

    var more = 0;
    if (values.has('m')) {
      if (!isDigits(values.get('m'), 1, 3)) return null;
      more = Number(values.get('m'));
    }

    var pros = [];
    if (values.has('p')) {
      var raw = values.get('p').split(',');
      for (var j = 0; j < raw.length; j++) {
        if (raw[j] === '') continue;
        var pro = decode(raw[j]);
        if (pro === null) return null;
        pros.push(pro);
      }
    }
    return { name: name, score: Number(values.get('s')), tier: tier, date: date, pros: pros, more: more };
  }

  function formatDate(code) {
    return '20' + code.slice(0, 2) + '.' + code.slice(2, 4) + '.' + code.slice(4, 6);
  }

  // ------------------------------------------------------------------ checksum

  function subtle() {
    var c = root.crypto || (typeof require === 'function' ? require('crypto').webcrypto : null);
    if (!c || !c.subtle) throw new Error('Web Crypto is not available');
    return c.subtle;
  }

  // First 7 base32 characters of the first 5 bytes of HMAC-SHA256(key, text).
  async function mac(text, key) {
    var encoder = new TextEncoder();
    var crypto = subtle();
    var cryptoKey = await crypto.importKey('raw', encoder.encode(key || KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    var signature = new Uint8Array(await crypto.sign('HMAC', cryptoKey, encoder.encode(text)));
    var bits = '';
    for (var i = 0; i < 5; i++) bits += signature[i].toString(2).padStart(8, '0');
    var out = '';
    for (var j = 0; j < 7; j++) out += BASE32[parseInt(bits.slice(j * 5, j * 5 + 5), 2)];
    return out;
  }

  // True only when "&k=<mac>" is the very end of the query and matches the exact text before it.
  async function verifyCard(input, key) {
    var query = queryOf(input);
    if (query === null) return false;
    var at = query.lastIndexOf('&k=');
    if (at <= 0) return false;
    var given = query.slice(at + 3);
    if (given.indexOf('&') >= 0) return false;
    try { return given === (await mac(query.slice(0, at), key)); } catch (e) { return false; }
  }

  // ------------------------------------------------------------------ drawing

  var INK = '#10282B', JADE = '#1F8A78', GOLD = '#D6A84A', GOLD_DEEP = '#9A6C12', LIGHT_GOLD = '#FFE3A0', IVORY = '#FDFAF0';
  // Chip colours follow the game's rank medals; darkText says whether the label is ink or ivory.
  var TIER_STYLE = [
    { fill: '#7B8587', darkText: false }, { fill: '#C8946A', darkText: true }, { fill: '#C9D3D5', darkText: true },
    { fill: GOLD, darkText: true }, { fill: '#7FD0C4', darkText: true }, { fill: '#8AD3F5', darkText: true },
    { fill: '#1AA7E0', darkText: false },
  ];
  var TITLE = function (px) { return '700 ' + px + 'px Cinzel, Georgia, serif'; };
  var BOLD = function (px) { return '700 ' + px + 'px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; };
  var SEMI = function (px) { return '600 ' + px + 'px "Barlow Condensed", "Arial Narrow", Arial, sans-serif'; };
  var BODY = function (px) { return '400 ' + px + 'px Barlow, Arial, sans-serif'; };

  async function loadFonts() {
    if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
    try {
      await Promise.all([
        document.fonts.load(TITLE(100), 'SKY TOSS'), document.fonts.load(BOLD(100), '0123456789'),
        document.fonts.load(SEMI(100), 'BEAT'), document.fonts.load(BODY(100), 'Play at the Cloud9 booth'),
      ]);
    } catch (e) { /* the fallback fonts still draw a readable card */ }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function spacing(ctx, px) {
    if ('letterSpacing' in ctx) ctx.letterSpacing = px + 'px';
  }

  // Draws centred text; shrinks the font to fit maxWidth and only then cuts the text with an ellipsis.
  function centred(ctx, text, x, y, fontOf, size, minSize, maxWidth, color, letterSpacing) {
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    spacing(ctx, letterSpacing || 0);
    var px = size;
    ctx.font = fontOf(px);
    while (px > minSize && ctx.measureText(text).width > maxWidth) { px -= 4; ctx.font = fontOf(px); }
    var shown = text;
    while (shown.length > 1 && ctx.measureText(shown).width > maxWidth) shown = shown.slice(0, -2) + '\u2026';
    ctx.fillText(shown, x + (letterSpacing || 0) / 2, y);
    spacing(ctx, 0);
  }

  function background(ctx) {
    var sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    sky.addColorStop(0, INK);
    sky.addColorStop(0.58, '#175F57');
    sky.addColorStop(1, '#2BA08B');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    var glow = ctx.createRadialGradient(540, 250, 20, 540, 250, 760);
    glow.addColorStop(0, 'rgba(214,168,74,0.30)');
    glow.addColorStop(1, 'rgba(214,168,74,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    // The court sits above the clouds: a few soft ivory ellipses along the bottom.
    var clouds = [[120, 1860, 330, 70, 0.14], [470, 1900, 420, 80, 0.12], [900, 1850, 340, 75, 0.15],
                  [250, 1930, 380, 70, 0.10], [760, 1935, 400, 70, 0.10]];
    ctx.fillStyle = IVORY;
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      ctx.globalAlpha = c[4];
      ctx.beginPath();
      ctx.ellipse(c[0], c[1], c[2], c[3], 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = 'rgba(214,168,74,0.7)';
    ctx.lineWidth = 3;
    roundRect(ctx, 36, 36, WIDTH - 72, HEIGHT - 72, 40);
    ctx.stroke();
  }

  // Draws the card on a canvas element (or anything with width, height and getContext('2d')).
  async function renderCard(canvas, card, verified) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    await loadFonts();
    var ctx = canvas.getContext('2d');
    background(ctx);

    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    centred(ctx, 'SKY TOSS', 540, 262, TITLE, 136, 80, 900, GOLD, 14);
    ctx.shadowColor = 'transparent';
    centred(ctx, 'SCORE CARD', 540, 334, SEMI, 40, 28, 700, 'rgba(253,250,240,0.8)', 14);

    // Glass panel
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.30)';
    ctx.shadowBlur = 40;
    ctx.shadowOffsetY = 12;
    ctx.fillStyle = 'rgba(240,248,250,0.93)';
    roundRect(ctx, 80, CARD_TOP, 920, CARD_HEIGHT, 48);
    ctx.fill();
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 3;
    roundRect(ctx, 80, CARD_TOP, 920, CARD_HEIGHT, 48);
    ctx.stroke();

    // Pros beaten during the run: at most five lines, the rest are counted.
    var pros = card.pros.slice(0, MAX_BEAT_LINES);
    var more = card.more + (card.pros.length - pros.length);
    var total = pros.length + more;
    var headline = total >= HEADLINE_PROS;

    // Lay out the pros section below the tier chip (which ends at 1162), then centre the whole content block
    // (PLAYER cap height to the last line's descent) in the white card. Text spans ~0.72 em up, ~0.22 em down.
    var lines = [];
    var y;
    if (total === 0) lines.push({ text: NO_PROS_LINE, y: 1262, font: BODY, size: 40, min: 28, color: JADE, spacing: 0 });
    else {
      y = 1300;
      if (headline) {
        lines.push({ text: 'BEAT ' + total + ' PROS!', y: 1258, font: BOLD, size: 64, min: 40, color: GOLD_DEEP, spacing: 6 });
        y = 1332;
      }
      var step = headline ? 62 : 66;
      for (var i = 0; i < pros.length; i++, y += step)
        lines.push({ text: 'BEAT ' + pros[i], y: y, font: SEMI, size: 54, min: 34, color: INK, spacing: 6 });
      if (more > 0)
        lines.push({ text: '+' + more + (more === 1 ? ' MORE PRO' : ' MORE PROS'), y: y, font: BOLD, size: 54, min: 34, color: GOLD_DEEP, spacing: 6 });
    }
    var last = lines[lines.length - 1];
    var top = 490 - 0.72 * 40, bottom = last.y + 0.22 * last.size;
    var shift = Math.round(CARD_TOP + CARD_HEIGHT / 2 - (top + bottom) / 2);

    centred(ctx, 'PLAYER', 540, 490 + shift, SEMI, 40, 28, 700, JADE, 12);
    centred(ctx, card.name, 540, 640 + shift, BOLD, 150, 60, 800, INK, 0);
    ctx.fillStyle = GOLD;
    ctx.fillRect(340, 690 + shift, 400, 4);

    centred(ctx, 'SCORE', 540, 772 + shift, SEMI, 40, 28, 700, JADE, 12);
    centred(ctx, Number(card.score).toLocaleString('en-US'), 540, 1010 + shift, BOLD, 300, 120, 800, INK, 0);

    // Tier chip
    var style = TIER_STYLE[card.tier] || TIER_STYLE[0];
    var label = TIERS[card.tier] || TIERS[0];
    ctx.font = BOLD(64);
    spacing(ctx, 8);
    var chipWidth = Math.max(360, ctx.measureText(label).width + 120);
    spacing(ctx, 0);
    ctx.fillStyle = style.fill;
    roundRect(ctx, 540 - chipWidth / 2, 1062 + shift, chipWidth, 100, 50);
    ctx.fill();
    centred(ctx, label, 540, 1132 + shift, BOLD, 64, 40, chipWidth - 60, style.darkText ? INK : IVORY, 8);

    for (var j = 0; j < lines.length; j++) {
      var line = lines[j];
      centred(ctx, line.text, 540, line.y + shift, line.font, line.size, line.min, 820, line.color, line.spacing);
    }

    if (!verified) centred(ctx, 'UNVERIFIED', 540, 1735, SEMI, 30, 24, 500, 'rgba(255,227,160,0.75)', 8);
    centred(ctx, formatDate(card.date), 540, 1796, SEMI, 46, 30, 700, 'rgba(253,250,240,0.9)', 8);
    centred(ctx, 'Play at the Cloud9 booth', 540, 1866, BODY, 40, 28, 800, IVORY, 0);
  }

  // ------------------------------------------------------------------ page

  function init() {
    var canvas = document.getElementById('skycard-canvas');
    if (!canvas) return;
    var stage = document.getElementById('skycard-stage');
    var missing = document.getElementById('skycard-missing');
    var shareButton = document.getElementById('skycard-share');
    var saveButton = document.getElementById('skycard-save');
    var status = document.getElementById('skycard-status');

    var card = parseCard(location.search);
    if (!card) {
      stage.hidden = true;
      missing.hidden = false;
      return;
    }

    var blob = null;
    var fileName = 'skytoss-score-' + card.score + '.png';

    function save() {
      if (!blob) return;
      var url = URL.createObjectURL(blob);
      var link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
      status.textContent = 'Saved. Add it to your Instagram story from your photos.';
    }

    function share() {
      if (!blob) return;
      var file = new File([blob], fileName, { type: 'image/png' });
      if (navigator.canShare && navigator.share && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: 'Sky Toss', text: 'My Sky Toss score: ' + card.score.toLocaleString('en-US') })
          .catch(function (e) { if (!e || e.name !== 'AbortError') save(); });
      } else save();
    }

    shareButton.addEventListener('click', share);
    saveButton.addEventListener('click', save);

    verifyCard(location.search).then(function (verified) {
      return renderCard(canvas, card, verified);
    }).then(function () {
      canvas.toBlob(function (result) {
        blob = result;
        shareButton.disabled = saveButton.disabled = !blob;
        status.textContent = blob ? '' : 'Could not draw the card on this browser.';
      }, 'image/png');
    }).catch(function () {
      status.textContent = 'Could not draw the card on this browser.';
    });
  }

  var api = { KEY: KEY, TIERS: TIERS, parseCard: parseCard, verifyCard: verifyCard, mac: mac, formatDate: formatDate, renderCard: renderCard };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SkyCard = api;
    if (typeof document !== 'undefined') {
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
      else init();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
