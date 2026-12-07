/**
 * FabriLink mail script: sends password reset emails from the owner's Gmail.
 *
 * Render's free plan blocks SMTP, so the server calls this Google Apps Script web app
 * over HTTPS instead. Setup (script.google.com, signed in as the sending Gmail):
 *   1. New project, paste this file, save.
 *   2. Project Settings > Script Properties > add SECRET = a long random string.
 *   3. Deploy > New deployment > Web app; Execute as: Me; Who has access: Anyone.
 *   4. On Render set MAIL_WEBHOOK_URL = the web app URL and MAIL_WEBHOOK_SECRET = SECRET.
 * Free Gmail can send about 100 emails a day this way.
 */
function doPost(e) {
  var reply = function (obj) {
    return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
  };
  try {
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET');
    var data = JSON.parse(e.postData.contents);
    if (!secret || data.secret !== secret) return reply({ ok: false, error: 'forbidden' });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(data.to || '')) return reply({ ok: false, error: 'bad address' });
    MailApp.sendEmail({
      to: data.to,
      subject: String(data.subject || '').slice(0, 200),
      body: String(data.text || '').slice(0, 5000),
      name: 'FabriLink',
    });
    return reply({ ok: true });
  } catch (err) {
    return reply({ ok: false, error: String(err) });
  }
}
