import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router } from '@angular/router';
import { BehaviorSubject, Observable, filter, fromEvent, tap } from 'rxjs';
import { environment } from '../../environments/environment';
import { PageParams, PagedResult } from '../shared/pagination.model';
import { AuthResponse, AuthSession, ChangePasswordPayload, LoginPayload, PreRegisterPayload, RegisterPayload, UserSummary } from './auth.model';
import { getUserPermissionLabel, UserPermission } from './permissions';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly storageKey = 'inventario.auth';
  private readonly baseUrl = `${environment.apiBaseUrl}/auth`;
  private readonly sessionSubject = new BehaviorSubject<AuthSession | null>(this.readSession());
  private expirationTimer?: number;

  readonly session$ = this.sessionSubject.asObservable();

  constructor(
    private readonly http: HttpClient,
    private readonly router: Router,
    destroyRef: DestroyRef
  ) {
    fromEvent<StorageEvent>(window, 'storage').pipe(
      filter((event) => event.storageArea === localStorage && (event.key === this.storageKey || event.key === null)),
      takeUntilDestroyed(destroyRef)
    ).subscribe(() => this.syncSession());

    fromEvent(window, 'focus').pipe(
      takeUntilDestroyed(destroyRef)
    ).subscribe(() => this.syncSession());

    destroyRef.onDestroy(() => window.clearTimeout(this.expirationTimer));
    this.scheduleExpiration();
  }

  get session(): AuthSession | null {
    return this.sessionSubject.value;
  }

  get token(): string | null {
    return this.session?.token ?? null;
  }

  get isAuthenticated(): boolean {
    if (!this.session) {
      return false;
    }

    return new Date(this.session.expiresAt).getTime() > Date.now();
  }

  get isAdmin(): boolean {
    return this.hasPermission('Administrador');
  }

  get isPainelTvOnly(): boolean {
    const permissoes = this.session?.permissoes ?? [];
    return permissoes.length === 1 && permissoes[0] === 'PainelTV';
  }

  get canManageInventario(): boolean {
    return this.isAdmin || this.hasPermission('Inventario');
  }

  get canAccessInventarioConsultas(): boolean {
    return this.canManageInventario || this.hasPermission('ControleInterno');
  }

  get canManageComissoes(): boolean {
    return this.isAdmin || this.hasPermission('Inventario');
  }

  get canAccessComissoesConsulta(): boolean {
    return this.canManageComissoes || this.hasPermission('ControleInterno');
  }

  get canAccessConsultaTombamento(): boolean {
    return this.isAdmin || this.hasPermission('ControleInterno');
  }

  get canManageLevantamentos(): boolean {
    return this.isAdmin || this.hasPermission('Levantamento');
  }

  get canAccessGtiTecnico(): boolean {
    return this.isAdmin || this.hasPermission('GTI.Tecnico');
  }

  get canAccessGtiGestor(): boolean {
    return this.isAdmin || this.hasPermission('GTI.Gestor');
  }

  get canAccessLaudos(): boolean {
    return this.canAccessGtiTecnico || this.canAccessGtiGestor;
  }

  get permissionLabels(): string[] {
    return (this.session?.permissoes ?? []).map((item) => getUserPermissionLabel(item));
  }

  hasPermission(permission: UserPermission): boolean {
    return this.session?.permissoes?.includes(permission) ?? false;
  }

  login(payload: LoginPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/login`, payload).pipe(
      tap((response) => this.persistSession(response))
    );
  }

  register(payload: RegisterPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/register`, payload);
  }

  preRegister(payload: PreRegisterPayload): Observable<UserSummary> {
    return this.http.post<UserSummary>(`${this.baseUrl}/pre-register`, payload);
  }

  updateUser(userId: string, payload: RegisterPayload): Observable<UserSummary> {
    return this.http.post<UserSummary>(`${this.baseUrl}/users/${userId}/update`, payload);
  }

  getUsers(): Observable<UserSummary[]> {
    return this.http.get<UserSummary[]>(`${this.baseUrl}/users`);
  }

  getPagedUsers(params: PageParams): Observable<PagedResult<UserSummary>> {
    const queryParams: Record<string, string | number> = {
      pageNumber: params.pageNumber,
      pageSize: params.pageSize,
      term: params.term,
    };

    if (params.status) {
      queryParams['status'] = params.status;
    }

    if (params.permissao) {
      queryParams['permissao'] = params.permissao;
    }

    return this.http.get<PagedResult<UserSummary>>(`${this.baseUrl}/users/paged`, {
      params: queryParams,
    });
  }

  getInventarioUsers(): Observable<Array<{ id: string; nome: string; cpf: string }>> {
    return this.http.get<Array<{ id: string; nome: string; cpf: string }>>(`${this.baseUrl}/users/inventario`);
  }

  getLevantamentoUsers(): Observable<Array<{ id: string; nome: string; cpf: string }>> {
    return this.http.get<Array<{ id: string; nome: string; cpf: string }>>(`${this.baseUrl}/users/levantamento`);
  }

  getPagedInventarioUsers(params: PageParams): Observable<PagedResult<{ id: string; nome: string; cpf: string }>> {
    return this.http.get<PagedResult<{ id: string; nome: string; cpf: string }>>(`${this.baseUrl}/users/inventario/paged`, {
      params: {
        pageNumber: params.pageNumber,
        pageSize: params.pageSize,
        term: params.term,
      },
    });
  }

  changePassword(payload: ChangePasswordPayload): Observable<AuthResponse> {
    return this.http.post<AuthResponse>(`${this.baseUrl}/change-password`, payload).pipe(
      tap((response) => this.persistSession(response))
    );
  }

  resetPassword(userId: string): Observable<void> {
    return this.http.post<void>(`${this.baseUrl}/users/${userId}/reset-password`, {});
  }

  logout(redirectToAuth = true): void {
    localStorage.removeItem(this.storageKey);
    this.sessionSubject.next(null);
    this.scheduleExpiration();
    if (redirectToAuth) {
      this.router.navigate(['/auth']);
    }
  }

  private persistSession(response: AuthResponse): void {
    localStorage.setItem(this.storageKey, JSON.stringify(response));
    this.sessionSubject.next(response);
    this.scheduleExpiration();
  }

  private scheduleExpiration(): void {
    window.clearTimeout(this.expirationTimer);
    if (!this.session) {
      return;
    }

    const remaining = new Date(this.session.expiresAt).getTime() - Date.now();
    // O navegador limita o atraso máximo de um temporizador a um inteiro de 32 bits.
    this.expirationTimer = window.setTimeout(() => this.syncSession(), Math.min(remaining, 2_147_483_647));
  }

  private syncSession(): void {
    const current = this.session;
    if (!current) {
      return;
    }

    const stored = this.readSession();
    if (!stored) {
      this.logout();
      return;
    }

    if (stored.token !== current.token) {
      const sameAccess = stored.userId === current.userId
        && stored.mustChangePassword === current.mustChangePassword
        && stored.permissoes.length === current.permissoes.length
        && stored.permissoes.every((permission) => current.permissoes.includes(permission));

      if (!sameAccess) {
        // Reexecuta os guards e descarta os dados da conta anterior.
        window.location.reload();
        return;
      }

      this.sessionSubject.next(stored);
    }

    this.scheduleExpiration();
  }

  private readSession(): AuthSession | null {
    const raw = localStorage.getItem(this.storageKey);
    if (!raw) {
      return null;
    }

    try {
      const session = JSON.parse(raw) as AuthSession;
      if (!(new Date(session.expiresAt).getTime() > Date.now())) {
        localStorage.removeItem(this.storageKey);
        return null;
      }

      return session;
    } catch {
      localStorage.removeItem(this.storageKey);
      return null;
    }
  }
}
