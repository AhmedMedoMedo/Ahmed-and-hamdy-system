// Serves per-branch dynamic PWA manifests and PNG icons from Cache Storage
// so sub-tenants (e.g., Hasaballah or any branch) never inherit the main app's name or icon.
(function () {
  var TENANT_CACHE_NAME = 'tenant-pwa-assets-v1';

  self.addEventListener('fetch', function (event) {
    var request = event.request;
    if (!request || request.method !== 'GET') return;

    var url;
    try {
      url = new URL(request.url);
    } catch (e) {
      return;
    }

    if (url.origin !== self.location.origin) return;
    if (url.pathname.indexOf('/tenant-pwa/') === -1) return;

    event.respondWith(
      caches.open(TENANT_CACHE_NAME).then(function (cache) {
        return cache.match(request).then(function (cached) {
          if (cached) return cached;

          // Fallback gracefully without returning 404 in Console
          var isJson = url.pathname.endsWith('.json');
          var fallbackPath = isJson ? './manifest.json' : './pwa-192x192.png';
          var scopeBase = self.registration && self.registration.scope ? self.registration.scope : self.location.href;
          var fallbackUrl = new URL(fallbackPath, scopeBase).href;
          return caches.match(fallbackUrl).then(function (fallbackCached) {
            return fallbackCached || fetch(fallbackUrl);
          });
        });
      })
    );
  });
})();
