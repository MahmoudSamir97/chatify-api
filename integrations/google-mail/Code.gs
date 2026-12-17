// Deploy as the dedicated Chatify account. Store the signing key in Script Properties.
function doPost(e) {
  try {
    const raw = e.postData.contents;
    if (raw.length > 4096) throw Error();
    const { payload, signature } = JSON.parse(raw);
    const key = PropertiesService.getScriptProperties().getProperty('CHATIFY_MAIL_KEY');
    if (!key || key.length < 32 || typeof payload !== 'string' ||
        typeof signature !== 'string' || !/^[a-f0-9]{64}$/.test(signature)) throw Error();

    const expected = Utilities.computeHmacSha256Signature(payload, key, Utilities.Charset.UTF_8)
      .map(b => (b & 255).toString(16).padStart(2, '0')).join('');
    let diff = 0;
    for (let i = 0; i < expected.length; i++) {
      diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    }
    if (diff !== 0) throw Error();

    const { time, to, link, check } = JSON.parse(payload);
    if (!Number.isSafeInteger(time) || Math.abs(Date.now() - time) > 120000) throw Error();
    if (check === true) return result_(MailApp.getRemainingDailyQuota() > 0);
    if (typeof to !== 'string' || to.length > 254 || !/^[^\s<>,;@]+@[^\s<>,;@]+$/.test(to)) throw Error();
    if (typeof link !== 'string' ||
        !/^https:\/\/[a-z0-9.-]+\/auth\/(?:[a-f0-9]{24}\/verify|reset-password\/[a-f0-9]{24})\/[a-f0-9]{64}$/.test(link)) throw Error();

    const lock = LockService.getScriptLock();
    lock.waitLock(3000);
    try {
      const cache = CacheService.getScriptCache();
      if (cache.get(signature)) throw Error();
      cache.put(signature, 'used', 300);
    } finally {
      lock.releaseLock();
    }

    const reset = link.includes('/auth/reset-password/');
    const title = reset ? 'Reset your Chatify password' : 'Verify your Chatify email';
    const note = 'If you did not request this, you can ignore this email.';
    MailApp.sendEmail({
      name: 'Chatify',
      to,
      subject: title,
      body: title + '\n\n' + link + '\n\n' + note,
      htmlBody: '<div style="font:16px/1.6 Arial;color:#163b36;padding:24px">' +
        '<strong>Chatify</strong><h2>' + title + '</h2>' +
        '<p><a style="color:white;background:#12645b;display:inline-block;padding:12px 22px;border-radius:8px;text-decoration:none" href="' +
        link + '">' + (reset ? 'Reset password' : 'Verify email') + '</a></p>' +
        '<p>' + note + '</p></div>'
    });
    return result_(true);
  } catch (_) {
    return result_(false);
  }
}

function result_(ok) {
  return ContentService.createTextOutput(JSON.stringify({ ok }))
    .setMimeType(ContentService.MimeType.JSON);
}
