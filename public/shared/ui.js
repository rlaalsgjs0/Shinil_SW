import {esc} from '../view.js';
export function helpTip(message){const safe=esc(message);return `<span class="help-tip" tabindex="0" aria-label="${safe}">ⓘ<span class="help-tip-text" aria-hidden="true">${safe}</span></span>`;}
