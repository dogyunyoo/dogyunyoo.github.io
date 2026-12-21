// Slipstream's standalone /ss/ score card. The URL contract and public checksum key
// are mirrored by Assets/Flight/FlightScoreCardLink.cs; the checksum only deters casual edits.
(function (root) {
  'use strict';

  var KEY = 'Slipstream-card-v1-7c4a9e31';
  var BASE_URL = 'https://dogyunyoo.github.io/ss/';
  var MAX_URL_BYTES = 134;
  var WIDTH = 1080, HEIGHT = 1920;
  var BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';
  var MAX_INT = 2147483647;
  var CYAN = '#68e8ff', GOLD = '#ffd166', WHITE = '#e8f7ff', MUTED = '#9ab4c7';
  var ORBITRON = function (size) { return '800 ' + size + 'px Orbitron, "Arial Narrow", Arial, sans-serif'; };
  var RAJDHANI = function (size) { return '600 ' + size + 'px Rajdhani, "Arial Narrow", Arial, sans-serif'; };

  function byteLength(text) {
    return new TextEncoder().encode(text).length;
  }

  function wellFormed(text) {
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code >= 0xD800 && code <= 0xDBFF) {
        if (i + 1 >= text.length) return false;
        var next = text.charCodeAt(++i);
        if (next < 0xDC00 || next > 0xDFFF) return false;
      } else if (code >= 0xDC00 && code <= 0xDFFF) return false;
    }
    return true;
  }

  function encodeName(name) {
    if (typeof name !== 'string' || !wellFormed(name)) return null;
    var bytes = new TextEncoder().encode(name);
    var hex = '0123456789ABCDEF';
    var encoded = '';
    for (var i = 0; i < bytes.length; i++) {
      var value = bytes[i];
      var plain = value >= 65 && value <= 90 || value >= 97 && value <= 122 ||
        value >= 48 && value <= 57 || value === 45 || value === 46 || value === 95 || value === 126;
      encoded += plain ? String.fromCharCode(value) : '%' + hex[value >> 4] + hex[value & 15];
    }
    return encoded;
  }

  function queryOf(input) {
    if (typeof input !== 'string' || input.indexOf('#') >= 0) return null;
    var query;
    if (input.charAt(0) === '?') query = input;
    else if (input.slice(0, BASE_URL.length) === BASE_URL) query = input.slice(BASE_URL.length);
    else return null;
    return query.length >= 2 && query.charAt(0) === '?' ? query : null;
  }

  function decodeName(encoded) {
    if (typeof encoded !== 'string' || encoded.length === 0) return null;
    for (var i = 0; i < encoded.length; i++) {
      var c = encoded.charAt(i);
      if (c === '%') {
        if (i + 2 >= encoded.length || !/^[0-9A-Fa-f]{2}$/.test(encoded.slice(i + 1, i + 3))) return null;
        i += 2;
      } else if (!/^[A-Za-z0-9._~-]$/.test(c)) return null;
    }
    var name;
    try { name = decodeURIComponent(encoded); } catch (e) { return null; }
    if (!wellFormed(name) || encodeName(name) !== encoded) return null;
    return name;
  }

  function parseNumber(text) {
    if (typeof text !== 'string' || !/^(0|[1-9][0-9]*)$/.test(text)) return null;
    var value = Number(text);
    return Number.isSafeInteger(value) && value <= MAX_INT ? value : null;
  }

  function parseCard(input) {
    var query = queryOf(input);
    if (query === null || byteLength(BASE_URL + query) > MAX_URL_BYTES) return null;

    var fields = query.slice(1).split('&');
    if (fields.length !== 7 && fields.length !== 8) return null;
    var keys = ['n', 'd', 't', 'r', 'c', 'p', 'b', 'k'];
    var values = [];
    for (var i = 0; i < fields.length; i++) {
      var equals = fields[i].indexOf('=');
      if (equals !== keys[i].length || fields[i].lastIndexOf('=') !== equals ||
          fields[i].slice(0, equals) !== keys[i]) return null;
      values.push(fields[i].slice(equals + 1));
    }

    var name = decodeName(values[0]);
    var distanceUnits = parseNumber(values[1]);
    var timeTenths = parseNumber(values[2]);
    var rank = parseNumber(values[3]);
    var recordTotal = parseNumber(values[4]);
    var passedProCount = parseNumber(values[5]);
    if (name === null || name.trim().length === 0 || distanceUnits === null || timeTenths === null ||
        rank === null || rank < 1 || recordTotal === null || recordTotal < rank ||
        passedProCount === null || (values[6] !== '0' && values[6] !== '1')) return null;

    var signature = fields.length === 8 ? values[7] : null;
    if (signature !== null && !/^[a-z2-7]{7}$/.test(signature)) return null;
    return {
      name: name,
      distanceUnits: distanceUnits,
      timeTenths: timeTenths,
      rank: rank,
      recordTotal: recordTotal,
      passedProCount: passedProCount,
      beatProToBeat: values[6] === '1',
      signature: signature
    };
  }

  function validInt(value, minimum) {
    return Number.isInteger(value) && value >= minimum && value <= MAX_INT;
  }

  function subtleCrypto() {
    var crypto = root.crypto;
    if ((!crypto || !crypto.subtle) && typeof require === 'function') {
      try { crypto = require('crypto').webcrypto; } catch (e) { crypto = null; }
    }
    if (!crypto || !crypto.subtle) throw new Error('Web Crypto is not available');
    return crypto.subtle;
  }

  async function mac(queryBeforeK, key) {
    if (typeof queryBeforeK !== 'string') throw new TypeError('Query must be text');
    var subtle = subtleCrypto();
    var encoder = new TextEncoder();
    var cryptoKey = await subtle.importKey('raw', encoder.encode(key || KEY),
      { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    var bytes = new Uint8Array(await subtle.sign('HMAC', cryptoKey, encoder.encode(queryBeforeK)));
    var bits = '';
    for (var i = 0; i < 5; i++) bits += bytes[i].toString(2).padStart(8, '0');
    var signature = '';
    for (var j = 0; j < 7; j++) signature += BASE32[parseInt(bits.slice(j * 5, j * 5 + 5), 2)];
    return signature;
  }

  async function buildUrl(name, distanceUnits, timeTenths, rank, recordTotal, passedProCount, beatProToBeat, key) {
    if (typeof name !== 'string' || name.trim().length === 0 || !wellFormed(name) ||
        !validInt(distanceUnits, 0) || !validInt(timeTenths, 0) || !validInt(rank, 1) ||
        !validInt(recordTotal, rank) || !validInt(passedProCount, 0) || typeof beatProToBeat !== 'boolean') return null;
    var encodedName = encodeName(name);
    if (encodedName === null) return null;
    var query = '?n=' + encodedName + '&d=' + distanceUnits + '&t=' + timeTenths + '&r=' + rank +
      '&c=' + recordTotal + '&p=' + passedProCount + '&b=' + (beatProToBeat ? '1' : '0');
    var url = BASE_URL + query + '&k=' + await mac(query, key);
    return byteLength(url) <= MAX_URL_BYTES ? url : null;
  }

  async function verifyCard(input, key) {
    var query = queryOf(input);
    var card = parseCard(input);
    if (query === null || card === null || card.signature === null) return false;
    var at = query.lastIndexOf('&k=');
    if (at <= 0) return false;
    try { return card.signature === await mac(query.slice(0, at), key); }
    catch (e) { return false; }
  }

  function grouped(value) {
    return String(value).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  function formatDistance(distanceUnits) {
    return grouped(Math.floor(distanceUnits / 10)) + '.' + (distanceUnits % 10);
  }

  function formatTime(timeTenths) {
    var totalSeconds = Math.floor(timeTenths / 10);
    var minutes = Math.floor(totalSeconds / 60);
    var seconds = totalSeconds % 60;
    return minutes + ':' + String(seconds).padStart(2, '0') + '.' + (timeTenths % 10);
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function drawText(ctx, text, x, y, size, minimum, width, color, font) {
    text = String(text);
    var px = size;
    ctx.font = font(px);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    while (px > minimum && ctx.measureText(text).width > width) {
      px -= 4;
      ctx.font = font(px);
    }
    var shown = text;
    while (shown.length > 1 && ctx.measureText(shown).width > width) shown = shown.slice(0, -2) + '\u2026';
    ctx.fillText(shown, x, y);
  }

  function drawBackground(ctx) {
    var sky = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    sky.addColorStop(0, '#050914');
    sky.addColorStop(0.52, '#0a1a2c');
    sky.addColorStop(1, '#07101c');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    var nebula = ctx.createRadialGradient(760, 550, 20, 760, 550, 760);
    nebula.addColorStop(0, 'rgba(27, 194, 225, 0.20)');
    nebula.addColorStop(1, 'rgba(27, 194, 225, 0)');
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    var goldGlow = ctx.createRadialGradient(210, 1450, 10, 210, 1450, 440);
    goldGlow.addColorStop(0, 'rgba(255, 190, 65, 0.10)');
    goldGlow.addColorStop(1, 'rgba(255, 190, 65, 0)');
    ctx.fillStyle = goldGlow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    var centerX = WIDTH / 2, centerY = HEIGHT / 2;
    for (var streak = 0; streak < 48; streak++) {
      var angle = streak * Math.PI * 2 / 48 + ((streak % 3) - 1) * 0.018;
      var startRadius = 28 + (streak * 37) % 150;
      var endRadius = 360 + (streak * 191) % 900;
      var startX = centerX + Math.cos(angle) * startRadius;
      var startY = centerY + Math.sin(angle) * startRadius;
      var endX = centerX + Math.cos(angle) * endRadius;
      var endY = centerY + Math.sin(angle) * endRadius;
      var streakGradient = ctx.createLinearGradient(startX, startY, endX, endY);
      streakGradient.addColorStop(0, 'rgba(104, 232, 255, 0)');
      streakGradient.addColorStop(0.35, 'rgba(104, 232, 255, 0.13)');
      streakGradient.addColorStop(1, 'rgba(104, 232, 255, 0)');
      ctx.strokeStyle = streakGradient;
      ctx.lineWidth = streak % 8 === 0 ? 2 : 1;
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }

    for (var i = 0; i < 90; i++) {
      var x = 28 + (i * 397) % 1024;
      var y = 44 + (i * 719) % 1824;
      var size = i % 13 === 0 ? 3 : 1 + i % 2;
      ctx.globalAlpha = i % 5 === 0 ? 0.82 : 0.38;
      ctx.fillStyle = i % 9 === 0 ? CYAN : '#d8eaff';
      ctx.fillRect(x, y, size, size);
    }
    ctx.globalAlpha = 1;

    ctx.strokeStyle = 'rgba(104, 232, 255, 0.62)';
    ctx.lineWidth = 3;
    roundedRect(ctx, 32, 32, WIDTH - 64, HEIGHT - 64, 34);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(104, 232, 255, 0.16)';
    ctx.lineWidth = 2;
    roundedRect(ctx, 50, 50, WIDTH - 100, HEIGHT - 100, 28);
    ctx.stroke();
  }

  function drawPanel(ctx, x, y, width, height, accent) {
    roundedRect(ctx, x, y, width, height, 24);
    ctx.fillStyle = 'rgba(4, 13, 25, 0.76)';
    ctx.fill();
    ctx.strokeStyle = accent || 'rgba(104, 232, 255, 0.35)';
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  function renderCard(canvas, card, verified) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    var ctx = canvas.getContext('2d');
    drawBackground(ctx);

    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 5;
    drawText(ctx, 'SLIPSTREAM', 540, 188, 112, 72, 900, CYAN, ORBITRON);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    drawText(ctx, 'FLIGHT RESULT CARD', 540, 282, 38, 28, 820, MUTED, RAJDHANI);

    drawPanel(ctx, 72, 370, 936, 1260);
    drawText(ctx, 'PILOT', 540, 492, 36, 28, 760, CYAN, RAJDHANI);
    drawText(ctx, card.name, 540, 610, 112, 48, 810, WHITE, ORBITRON);
    ctx.fillStyle = 'rgba(104, 232, 255, 0.52)';
    ctx.fillRect(220, 700, 640, 3);

    drawText(ctx, 'DISTANCE FLOWN', 540, 806, 36, 28, 800, MUTED, RAJDHANI);
    drawText(ctx, formatDistance(card.distanceUnits) + ' LY', 540, 932, 152, 72, 850, CYAN, ORBITRON);

    drawPanel(ctx, 104, 1058, 420, 258, 'rgba(104, 232, 255, 0.27)');
    drawPanel(ctx, 556, 1058, 420, 258, 'rgba(104, 232, 255, 0.27)');
    drawText(ctx, 'FLIGHT TIME', 314, 1130, 34, 27, 360, MUTED, RAJDHANI);
    drawText(ctx, formatTime(card.timeTenths), 314, 1238, 82, 50, 360, WHITE, ORBITRON);
    drawText(ctx, 'RANK', 766, 1130, 34, 27, 360, MUTED, RAJDHANI);
    drawText(ctx, grouped(card.rank) + ' / ' + grouped(card.recordTotal), 766, 1238, 76, 46, 360, WHITE, ORBITRON);

    drawPanel(ctx, 104, 1380, 872, 202, 'rgba(255, 209, 102, 0.45)');
    drawText(ctx, 'PASSED PROS', 324, 1440, 32, 25, 360, GOLD, RAJDHANI);
    drawText(ctx, grouped(card.passedProCount), 324, 1522, 72, 42, 330, GOLD, ORBITRON);
    drawText(ctx, 'PRO TO BEAT', 756, 1440, 32, 25, 360, MUTED, RAJDHANI);
    drawText(ctx, card.beatProToBeat ? 'BEATEN' : 'NOT BEATEN', 756, 1522,
      48, 25, 390, card.beatProToBeat ? GOLD : WHITE, RAJDHANI);

    ctx.strokeStyle = 'rgba(104, 232, 255, 0.25)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(150, 1690);
    ctx.lineTo(930, 1690);
    ctx.stroke();
    if (!verified)
      drawText(ctx, 'UNVERIFIED · LINK DATA MAY HAVE CHANGED', 540, 1750, 30, 21, 850, GOLD, RAJDHANI);
    drawText(ctx, 'FLY FARTHER. FIND YOUR NEXT WARP.', 540, 1820, 28, 20, 850, WHITE, RAJDHANI);
  }

  function renderInvalid(canvas) {
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    var ctx = canvas.getContext('2d');
    drawBackground(ctx);
    drawText(ctx, 'SLIPSTREAM', 540, 600, 96, 60, 900, CYAN, ORBITRON);
    drawText(ctx, 'CARD DATA INVALID OR MISSING', 540, 900, 48, 30, 860, GOLD, RAJDHANI);
    drawText(ctx, 'Scan a complete result QR to view this card.', 540, 990, 34, 24, 850, WHITE, RAJDHANI);
  }

  function waitForFonts() {
    var fonts = root.document && root.document.fonts;
    if (!fonts) return Promise.resolve();
    if (typeof fonts.load !== 'function') return Promise.resolve(fonts.ready);
    return Promise.all([
      fonts.load('800 16px Orbitron'),
      fonts.load('600 16px Rajdhani'),
      fonts.load('700 16px Rajdhani')
    ]).then(function () { return fonts.ready; }).catch(function () {});
  }

  function init() {
    if (!root.document) return;
    var canvas = root.document.getElementById('slipstream-card');
    if (!canvas) return;
    var shareButton = root.document.getElementById('share-card');
    var saveButton = root.document.getElementById('save-card');
    var status = root.document.getElementById('status');
    var input = root.location ? root.location.search : '';
    var card = parseCard(input);
    if (!card) {
      waitForFonts().then(function () { renderInvalid(canvas); });
      status.textContent = 'This link is incomplete or malformed. Scan a result QR again.';
      return;
    }

    var blob = null;
    var fileName = 'slipstream-flight-card.png';
    function save() {
      if (!blob) return;
      var objectUrl = root.URL.createObjectURL(blob);
      var link = root.document.createElement('a');
      link.href = objectUrl;
      link.download = fileName;
      root.document.body.appendChild(link);
      link.click();
      link.remove();
      root.setTimeout(function () { root.URL.revokeObjectURL(objectUrl); }, 10000);
      status.textContent = 'Image saved. Add it to your story from your photos.';
    }

    shareButton.addEventListener('click', function () {
      if (!blob) return;
      if (root.navigator && root.navigator.share && root.File) {
        var file = new root.File([blob], fileName, { type: 'image/png' });
        var canShare = !root.navigator.canShare || root.navigator.canShare({ files: [file] });
        if (canShare) {
          root.navigator.share({ files: [file], title: 'Slipstream', text: 'My Slipstream flight card' })
            .then(function () { status.textContent = 'Card shared.'; })
            .catch(function (error) { if (!error || error.name !== 'AbortError') save(); });
          return;
        }
      }
      save();
    });
    saveButton.addEventListener('click', save);

    Promise.all([verifyCard(input), waitForFonts()]).then(function (results) {
      var verified = results[0];
      renderCard(canvas, card, verified);
      return new Promise(function (resolve) {
        if (typeof canvas.toBlob !== 'function') { resolve(null); return; }
        canvas.toBlob(resolve, 'image/png');
      });
    }).then(function (result) {
      blob = result;
      shareButton.disabled = saveButton.disabled = !blob;
      if (!blob) status.textContent = 'Could not create an image on this browser.';
    }).catch(function () {
      renderInvalid(canvas);
      status.textContent = 'Could not draw the flight card on this browser.';
    });
  }

  var api = {
    KEY: KEY,
    BASE_URL: BASE_URL,
    MAX_URL_BYTES: MAX_URL_BYTES,
    WIDTH: WIDTH,
    HEIGHT: HEIGHT,
    encodeName: encodeName,
    parseCard: parseCard,
    buildUrl: buildUrl,
    mac: mac,
    verifyCard: verifyCard,
    formatDistance: formatDistance,
    formatTime: formatTime,
    renderCard: renderCard,
    renderInvalid: renderInvalid,
    COLORS: { cyan: CYAN, gold: GOLD, white: WHITE, muted: MUTED }
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else {
    root.SlipstreamCard = api;
    if (root.document) {
      if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', init);
      else init();
    }
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);