import { h } from '../utils/dom.js';
export function render() {
  return h('div', { class: 'page page--narrow' }, h('div', { class: 'glass card empty' }, h('h3', { text: 'Page not found' }),
    h('p', { text: 'That page doesn’t exist.' }), h('a', { class: 'btn btn--primary', href: '#/', text: 'Back to home' })));
}
