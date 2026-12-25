// Память браузера: незаконченные партии, имена, комната приставки. Бывает закрыта,
// например в частном окне, — тогда просто ничего не запоминаем.

export const memory = {
  read(key) {
    try {
      return JSON.parse(localStorage.getItem(key));
    } catch (e) {
      return null;
    }
  },

  write(key, data) {
    try {
      if (data !== null) localStorage.setItem(key, JSON.stringify(data));
      else localStorage.removeItem(key);
    } catch (e) {
      // Не запомнилось — играть это не мешает.
    }
  },
};
