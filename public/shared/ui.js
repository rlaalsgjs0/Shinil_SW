import {esc} from '../view.js';
export function helpTip(message){
 const safe=esc(message);
 return `<span class="help-tip"><button type="button" class="help-tip-trigger" aria-label="안내: ${safe}"><svg viewBox="2 2 20 20" width="18" height="18" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/></svg></button><span class="help-tip-text" aria-hidden="true">${safe}</span></span>`;
}

export function pageActions(noticeMarkup){
 return `<div class="page-actions" role="group" aria-label="페이지 도구"><button type="button" class="ghost search-trigger" data-action="open-search" aria-label="검색" title="검색" aria-haspopup="dialog"><svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4.5 4.5"/></svg></button>${noticeMarkup}</div>`;
}
