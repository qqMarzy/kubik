// Айфон, если его встряхнуть, предлагает отменить последний ввод текста, и окно с этим
// вопросом закрывает игру. Запретить его сайт не может, но если отменять нечего, то и окна
// нет. А память о вводе браузер стирает, когда со страницы убирают любой вложенный фрейм.

let typed = false; // с прошлого раза что-то печатали

/** Забыть всё, что напечатано: сами надписи остаются. */
export function forgetTyping() {
  if (!typed) return;
  typed = false;
  const frame = document.createElement('iframe');
  frame.hidden = true;
  document.body.append(frame);
  frame.remove();
}

document.addEventListener('input', () => (typed = true), true);
document.addEventListener('focusout', () => setTimeout(forgetTyping, 0));
