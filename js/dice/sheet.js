// Лист готовых картинок. Кубики и фишки рисуются на нём, каждый в своей клетке, и остаются
// там: пока вещь лежит, её картинку только переносят на экран.
//
// Рисуется она по нескольку раз со сдвигом меньше точки экрана, и снимки складываются: так
// выходят и гладкие края, и смаз в полёте.

const MOVING = 4, MOST = 6; // столько снимков у вещи, пока она движется…
export const RESTING = 16; // …а столько — у лежащей: у неё гладкие края
const TOUCHES = 1; // лежащих вещей за кадр, которым наводим гладкие края
const SPECK = 12; // точек: про такую мелочь видеокарту не спрашиваем, см. whole()

const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]);

function drop(gl, { texture, frame, depth }) {
  gl.deleteTexture(texture);
  gl.deleteFramebuffer(frame);
  if (depth) gl.deleteRenderbuffer(depth);
}

/** Картинка в видеопамяти, на которой можно рисовать; solid — и помнить, что ближе к камере. */
export function paper(gl, old, width, height, format, solid = false) {
  if (old) drop(gl, old);
  const texture = gl.createTexture(), frame = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
  [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T].forEach((side) => gl.texParameteri(gl.TEXTURE_2D, side, gl.CLAMP_TO_EDGE));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  let depth = null;
  if (solid) {
    depth = gl.createRenderbuffer();
    gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
  }
  // Видеопамяти не хватило — видеокарта промолчит, и с экрана пропадут сами вещи, а тени останутся. Лучше рисовать проще.
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('Не хватило видеопамяти');
  return { texture, frame, depth, width, height };
}

/** solid — среди вещей есть такие, что закрывают сами себя: фишки. */
export function createSheet(stage, solid) {
  let sheet = null; // сторона клетки, сколько их в ряду и всего
  let cells = []; // что в какой клетке
  let turn = 0; // про чью картинку спросим следующей, см. whole()
  let asked = null; // о чём уже спросили видеокарту: { sync, buffer, size }
  let empty = 0, enough = 1; // сколько пустых ответов подряд и сколько их нужно, чтобы поверить: если перерисовать не помогло, верим всё реже

  /** Лист, на котором хватит места всем. */
  function unfold(list) {
    const { gl } = stage;
    const side = Math.max(...list.map(({ w, h }) => Math.max(w, h)));
    if (sheet && side <= sheet.side && list.length <= sheet.total) return;
    const total = list.length > 1 ? Math.max(list.length, 6) : 1, row = Math.ceil(Math.sqrt(total * 1.4));
    const most = Math.floor(gl.getParameter(gl.MAX_TEXTURE_SIZE) / row);
    const room = Math.min(Math.max(Math.ceil((side * 1.25) / 16) * 16, sheet ? sheet.side : 0), most);
    sheet = Object.assign(paper(gl, sheet, room * row, room * Math.ceil(total / row), gl.RGBA8, solid), { side: room, row, total });
    gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
    gl.clear(gl.COLOR_BUFFER_BIT);
    cells = Array.from({ length: total }, () => null);
  }

  return {
    /** Видеопамять пропала вместе с листом. */
    forget: () => (sheet = asked = null),

    /** Лист больше не нужен. */
    close() {
      if (sheet) drop(stage.gl, sheet);
      sheet = asked = null;
    },

    /**
     * Нарисовать на листе всех, кто изменился. list — вещи: { key — кто это, now — от чего
     * зависит картинка, x, y, w, h — какой участок экрана она займёт, rush — на сколько точек
     * сдвинулась за кадр, draw(снимков, сторона клетки) }. Возвращает true, если нужен ещё один кадр: лежащим наводить края
     * или на листе только что рисовали. Последним кадром всегда только переносим готовое: он и останется на экране, и если
     * видеокарта перенесла картинку раньше, чем дорисовала, вещь пропала бы, а тень осталась.
     */
    paint(list) {
      if (!list.length) return false;
      unfold(list);
      const { gl } = stage;
      const keys = list.map(({ key }) => key);
      const todo = [];
      let rough = [];
      for (const one of list) {
        let k = cells.findIndex((cell) => cell && cell.key === one.key);
        if (k < 0) k = cells.findIndex((cell) => !cell || !keys.includes(cell.key));
        const old = cells[k];
        one.cell = k;
        if (old && old.key === one.key && same(old.now, one.now)) {
          one.copies = old.copies;
          if (old.copies < RESTING) rough.push(one);
        } else {
          one.copies = Math.min(MOST, Math.max(MOVING, Math.ceil(one.rush / 6)));
          todo.push(one);
        }
        cells[k] = one;
      }
      rough.slice(0, todo.length ? 0 : TOUCHES).forEach((one) => {
        one.copies = RESTING;
        todo.push(one);
      });
      if (!todo.length) return false;

      const { side, row } = sheet;
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.enable(gl.CULL_FACE);
      gl.enable(gl.SCISSOR_TEST);
      for (const { cell, copies, draw } of todo) {
        const left = (cell % row) * side, low = Math.floor(cell / row) * side;
        gl.viewport(left, low, side, side);
        gl.scissor(left, low, side, side);
        gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
        draw(copies, side);
      }
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.CULL_FACE);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return true;
    },

    /**
     * На месте ли картинки. Телевизор, которому тесно в видеопамяти, стирает их молча, и без этого вопроса вещи пропали бы с экрана,
     * а тени, которые считаются в каждом кадре, остались. Видеокарта отвечает не сразу, и ждать её посреди кадра нельзя: спрашиваем
     * про полоску через середину одной вещи, а ответ узнаём в следующий раз. Вернёт false, если полоска пуста.
     */
    whole() {
      if (!sheet) return true;
      const { gl } = stage, { side, row } = sheet;
      if (asked) {
        const { sync, buffer, size } = asked, line = new Uint8Array(size);
        if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return true; // ещё думает
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
        gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, line);
        gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
        gl.deleteBuffer(buffer);
        gl.deleteSync(sync);
        asked = null;
        if (line.some(Boolean)) [empty, enough] = [0, 1];
        else if (++empty >= enough) {
          [empty, enough] = [0, Math.min(enough * 2, 64)];
          return false;
        }
      }
      const lying = cells.filter((one) => one && one.copies === RESTING && one.w > SPECK);
      if (!lying.length) return true;
      const { cell, w, h } = lying[turn++ % lying.length], wide = Math.min(w, side), buffer = gl.createBuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, sheet.frame);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, wide * 4, gl.STREAM_READ);
      gl.readPixels((cell % row) * side, Math.floor(cell / row) * side + (Math.min(h, side) >> 1), wide, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      asked = { sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), buffer, size: wide * 4 };
      gl.flush();
      return true;
    },

    /** Перенести готовые картинки на экран. */
    stamp(list) {
      if (!list.length) return;
      const { gl } = stage, at = stage.use('stamp'), { side, row } = sheet;
      gl.bindTexture(gl.TEXTURE_2D, sheet.texture);
      for (const { x, y, w, h, cell } of list) {
        gl.uniform2i(at.uFrom, (cell % row) * side - x, Math.floor(cell / row) * side - y);
        gl.uniform4f(at.uRect, x, y, x + Math.min(w, side), y + Math.min(h, side));
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },
  };
}
