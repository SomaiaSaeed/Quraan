import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Observable, Subject } from 'rxjs';

/** localStorage key the mushaf reads on start-up to open a given page */
export const PENDING_NAV_PAGE_KEY = 'pendingNavPage';

/**
 * Opens a mushaf page from anywhere in the app (search results, fehres, sajadat…).
 *
 * When the mushaf is not on screen the page is left in localStorage and the app
 * routes to /home, where the mushaf picks it up as it starts. When the mushaf is
 * already showing, routing to /home does nothing, so the request is passed to it
 * directly instead.
 */
@Injectable({ providedIn: 'root' })
export class PageNavService {
  private readonly _requests = new Subject<number>();
  readonly requests$: Observable<number> = this._requests.asObservable();

  constructor(private _router: Router) {}

  goToPage(page: number | string): void {
    const n = Number(page);
    if (!n) return;

    if (this._isOnMushaf()) {
      this._requests.next(n);
      return;
    }
    localStorage.setItem(PENDING_NAV_PAGE_KEY, String(n));
    this._router.navigateByUrl('/home');
  }

  private _isOnMushaf(): boolean {
    const path = this._router.url.split(/[?#]/)[0];
    return path === '/home' || path === '/';
  }
}
