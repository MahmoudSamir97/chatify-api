# Google Apps Script mail delivery

Use this optional HTTPS integration for low-volume email verification and password resets. Both Google settings must be empty to use SMTP. The API never retries a failed relay request over SMTP because that could deliver a duplicate link.

1. Sign in to [Apps Script](https://script.google.com/) with a dedicated sender account. Create a private project and replace the contents of `Code.gs` with [the handler](Code.gs).
2. Generate an independent random 32-byte key, encoded as 64 hexadecimal characters. Put the same value in the script property `CHATIFY_MAIL_KEY` and the API secret `GOOGLE_MAIL_KEY`. Keep it out of client builds, source control and logs.
3. Deploy as a web app, executing as the dedicated account. Allow anyone to reach the web endpoint. Only signed requests can send mail. Grant the mail permission and leave editor access private.
4. Save the deployment URL ending in `/exec` as `GOOGLE_MAIL_URL` on the API host. Set `BASE_URL` to the public HTTPS origin of the frontend. Restart the API and test both account actions with a designated test address.

Each HTTPS request contains a JSON string signed with HMAC-SHA256. The script checks freshness within two minutes and uses a short-lived cache to limit replays. Cache eviction can shorten this protection. Only a single recipient and a recognized account link are accepted. The script supplies the subject and content. A signed quota check sends no message.

Protect the public endpoint from abuse by keeping the key private. Rotate it on both sides after suspected disclosure. Monitor [Google quotas](https://developers.google.com/apps-script/guides/services/quotas) and script executions. Signup completes before the asynchronous mail attempt finishes. A successful request to the script confirms acceptance by MailApp. Inbox delivery requires a separate check.
