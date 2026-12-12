(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const bytesToHex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
  function randomIndex(max) {
    const ceiling = Math.floor(0x100000000 / max) * max;
    const sample = new Uint32Array(1);
    do { crypto.getRandomValues(sample); } while (sample[0] >= ceiling);
    return sample[0] % max;
  }
  function secureShuffle(values) {
    for (let i = values.length - 1; i > 0; i--) {
      const j = randomIndex(i + 1);
      [values[i], values[j]] = [values[j], values[i]];
    }
    return values;
  }
  function setToolStatus(id, value, error) {
    const node = $(id);
    if (!node) return;
    node.textContent = value;
    node.classList.toggle('error', Boolean(error));
  }
  async function copyValue(value, statusId) {
    if (!value) return setToolStatus(statusId, 'Нет данных для копирования.', true);
    try {
      await navigator.clipboard.writeText(value);
      setToolStatus(statusId, 'Скопировано в буфер обмена.');
    } catch (_) {
      setToolStatus(statusId, 'Браузер запретил доступ к буферу обмена.', true);
    }
  }
  const pool = {
    upper: 'ABCDEFGHJKLMNPQRSTUVWXYZ',
    lower: 'abcdefghijkmnopqrstuvwxyz',
    digits: '23456789',
    symbols: '!@#$%^&*()-_=+[]{}:,.?'
  };
  function generatePassword() {
    const length = Number($('panzer-pwd-length').value);
    const enabled = ['upper','lower','digits','symbols'].filter(key => $('panzer-pwd-' + key).checked);
    if (!enabled.length) {
      setToolStatus('panzer-pwd-strength', 'Выбери хотя бы один набор символов.', true);
      return;
    }
    const avoid = $('panzer-pwd-avoid').checked;
    const chars = enabled.map(key => avoid ? pool[key] : ({
      upper: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
      lower: 'abcdefghijklmnopqrstuvwxyz',
      digits: '0123456789',
      symbols: '!@#$%^&*()-_=+[]{}:,.?/\\|~<>;\'"'
    })[key]);
    const combined = chars.join('');
    const output = chars.map(group => group[randomIndex(group.length)]);
    while (output.length < length) output.push(combined[randomIndex(combined.length)]);
    const password = secureShuffle(output).join('');
    $('panzer-pwd-output').value = password;
    const bits = Math.round(length * Math.log2(new Set(combined).size));
    setToolStatus('panzer-pwd-strength', 'Оценка пространства поиска: около ' + bits + ' бит. Пароль остаётся только в этой вкладке.');
  }
  $('panzer-pwd-length').addEventListener('input', () => $('panzer-pwd-length-value').textContent = $('panzer-pwd-length').value);
  $('panzer-pwd-generate').addEventListener('click', generatePassword);
  $('panzer-pwd-copy').addEventListener('click', () => copyValue($('panzer-pwd-output').value, 'panzer-pwd-strength'));
  generatePassword();

  function base64Encode(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }
  function base64Decode(value) {
    const binary = atob(value.replace(/\s+/g, ''));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  document.querySelectorAll('[data-panzer-code]').forEach(button => button.addEventListener('click', () => {
    const value = $('panzer-code-input').value;
    try {
      const operation = button.dataset.panzerCode;
      const result = operation === 'base64-encode' ? base64Encode(value)
        : operation === 'base64-decode' ? base64Decode(value)
        : operation === 'url-encode' ? encodeURIComponent(value)
        : decodeURIComponent(value);
      $('panzer-code-output').value = result;
      setToolStatus('panzer-code-status', 'Готово · локальная обработка.');
    } catch (error) {
      $('panzer-code-output').value = '';
      setToolStatus('panzer-code-status', 'Ошибка: ' + String(error.message || 'неверный ввод'), true);
    }
  }));
  $('panzer-code-copy').addEventListener('click', () => copyValue($('panzer-code-output').value, 'panzer-code-status'));

  async function digest(value, algorithm) {
    const result = await crypto.subtle.digest(algorithm, value);
    return bytesToHex(result);
  }
  $('panzer-hash-256').addEventListener('click', async () => {
    try {
      $('panzer-hash-output').value = await digest(new TextEncoder().encode($('panzer-hash-input').value), 'SHA-256');
      setToolStatus('panzer-hash-status', 'SHA-256 вычислен локально.');
    } catch (error) { setToolStatus('panzer-hash-status', error.message || 'Не удалось вычислить хеш.', true); }
  });
  $('panzer-hash-512').addEventListener('click', async () => {
    try {
      $('panzer-hash-output').value = await digest(new TextEncoder().encode($('panzer-hash-input').value), 'SHA-512');
      setToolStatus('panzer-hash-status', 'SHA-512 вычислен локально.');
    } catch (error) { setToolStatus('panzer-hash-status', error.message || 'Не удалось вычислить хеш.', true); }
  });
  $('panzer-hash-file').addEventListener('change', async () => {
    const file = $('panzer-hash-file').files?.[0];
    if (!file) return;
    setToolStatus('panzer-hash-status', 'Читаю файл в локальную память браузера…');
    try {
      $('panzer-hash-output').value = await digest(await file.arrayBuffer(), 'SHA-256');
      setToolStatus('panzer-hash-status', 'SHA-256 файла "' + file.name + '" · ' + file.size.toLocaleString('ru-RU') + ' байт. Файл не загружался.');
    } catch (error) { setToolStatus('panzer-hash-status', error.message || 'Не удалось прочитать файл.', true); }
  });
  $('panzer-hash-copy').addEventListener('click', () => copyValue($('panzer-hash-output').value, 'panzer-hash-status'));

  function runJson(pretty) {
    try {
      const parsed = JSON.parse($('panzer-json-input').value);
      $('panzer-json-output').value = pretty ? JSON.stringify(parsed, null, 2) : JSON.stringify(parsed);
      setToolStatus('panzer-json-status', 'JSON корректен.');
    } catch (error) {
      $('panzer-json-output').value = '';
      setToolStatus('panzer-json-status', 'Ошибка JSON: ' + String(error.message || 'неверный синтаксис'), true);
    }
  }
  $('panzer-json-pretty').addEventListener('click', () => runJson(true));
  $('panzer-json-minify').addEventListener('click', () => runJson(false));

  function decodeBase64Url(value) {
    const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized + '='.repeat((4 - normalized.length % 4) % 4);
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  }
  $('panzer-jwt-decode').addEventListener('click', () => {
    const token = $('panzer-jwt-input').value.trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      $('panzer-jwt-output').textContent = 'JWT должен содержать три сегмента, разделённых точками.';
      setToolStatus('panzer-jwt-status', 'Некорректная структура JWT.', true);
      return;
    }
    try {
      const header = JSON.parse(decodeBase64Url(parts[0]));
      const payload = JSON.parse(decodeBase64Url(parts[1]));
      const exp = Number(payload.exp);
      const expText = Number.isFinite(exp) ? new Date(exp * 1000).toISOString() + (exp * 1000 < Date.now() ? ' · EXPIRED' : ' · NOT EXPIRED') : 'не задан';
      $('panzer-jwt-output').textContent = 'HEADER\n' + JSON.stringify(header, null, 2) + '\n\nPAYLOAD\n' + JSON.stringify(payload, null, 2) + '\n\nEXP: ' + expText + '\n\nSIGNATURE: не проверялась';
      setToolStatus('panzer-jwt-status', 'Payload декодирован. Это не проверка подписи или подлинности.');
    } catch (error) {
      $('panzer-jwt-output').textContent = 'Не удалось декодировать JSON: ' + String(error.message || error);
      setToolStatus('panzer-jwt-status', 'Проверь кодировку и формат токена.', true);
    }
  });

  function ipToBigInt(ip) {
    const parts = ip.split('.');
    if (parts.length !== 4 || parts.some(part => !/^\d{1,3}$/.test(part) || Number(part) > 255)) throw new Error('Укажи корректный IPv4 адрес.');
    return parts.reduce((value, part) => (value << 8n) | BigInt(Number(part)), 0n);
  }
  function bigIntToIp(value) {
    return [24n,16n,8n,0n].map(shift => String((value >> shift) & 255n)).join('.');
  }
  $('panzer-cidr-calc').addEventListener('click', () => {
    try {
      const ip = ipToBigInt($('panzer-cidr-ip').value.trim());
      const prefix = Number($('panzer-cidr-prefix').value);
      if (!Number.isInteger(prefix) || prefix < 0 || prefix > 32) throw new Error('Префикс должен быть от 0 до 32.');
      const all = (1n << 32n) - 1n;
      const hostBits = BigInt(32 - prefix);
      const hostMask = hostBits === 0n ? 0n : (1n << hostBits) - 1n;
      const mask = all ^ hostMask;
      const network = ip & mask;
      const broadcast = network | hostMask;
      const count = hostBits === 0n ? 1n : (1n << hostBits);
      const first = prefix >= 31 ? network : network + 1n;
      const last = prefix >= 31 ? broadcast : broadcast - 1n;
      const maskIp = bigIntToIp(mask);
      $('panzer-cidr-output').textContent = 'NETWORK: ' + bigIntToIp(network) + '/' + prefix + '\nNETMASK: ' + maskIp + '\nBROADCAST: ' + bigIntToIp(broadcast) + '\nADDRESS COUNT: ' + count.toString() + '\nUSABLE RANGE: ' + bigIntToIp(first) + ' – ' + bigIntToIp(last);
    } catch (error) { $('panzer-cidr-output').textContent = String(error.message || error); }
  });

  // HMAC-SHA256: cryptographic message authentication, entirely in the browser.
  $('panzer-hmac-run').addEventListener('click', async () => {
    const keyText = $('panzer-hmac-key').value;
    const message = $('panzer-hmac-input').value;
    if (!keyText) return setToolStatus('panzer-hmac-status', 'Укажи секретный ключ.', true);
    try {
      const key = await crypto.subtle.importKey(
        'raw', new TextEncoder().encode(keyText),
        { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
      );
      const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
      $('panzer-hmac-output').value = bytesToHex(signature);
      setToolStatus('panzer-hmac-status', 'HMAC-SHA256 готов. Ключ и сообщение остались локально.');
    } catch (error) {
      setToolStatus('panzer-hmac-status', String(error.message || 'Не удалось вычислить HMAC.'), true);
    }
  });
  $('panzer-hmac-copy').addEventListener('click', () => copyValue($('panzer-hmac-output').value, 'panzer-hmac-status'));

  // URL parsing is deliberately offline: this tool never opens or requests the target URL.
  $('panzer-url-analyze').addEventListener('click', () => {
    const value = $('panzer-url-input').value.trim();
    const output = $('panzer-url-output');
    try {
      const url = new URL(value);
      const flags = [];
      if (!['https:','http:'].includes(url.protocol)) flags.push('Нестандартная схема: ' + url.protocol);
      if (url.protocol === 'http:') flags.push('HTTP без шифрования TLS.');
      if (url.username || url.password) flags.push('В URL встроены учётные данные.');
      if (url.hostname.toLowerCase().startsWith('xn--') || url.hostname.toLowerCase().split('.').some(part => part.startsWith('xn--'))) flags.push('Punycode: проверь визуально похожие символы в домене.');
      if (url.port && !['80','443'].includes(url.port)) flags.push('Нестандартный порт: ' + url.port);
      if (url.hostname.split('.').length > 4) flags.push('Много уровней поддоменов.');
      const sensitiveKeys = Array.from(url.searchParams.keys()).filter(key => /token|key|auth|session|code|secret|password|signature/i.test(key));
      if (sensitiveKeys.length) flags.push('Параметры похожи на секреты: ' + sensitiveKeys.join(', ') + '. Не публикуй исходный URL.');
      const details = [
        'SCHEME: ' + url.protocol,
        'HOST: ' + url.hostname,
        'PORT: ' + (url.port || 'default'),
        'PATH: ' + url.pathname,
        'QUERY PARAMS: ' + url.searchParams.size,
        'FRAGMENT: ' + (url.hash ? 'есть' : 'нет'),
        'NORMALIZED: ' + url.origin + url.pathname
      ];
      if (url.search) details.push('QUERY KEYS: ' + Array.from(url.searchParams.keys()).join(', '));
      details.push('', 'INDICATORS:');
      details.push(...(flags.length ? flags.map(flag => '⚠ ' + flag) : ['Явных структурных признаков риска не обнаружено.']));
      details.push('', 'Важно: структурный анализ не доказывает, что сайт безопасен или вредоносен.');
      output.textContent = details.join('\n');
      setToolStatus('panzer-url-status', 'URL разобран локально. Сетевой запрос не отправлялся.');
    } catch (error) {
      output.textContent = 'Некорректный URL: ' + String(error.message || error);
      setToolStatus('panzer-url-status', 'Проверь схему и формат URL.', true);
    }
  });

  // Bounded LCS text diff for configuration and log comparison.
  $('panzer-diff-run').addEventListener('click', () => {
    const left = $('panzer-diff-a').value;
    const right = $('panzer-diff-b').value;
    if (left.length > 20000 || right.length > 20000) {
      return setToolStatus('panzer-diff-status', 'Ограничение: до 20 000 символов на версию.', true);
    }
    const a = left.split('\n');
    const b = right.split('\n');
    if (a.length > 500 || b.length > 500) {
      return setToolStatus('panzer-diff-status', 'Ограничение: до 500 строк на версию.', true);
    }
    const width = b.length + 1;
    const dp = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i--) {
      for (let j = b.length - 1; j >= 0; j--) {
        dp[i * width + j] = a[i] === b[j]
          ? dp[(i + 1) * width + j + 1] + 1
          : Math.max(dp[(i + 1) * width + j], dp[i * width + j + 1]);
      }
    }
    const diff = [];
    let i = 0, j = 0, removed = 0, added = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { diff.push('  ' + a[i]); i++; j++; }
      else if (dp[(i + 1) * width + j] >= dp[i * width + j + 1]) {
        diff.push('- ' + a[i++]); removed++;
      } else {
        diff.push('+ ' + b[j++]); added++;
      }
    }
    while (i < a.length) { diff.push('- ' + a[i++]); removed++; }
    while (j < b.length) { diff.push('+ ' + b[j++]); added++; }
    $('panzer-diff-output').textContent = diff.join('\n') || 'Изменений нет.';
    setToolStatus('panzer-diff-status', 'Удалено строк: ' + removed + ' · Добавлено строк: ' + added + ' · локальный diff.');
  });

})();