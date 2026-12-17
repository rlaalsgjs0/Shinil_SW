import {esc} from '../view.js';
export function helpTip(message){
 const safe=esc(message);
 return `<span class="help-tip"><button type="button" class="help-tip-trigger" aria-label="안내: ${safe}"><svg viewBox="2 2 20 20" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button><span class="help-tip-text" aria-hidden="true">${safe}</span></span>`;
}
