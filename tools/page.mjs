// Понарошечная страница для проверок: дерево узлов, холсты, анимации и слух MutationObserver — ровно столько, сколько нужно
// записи картинки и её показу (js/party/mirror.js и screen.js). Как всё выглядит, здесь не видно, для этого есть стенд
// tools/screens.html. Зато видно, одинаковы ли два дерева, и проверить это можно тысячу раз подряд.

const HTML = 'http://www.w3.org/1999/xhtml';
const watchers = new Set();

/**
 * Рассказать тем, кто следит за этим местом страницы. Как и в браузере, сразу они этого не узнают, а только когда закончится
 * нынешнее дело. И до тех пор видят, что происходит с узлом, который со страницы уже убрали.
 */
function tell(target, news) {
  watchers.forEach((one) => {
    let up = target;
    while (up && !one.roots.includes(up) && !one.ghosts.has(up)) up = up.parentNode;
    if (!up) return;
    (news.removedNodes || []).forEach((node) => one.ghosts.add(node));
    one.list.push(Object.assign({ target, removedNodes: [] }, news));
    if (one.list.length === 1) Promise.resolve().then(() => one.list.length && one.fn(one.takeRecords()));
  });
}

export class Node {
  constructor(page) {
    Object.assign(this, { page, parentNode: null, childNodes: [] });
  }

  get isConnected() {
    let up = this;
    while (up.parentNode) up = up.parentNode;
    return up === this.page.documentElement;
  }

  get lastChild() {
    return this.childNodes[this.childNodes.length - 1] || null;
  }

  insertBefore(node, next) {
    if (node.contains(this)) throw new Error('Узел нельзя положить внутрь самого себя');
    node.remove();
    this.childNodes.splice(next ? this.childNodes.indexOf(next) : this.childNodes.length, 0, node);
    node.parentNode = this;
    tell(this, { type: 'childList' });
  }

  append(...nodes) {
    nodes.forEach((node) => this.insertBefore(node, null));
  }

  remove() {
    const { parentNode: up } = this;
    if (!up) return;
    up.childNodes.splice(up.childNodes.indexOf(this), 1);
    tell(up, { type: 'childList', removedNodes: [this] });
    this.parentNode = null;
  }

  replaceChild(node, old) {
    this.insertBefore(node, old);
    old.remove();
  }

  contains(node) {
    return node === this || this.childNodes.some((one) => one.contains(node));
  }
}

class Text extends Node {
  nodeType = 3;
  words = '';

  get data() {
    return this.words;
  }

  set data(words) {
    this.words = String(words);
    tell(this, { type: 'characterData' });
  }
}

export class Element extends Node {
  nodeType = 1;
  traits = new Map();

  constructor(page, name, space = HTML) {
    super(page);
    Object.assign(this, { localName: name, namespaceURI: space });
    const node = this;
    this.style = {
      get cssText() {
        return node.getAttribute('style') || '';
      },
      set cssText(value) {
        node.setAttribute('style', value);
      },
      get transform() {
        return (/transform: ([^;]+)/.exec(this.cssText) || [])[1] || '';
      },
      set transform(value) {
        this.cssText = `${this.cssText.replace(/transform: [^;]*;?/, '')}transform: ${value};`;
      },
    };
    this.classList = { contains: (one) => this.className.split(' ').includes(one), add() {}, remove() {}, toggle() {} };
  }

  get attributes() {
    return Array.from(this.traits, ([name, value]) => ({ name, value }));
  }

  getAttribute(name) {
    return this.traits.has(name) ? this.traits.get(name) : null;
  }

  setAttribute(name, value) {
    this.traits.set(name, String(value));
    tell(this, { type: 'attributes', attributeName: name });
  }

  removeAttribute(name) {
    if (this.traits.delete(name)) tell(this, { type: 'attributes', attributeName: name });
  }

  /** Умеет ровно то, что встречается в mirror.js: тег, .класс, тег.класс:not(#номер). */
  matches(list) {
    return list.split(', ').some((one) => {
      const [, tag, , kind, , but] = one.match(/^([\w-]*)(\.([\w-]+))?(:not\(#([\w-]+)\))?$/);
      return (!tag || tag === this.localName) && (!kind || this.classList.contains(kind)) && this.id !== but;
    });
  }

  animate(frames, how) {
    const run = { frames, how, cancel: () => this.runs.delete(run) };
    (this.runs = this.runs || new Set()).add(run);
    return run;
  }

  addEventListener(what, fn) {
    this[`on${what}`] = fn;
  }

  cloneNode() {
    const copy = this.page.createElement(this.localName);
    this.traits.forEach((value, name) => copy.traits.set(name, value));
    return copy;
  }
}
['id', 'lang', 'className'].forEach((name) => Object.defineProperty(Element.prototype, name, {
  get() {
    return this.getAttribute(name === 'className' ? 'class' : name) || '';
  },
  set(value) {
    this.setAttribute(name === 'className' ? 'class' : name, value);
  },
}));

/** Плоский холст. Нарисованное — это просто список того, что делали пером; снимок с холста — тот же список. */
export class Pen {
  constructor(canvas) {
    Object.assign(this, { canvas, drawn: [], place: [1, 0, 0, 1, 0, 0], dash: [] });
  }
}
const STATE = ['strokeStyle', 'fillStyle', 'lineWidth', 'lineCap', 'lineJoin', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'globalCompositeOperation', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'lineDashOffset'];
const MOVES = ['beginPath', 'closePath', 'moveTo', 'lineTo', 'arc', 'arcTo', 'ellipse', 'rect', 'quadraticCurveTo', 'bezierCurveTo', 'fill', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'fillText', 'strokeText', 'save', 'restore', 'clip', 'translate', 'scale', 'rotate', 'transform', 'setTransform', 'setLineDash', 'putImageData'];
MOVES.forEach((name) => (Pen.prototype[name] = function (...args) {
  // Положение и пунктир — ещё не рисунок, а стёртый целиком холст чист.
  if (name === 'setTransform') this.place = args;
  else if (name === 'setLineDash') [this.dash] = args;
  else if (name === 'clearRect' && args[2] >= this.canvas.width && args[3] >= this.canvas.height) this.drawn = [];
  else this.drawn.push([name, ...args]);
}));
Object.assign(Pen.prototype, {
  getTransform() {
    const [a, b, c, d, e, f] = this.place;
    return { a, b, c, d, e, f };
  },
  getLineDash() {
    return this.dash;
  },
});
STATE.forEach((name) => Object.defineProperty(Pen.prototype, name, {
  configurable: true,
  get() {
    return this[`_${name}`] === undefined ? '' : this[`_${name}`];
  },
  set(value) {
    this[`_${name}`] = value;
  },
}));
/** Снимок кладут на чистый холст: с этого места рисунок — тот, что на снимке. */
Pen.prototype.drawImage = function (image, x, y, w) {
  this.drawn = image.drawn ? (w ? ['копия'] : image.drawn.slice()) : this.drawn.concat([['drawImage']]);
};
Pen.prototype.createRadialGradient = Pen.prototype.createLinearGradient = () => ({ addColorStop() {} });

export class Page {
  constructor() {
    this.documentElement = new Element(this, 'html');
    this.body = new Element(this, 'body');
    this.documentElement.append(this.body);
    this.visibilityState = 'visible';
    this.heard = {};
  }

  createElement(name) {
    const node = new Element(this, name);
    if (name === 'iframe') node.contentDocument = new Page();
    if (name !== 'canvas') return node;
    node.getContext = (kind) => (kind === '2d' ? (node.pen = node.pen || new Pen(node)) : null);
    ['width', 'height'].forEach((side) => Object.defineProperty(node, side, {
      get: () => Number(node.getAttribute(side) || 100),
      set(value) {
        node.setAttribute(side, value);
        if (node.pen) node.pen.drawn = [];
      },
    }));
    // Снимок сжимают в стороне от игры: он будет готов чуть позже, и всегда по-разному.
    node.toBlob = (done) => {
      const shot = JSON.stringify(node.pen ? node.pen.drawn : []);
      setTimeout(() => done({ shot }), 5 + Math.random() * 200);
    };
    return node;
  }

  createElementNS(space, name) {
    return new Element(this, name, space);
  }

  createTextNode(words) {
    const node = new Text(this);
    node.words = String(words);
    return node;
  }

  getElementById(id) {
    const find = (node) => (node.id === id ? node : node.childNodes.reduce((found, one) => found || find(one), null));
    return find(this.documentElement);
  }

  querySelectorAll() {
    return [];
  }

  addEventListener(what, fn) {
    this.heard[what] = fn;
  }
}

/** Поставить страницу на место настоящей: дальше её видят все модули. */
export function mount() {
  const page = new Page();
  Object.assign(globalThis, {
    document: page, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, Element, CanvasRenderingContext2D: Pen,
    window: Object.assign(globalThis, { addEventListener() {}, removeEventListener() {} }),
    matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ getPropertyValue: () => '#ffffff' }),
    requestAnimationFrame: (fn) => setTimeout(() => fn(performance.now()), 16),
    cancelAnimationFrame: (id) => clearTimeout(id),
    MutationObserver: class {
      constructor(fn) {
        Object.assign(this, { fn, roots: [], list: [], ghosts: new Set() });
        watchers.add(this);
      }

      observe(root) {
        this.roots.push(root);
      }

      takeRecords() {
        this.ghosts.clear();
        return this.list.splice(0);
      }

      disconnect() {
        this.roots = [];
      }
    },
    FileReader: class {
      readAsDataURL({ shot }) {
        this.result = `data:image/webp;base64,${Buffer.from(shot).toString('base64')}`;
        setTimeout(() => this.onload(), 1);
      }
    },
    Image: class {
      naturalWidth = 1;

      set src(url) {
        this.drawn = JSON.parse(Buffer.from(url.split(',')[1], 'base64').toString());
        setTimeout(() => this.onload(), 1);
      }
    },
  });
  return page;
}
