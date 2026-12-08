# Authorized proxy inventory feeds

The proxy feed endpoint is intentionally limited to administrator-configured,
authorized provider feeds. It does not scrape public open-proxy directories,
proxy traffic, or run connection/anonymity tests.

## Render configuration

On the `deluxhacktools-api` service, add this environment variable:

`PROXY_FEED_SOURCES_JSON`

Its value must be a JSON array of up to 12 HTTPS URLs that your organization is
authorized to access. Example using a placeholder host:

```json
[
  {
    "name": "My authorized provider",
    "url": "https://provider.example/exports/proxies.txt"
  }
]
```

The feed must return plain text with one endpoint per line:

```text
203.0.113.10:8080
https://203.0.113.11:443
socks4://203.0.113.12:1080
socks5://203.0.113.13:1080
```

The documentation IP ranges above are examples only and will be rejected by the
live importer because they are not globally routable addresses.

The API:
- requires a signed-in Delux account;
- accepts a maximum response limit of 500;
- fetches only the server-configured HTTPS sources (no client-supplied URLs);
- disables redirects and rejects private/link-local feed hosts;
- limits source fetch concurrency to 4 and each feed body to 1.5 MB;
- uses a 60-second cache and a per-user cooldown;
- removes duplicate endpoints and shuffles the result;
- returns endpoint inventory only; it does not connect through proxies or assert
  that a proxy is working, anonymous, safe, or geographically located.

Users can also import a provider-exported TXT list directly in the browser.
Imported files are processed locally and are not uploaded to the API.
