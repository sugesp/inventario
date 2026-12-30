import { HttpClientTestingModule } from '@angular/common/http/testing';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AuthSession } from './auth.model';
import { AuthService } from './auth.service';

describe('AuthService session expiration', () => {
  const storageKey = 'inventario.auth';
  let router: jasmine.SpyObj<Router>;
  let originalSession: string | null;

  beforeEach(() => {
    originalSession = localStorage.getItem(storageKey);
    router = jasmine.createSpyObj<Router>('Router', ['navigate']);
    TestBed.configureTestingModule({
      imports: [HttpClientTestingModule],
      providers: [{ provide: Router, useValue: router }],
    });
  });

  afterEach(() => {
    if (originalSession === null) {
      localStorage.removeItem(storageKey);
    } else {
      localStorage.setItem(storageKey, originalSession);
    }
  });

  function storeSession(token: string, duration: number): void {
    const session: AuthSession = {
      userId: 'usuario-1',
      token,
      expiresAt: new Date(Date.now() + duration).toISOString(),
      nome: 'Usuário',
      email: '',
      cpf: '',
      permissoes: ['Inventario'],
      status: 'ATIVO',
      mustChangePassword: false,
    };
    localStorage.setItem(storageKey, JSON.stringify(session));
  }

  it('ends an expired session and redirects without waiting for an API call', fakeAsync(() => {
    storeSession('token-original', 1000);
    const authService = TestBed.inject(AuthService);
    expect(authService.isAuthenticated).toBeTrue();

    tick(1000);

    expect(authService.session).toBeNull();
    expect(localStorage.getItem(storageKey)).toBeNull();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/auth']);
  }));

  it('uses the new session saved by another tab and reschedules expiration', fakeAsync(() => {
    storeSession('token-original', 1000);
    const authService = TestBed.inject(AuthService);

    storeSession('token-novo', 3000);
    window.dispatchEvent(new StorageEvent('storage', { key: storageKey, storageArea: localStorage }));
    tick(1000);

    expect(authService.token).toBe('token-novo');
    expect(authService.isAuthenticated).toBeTrue();
    expect(router.navigate).not.toHaveBeenCalled();

    tick(2000);

    expect(authService.session).toBeNull();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/auth']);
  }));
});
