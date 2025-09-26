const CACHE_NAME = 'sgeos-v1.0.0';
const OFFLINE_URL = '/offline.html';

// Assets to cache for offline functionality
const STATIC_ASSETS = [
  '/',
  '/offline.html',
  '/manifest.json',
  '/icon-192x192.png',
  '/icon-512x512.png'
];

// API endpoints that should use cache-first strategy
const API_CACHE_PATTERNS = [
  /\/api\/devices/,
  /\/api\/customers/,
  /\/api\/loans/,
  /\/api\/stats/
];

// Install event - cache essential assets
self.addEventListener('install', (event) => {
  console.log('[SW] Installing service worker...');
  
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[SW] Caching static assets');
      return cache.addAll(STATIC_ASSETS);
    }).then(() => {
      // Skip waiting to activate immediately
      return self.skipWaiting();
    }).catch((error) => {
      console.error('[SW] Install failed:', error);
    })
  );
});

// Activate event - cleanup old caches
self.addEventListener('activate', (event) => {
  console.log('[SW] Activating service worker...');
  
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cacheName) => {
          if (cacheName !== CACHE_NAME) {
            console.log('[SW] Deleting old cache:', cacheName);
            return caches.delete(cacheName);
          }
        })
      );
    }).then(() => {
      // Take control of all pages immediately
      return self.clients.claim();
    })
  );
});

// Fetch event - handle network requests
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  
  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }
  
  // Skip Chrome extension requests
  if (url.protocol === 'chrome-extension:') {
    return;
  }
  
  // Handle different types of requests
  if (isStaticAsset(request)) {
    // Static assets: Cache first, fallback to network
    event.respondWith(handleStaticAsset(request));
  } else if (isAPIRequest(request)) {
    // API requests: Network first, fallback to cache
    event.respondWith(handleAPIRequest(request));
  } else if (isNavigationRequest(request)) {
    // Navigation requests: Network first, fallback to offline page
    event.respondWith(handleNavigationRequest(request));
  } else {
    // Other requests: Network first
    event.respondWith(handleNetworkFirst(request));
  }
});

// Check if request is for a static asset
function isStaticAsset(request) {
  const url = new URL(request.url);
  return url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff|woff2|ttf|eot)$/) ||
         url.pathname.includes('/assets/') ||
         STATIC_ASSETS.includes(url.pathname);
}

// Check if request is for API endpoint
function isAPIRequest(request) {
  const url = new URL(request.url);
  return url.pathname.startsWith('/api/') ||
         API_CACHE_PATTERNS.some(pattern => pattern.test(url.pathname));
}

// Check if request is a navigation request
function isNavigationRequest(request) {
  return request.mode === 'navigate' || 
         (request.method === 'GET' && request.headers.get('accept').includes('text/html'));
}

// Handle static assets with cache-first strategy
async function handleStaticAsset(request) {
  try {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    const networkResponse = await fetch(request);
    if (networkResponse.ok) {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    console.error('[SW] Static asset request failed:', error);
    return new Response('Asset not available offline', { status: 404 });
  }
}

// Handle API requests with network-first strategy
async function handleAPIRequest(request) {
  try {
    const networkResponse = await fetch(request);
    
    if (networkResponse.ok) {
      // Cache successful API responses
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    console.log('[SW] API request failed, trying cache:', request.url);
    
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      // Add custom header to indicate this is from cache
      const response = cachedResponse.clone();
      response.headers.set('X-Served-By', 'service-worker-cache');
      return response;
    }
    
    // Return appropriate offline response for API
    return new Response(JSON.stringify({ 
      error: 'Offline - data not available',
      offline: true 
    }), {
      status: 503,
      statusText: 'Service Unavailable',
      headers: { 'Content-Type': 'application/json' }
    });
  }
}

// Handle navigation requests with network-first strategy
async function handleNavigationRequest(request) {
  try {
    const networkResponse = await fetch(request);
    
    if (networkResponse.ok) {
      // Cache the page
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, networkResponse.clone());
    }
    
    return networkResponse;
  } catch (error) {
    console.log('[SW] Navigation request failed, trying cache:', request.url);
    
    // Try to return cached version of the specific page
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    // Fallback to main app (SPA routing)
    const appResponse = await caches.match('/');
    if (appResponse) {
      return appResponse;
    }
    
    // Last resort: offline page
    return caches.match(OFFLINE_URL) || new Response(
      'SGEOS+ - Offline. Please check your internet connection.',
      { headers: { 'Content-Type': 'text/html' } }
    );
  }
}

// Handle other requests with network-first strategy
async function handleNetworkFirst(request) {
  try {
    const networkResponse = await fetch(request);
    return networkResponse;
  } catch (error) {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) {
      return cachedResponse;
    }
    
    return new Response('Content not available offline', { 
      status: 404,
      statusText: 'Not Found' 
    });
  }
}

// Background sync for queued operations
self.addEventListener('sync', (event) => {
  console.log('[SW] Background sync triggered:', event.tag);
  
  if (event.tag === 'sgeos-sync-queue') {
    event.waitUntil(processSyncQueue());
  }
});

// Process sync queue when back online
async function processSyncQueue() {
  try {
    // Notify the main app that we're processing sync queue
    const clients = await self.clients.matchAll();
    clients.forEach(client => {
      client.postMessage({
        type: 'SYNC_QUEUE_PROCESSING',
        timestamp: Date.now()
      });
    });
    
    console.log('[SW] Sync queue processing completed');
  } catch (error) {
    console.error('[SW] Sync queue processing failed:', error);
  }
}

// Handle push notifications (for future implementation)
self.addEventListener('push', (event) => {
  if (event.data) {
    const data = event.data.json();
    
    const options = {
      body: data.body || 'Nova notificação do SGEOS+',
      icon: '/icon-192x192.png',
      badge: '/icon-72x72.png',
      tag: data.tag || 'sgeos-notification',
      requireInteraction: data.requireInteraction || false,
      actions: data.actions || [],
      data: data.data || {}
    };
    
    event.waitUntil(
      self.registration.showNotification(data.title || 'SGEOS+', options)
    );
  }
});

// Handle notification clicks
self.addEventListener('notificationclick', (event) => {
  console.log('[SW] Notification clicked:', event.notification);
  
  event.notification.close();
  
  // Handle notification action buttons
  if (event.action) {
    switch (event.action) {
      case 'view-loans':
        event.waitUntil(clients.openWindow('/loans'));
        break;
      case 'view-devices':
        event.waitUntil(clients.openWindow('/devices'));
        break;
      default:
        event.waitUntil(clients.openWindow('/'));
    }
  } else {
    // Default action - open app
    event.waitUntil(clients.openWindow('/'));
  }
});

// Message handler for communication with main app
self.addEventListener('message', (event) => {
  const { type, data } = event.data || {};
  
  switch (type) {
    case 'SKIP_WAITING':
      self.skipWaiting();
      break;
    case 'GET_VERSION':
      event.ports[0].postMessage({ version: CACHE_NAME });
      break;
    case 'CLEAR_CACHE':
      event.waitUntil(clearAllCaches().then(() => {
        event.ports[0].postMessage({ success: true });
      }));
      break;
    default:
      console.log('[SW] Unknown message type:', type);
  }
});

// Clear all caches (for debugging/reset)
async function clearAllCaches() {
  const cacheNames = await caches.keys();
  return Promise.all(
    cacheNames.map(cacheName => caches.delete(cacheName))
  );
}

// Periodic background sync (for future implementation)
self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'sgeos-periodic-sync') {
    event.waitUntil(performPeriodicSync());
  }
});

async function performPeriodicSync() {
  try {
    console.log('[SW] Performing periodic sync...');
    // Future: sync with server, update cache, etc.
  } catch (error) {
    console.error('[SW] Periodic sync failed:', error);
  }
}
