import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { Window } from 'happy-dom';

const shared = readFileSync(new URL('../../src/calm.css', import.meta.url), 'utf8');
const assistant = readFileSync(new URL('../../src/components/assistantComposer.css', import.meta.url), 'utf8');

test('Assistant composers remain centered when app styles load before or after component styles', async () => {
  const window = new Window();
  try {
    for (const styles of [[shared, assistant], [assistant, shared]]) {
      window.document.head.innerHTML = '';
      for (const css of styles) {
        const style = window.document.createElement('style');
        style.textContent = css;
        window.document.head.appendChild(style);
      }
      for (const mobile of [false, true]) {
        for (const layout of ['chat-start-screen assistant-start-screen', 'chat-start-screen assistant-start-screen chat-voice-start-screen', 'chat-conversation-area']) {
          window.document.body.innerHTML = `<div class="App${mobile ? ' is-android' : ''}"><section class="Chat"><div class="${layout}"><div class="chat-active-composer assistant-composer-anchor"></div></div></section></div>`;
          const anchor = window.document.querySelector('.assistant-composer-anchor')!;
          const style = window.getComputedStyle(anchor);
          assert.equal(style.transform, 'none', 'A left reset must never retain a negative translation');
          assert.equal(style.left, '0px');
          assert.equal(style.right, '0px');
          assert.equal(style.marginLeft, 'auto', 'Both side margins center the composer inside its own content pane');
          assert.equal(style.marginRight, 'auto');
        }
      }
    }
  } finally { await window.happyDOM.close(); }
});
