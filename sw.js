/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-e60fdd04'], (function (workbox) { 'use strict';

  importScripts("push-sw.js");
  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "1872c500de691dce40960bb85481de07"
  }, {
    "url": "push-sw.js",
    "revision": "c44c808a914669f402482a6098499703"
  }, {
    "url": "offline.html",
    "revision": "9e820a797a6c7f5cd34a106890bd0752"
  }, {
    "url": "index.html",
    "revision": "dfd8b777cb7ac0dabd3d8a16f7e89df0"
  }, {
    "url": "404.html",
    "revision": "6a70d336d00aecab451233c19c009113"
  }, {
    "url": "icons/shortcut-premium.png",
    "revision": "e1a2c58e4b4fd57c4a7120cd8283a1c7"
  }, {
    "url": "icons/shortcut-premium 2.png",
    "revision": "b09c6110f13b124731656faf4907ff86"
  }, {
    "url": "icons/shortcut-cours.png",
    "revision": "c958268d45cbcfc25e9c406c042187cb"
  }, {
    "url": "icons/shortcut-cours 2.png",
    "revision": "036f72fdc629a8c4b249dee583046d4a"
  }, {
    "url": "icons/icon-maskable-512x512.png",
    "revision": "96e087978d4c888bf3c5526c874789aa"
  }, {
    "url": "icons/icon-maskable-512x512 2.png",
    "revision": "5a38e9ed85d1462ffdc606ed65ade567"
  }, {
    "url": "icons/icon-maskable-192x192.png",
    "revision": "f41f303a4367382c8284e06f710b1f41"
  }, {
    "url": "icons/icon-maskable-192x192 2.png",
    "revision": "d6abf6657b2f9d6f017b3f9e16f184da"
  }, {
    "url": "icons/icon-96x96.png",
    "revision": "a4eabdf381ff88b8243a103a82b715f5"
  }, {
    "url": "icons/icon-96x96 2.png",
    "revision": "d0521053300b27bac7c1407db3bf80a1"
  }, {
    "url": "icons/icon-72x72.png",
    "revision": "b1c086c31c2a431069d843cc82ca6a06"
  }, {
    "url": "icons/icon-72x72 2.png",
    "revision": "3f2b317c57770d64e86b785238424dac"
  }, {
    "url": "icons/icon-512x512.png",
    "revision": "94a53e545a105c1787aa74cd73ef7de8"
  }, {
    "url": "icons/icon-512x512 2.png",
    "revision": "b713a329b13c3615ac7d8d692b26ae89"
  }, {
    "url": "icons/icon-384x384.png",
    "revision": "9183fae5bcd79459ff79f3efd1cb0d46"
  }, {
    "url": "icons/icon-384x384 2.png",
    "revision": "cd0a912be884776ad4fbe49d276b138a"
  }, {
    "url": "icons/icon-192x192.png",
    "revision": "8abcff8736694df344fbc0397d15e2ab"
  }, {
    "url": "icons/icon-192x192 2.png",
    "revision": "d97875ece19755aed0da2e03e360114d"
  }, {
    "url": "icons/icon-152x152.png",
    "revision": "d7aec5565d0f515cc542bd1c25c381d3"
  }, {
    "url": "icons/icon-152x152 2.png",
    "revision": "c87ec122fa62d79c983adc97e6cd2041"
  }, {
    "url": "icons/icon-144x144.png",
    "revision": "2624ec6a2ae723b569ddf48063b4d327"
  }, {
    "url": "icons/icon-144x144 2.png",
    "revision": "70c0029c287638b73578da97c7010ca8"
  }, {
    "url": "icons/icon-128x128.png",
    "revision": "a3875c1cf2d5f57125a6be3f4e716117"
  }, {
    "url": "icons/icon-128x128 2.png",
    "revision": "ab372e2d14a330fc8d9762af4b6e2a93"
  }, {
    "url": "icons/favicon-32x32.png",
    "revision": "87e45ce2f92fc521dde8aee563f7a950"
  }, {
    "url": "icons/favicon-32x32 2.png",
    "revision": "eda44b419b666fdad568e657d2403839"
  }, {
    "url": "icons/favicon-16x16.png",
    "revision": "8ae8074f864198a0a2f9db354b45d7f6"
  }, {
    "url": "icons/favicon-16x16 2.png",
    "revision": "30cdd0bfba1e0c4066d0ead25307bb66"
  }, {
    "url": "icons/apple-touch-icon.png",
    "revision": "ff27018b65a0845fabdcbc016c2bb75b"
  }, {
    "url": "icons/apple-touch-icon 2.png",
    "revision": "55983e67645a8f9a7ae8edc6fcf801f0"
  }, {
    "url": "assets/xlsx-CNerDvZX.js",
    "revision": null
  }, {
    "url": "assets/vendor-react-Brcxbb4j.js",
    "revision": null
  }, {
    "url": "assets/vendor-icons-BRP8iZkU.js",
    "revision": null
  }, {
    "url": "assets/vendor-firebase-D0G6py55.js",
    "revision": null
  }, {
    "url": "assets/pdf.worker.min-ocdtAcA3.js",
    "revision": null
  }, {
    "url": "assets/pdf-gh-BrLFn.js",
    "revision": null
  }, {
    "url": "assets/jspdf.plugin.autotable-CBbcTuFj.js",
    "revision": null
  }, {
    "url": "assets/jspdf.es.min-CRPbLAph.js",
    "revision": null
  }, {
    "url": "assets/index.esm-D75_XN2d.js",
    "revision": null
  }, {
    "url": "assets/index.es-DSI6THLs.js",
    "revision": null
  }, {
    "url": "assets/index-CF1SuDi8.js",
    "revision": null
  }, {
    "url": "assets/index-BPSxvULO.css",
    "revision": null
  }, {
    "url": "assets/html2canvas.esm-DXEQVQnt.js",
    "revision": null
  }, {
    "url": "assets/contexteEleveService-BSpSbghE.js",
    "revision": null
  }, {
    "url": "assets/bilanFamillePDF-Df9ySu51.js",
    "revision": null
  }, {
    "url": "assets/acorn-B-ROBIMU.js",
    "revision": null
  }, {
    "url": "manifest.json",
    "revision": "c1ff630b831149c4cd042ea5c1ace14a"
  }, {
    "url": "offline.html",
    "revision": "9e820a797a6c7f5cd34a106890bd0752"
  }, {
    "url": "icons/apple-touch-icon 2.png",
    "revision": "55983e67645a8f9a7ae8edc6fcf801f0"
  }, {
    "url": "icons/apple-touch-icon.png",
    "revision": "ff27018b65a0845fabdcbc016c2bb75b"
  }, {
    "url": "icons/favicon-16x16 2.png",
    "revision": "30cdd0bfba1e0c4066d0ead25307bb66"
  }, {
    "url": "icons/favicon-16x16.png",
    "revision": "8ae8074f864198a0a2f9db354b45d7f6"
  }, {
    "url": "icons/favicon-32x32 2.png",
    "revision": "eda44b419b666fdad568e657d2403839"
  }, {
    "url": "icons/favicon-32x32.png",
    "revision": "87e45ce2f92fc521dde8aee563f7a950"
  }, {
    "url": "icons/icon-128x128 2.png",
    "revision": "ab372e2d14a330fc8d9762af4b6e2a93"
  }, {
    "url": "icons/icon-128x128.png",
    "revision": "a3875c1cf2d5f57125a6be3f4e716117"
  }, {
    "url": "icons/icon-144x144 2.png",
    "revision": "70c0029c287638b73578da97c7010ca8"
  }, {
    "url": "icons/icon-144x144.png",
    "revision": "2624ec6a2ae723b569ddf48063b4d327"
  }, {
    "url": "icons/icon-152x152 2.png",
    "revision": "c87ec122fa62d79c983adc97e6cd2041"
  }, {
    "url": "icons/icon-152x152.png",
    "revision": "d7aec5565d0f515cc542bd1c25c381d3"
  }, {
    "url": "icons/icon-192x192 2.png",
    "revision": "d97875ece19755aed0da2e03e360114d"
  }, {
    "url": "icons/icon-192x192.png",
    "revision": "8abcff8736694df344fbc0397d15e2ab"
  }, {
    "url": "icons/icon-384x384 2.png",
    "revision": "cd0a912be884776ad4fbe49d276b138a"
  }, {
    "url": "icons/icon-384x384.png",
    "revision": "9183fae5bcd79459ff79f3efd1cb0d46"
  }, {
    "url": "icons/icon-512x512 2.png",
    "revision": "b713a329b13c3615ac7d8d692b26ae89"
  }, {
    "url": "icons/icon-512x512.png",
    "revision": "94a53e545a105c1787aa74cd73ef7de8"
  }, {
    "url": "icons/icon-72x72 2.png",
    "revision": "3f2b317c57770d64e86b785238424dac"
  }, {
    "url": "icons/icon-72x72.png",
    "revision": "b1c086c31c2a431069d843cc82ca6a06"
  }, {
    "url": "icons/icon-96x96 2.png",
    "revision": "d0521053300b27bac7c1407db3bf80a1"
  }, {
    "url": "icons/icon-96x96.png",
    "revision": "a4eabdf381ff88b8243a103a82b715f5"
  }, {
    "url": "icons/icon-maskable-192x192 2.png",
    "revision": "d6abf6657b2f9d6f017b3f9e16f184da"
  }, {
    "url": "icons/icon-maskable-192x192.png",
    "revision": "f41f303a4367382c8284e06f710b1f41"
  }, {
    "url": "icons/icon-maskable-512x512 2.png",
    "revision": "5a38e9ed85d1462ffdc606ed65ade567"
  }, {
    "url": "icons/icon-maskable-512x512.png",
    "revision": "96e087978d4c888bf3c5526c874789aa"
  }, {
    "url": "icons/shortcut-cours 2.png",
    "revision": "036f72fdc629a8c4b249dee583046d4a"
  }, {
    "url": "icons/shortcut-cours.png",
    "revision": "c958268d45cbcfc25e9c406c042187cb"
  }, {
    "url": "icons/shortcut-premium 2.png",
    "revision": "b09c6110f13b124731656faf4907ff86"
  }, {
    "url": "icons/shortcut-premium.png",
    "revision": "e1a2c58e4b4fd57c4a7120cd8283a1c7"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//, /^\/__(.*)/]
  }));
  workbox.registerRoute(/^https:\/\/fonts\.googleapis\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "google-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/fonts\.gstatic\.com\/.*/i, new workbox.CacheFirst({
    "cacheName": "gstatic-fonts-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 10,
      maxAgeSeconds: 31536000
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/.*\.railway\.app\/.*/i, new workbox.NetworkFirst({
    "cacheName": "railway-api-cache",
    "networkTimeoutSeconds": 10,
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 20,
      maxAgeSeconds: 86400
    }), new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    })]
  }), 'GET');
  workbox.registerRoute(/^https:\/\/api\.pedaclic\.sn\/.*/i, new workbox.NetworkOnly(), 'GET');
  workbox.registerRoute(/\.(?:png|jpg|jpeg|svg|gif|webp)$/i, new workbox.StaleWhileRevalidate({
    "cacheName": "images-cache",
    plugins: [new workbox.ExpirationPlugin({
      maxEntries: 60,
      maxAgeSeconds: 2592000
    })]
  }), 'GET');

}));
//# sourceMappingURL=sw.js.map
//# sourceMappingURL=sw.js.map
