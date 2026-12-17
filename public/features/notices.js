import {notificationTypes} from '../shared/notification-types.js';
import {esc,fmt} from '../view.js';

export function renderNoticeItem(n){
 return `<div class="list-item row between notice-item"><div class="notice-details"><div class="row notice-meta"><span class="pill">${esc(notificationTypes[n.type]||'기타')}</span>${n.read_at?'':'<span class="pill">미확인</span>'}</div><p class="notice-message">${esc(n.body)}</p><small class="muted notice-date">${fmt(n.created_at)}</small></div>${n.read_at?'':`<button class="small ghost" data-action="read-notice" data-id="${esc(n.id)}">읽음</button>`}</div>`;
}
