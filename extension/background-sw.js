/**
 * Copyright (c) 2017-2022 Kenny Do and CAD Team (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/graphs/contributors)
 * Licensed under MIT (https://github.com/Cookie-AutoDelete/Cookie-AutoDelete/blob/3.X.X-Branch/LICENSE)
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 *
 * Cookie AutoDelete - Manifest V3 service worker entry point.
 *
 * Manifest V3 replaces the persistent background page (background.scripts,
 * which loaded several files in order) with a non-persistent service worker
 * that accepts only a single script (background.service_worker).  This file is
 * that single script.  It loads the shared globals first, then the bundled
 * background code, preserving the previous load order:
 *
 *   1. browserDetect.js        - global browserDetect()
 *   2. browser-polyfill.min.js - global `browser` (webextension-polyfill)
 *   3. redux-webext.js         - global ReduxWebExt
 *   4. common-background-popup-setting.bundle.js
 *   5. common-background.bundle.js
 *   6. background.bundle.js    - registers listeners and starts up
 */
importScripts(
  './global_files/browserDetect.js',
  './global_files/browser-polyfill.min.js',
  './global_files/redux-webext.js',
  './bundles/common-background-popup-setting.bundle.js',
  './bundles/common-background.bundle.js',
  './bundles/background.bundle.js'
);
