// 模擬瀏覽器 localStorage 與 window 環境
let storage = {};

const mockLocalStorage = {
  getItem(key) {
    return Object.prototype.hasOwnProperty.call(storage, key) ? storage[key] : null;
  },
  setItem(key, value) {
    storage[key] = String(value);
  },
  removeItem(key) {
    delete storage[key];
  },
  clear() {
    storage = {};
  },
  key(index) {
    const keys = Object.keys(storage);
    return keys[index] || null;
  },
  get length() {
    return Object.keys(storage).length;
  },
};

if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = mockLocalStorage;
}

if (typeof globalThis.window === 'undefined') {
  globalThis.window = {
    localStorage: mockLocalStorage,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost' },
    google: undefined,
  };
}

