import { Component, OnDestroy, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, catchError, debounceTime, distinctUntilChanged, firstValueFrom, forkJoin, map, of, takeUntil } from 'rxjs';
import { jsPDF } from 'jspdf';
import { autoTable } from 'jspdf-autotable';
import { ToastrService } from 'ngx-toastr';
import { environment } from '../../../environments/environment';
import { AuthService } from '../../auth/auth.service';
import { UserSummary } from '../../auth/auth.model';
import { Comissao, ComissaoEstatisticas, ComissaoPayload } from '../../contracts/comissao.model';
import { ComissaoService } from '../../contracts/comissao.service';
import { InconsistenciaInventario, ItemInventariado, ItemInventariadoMovimentacaoLocal, ItemInventarioFoto } from '../../contracts/item-inventariado.model';
import { ItemInventariadoService } from '../../contracts/item-inventariado.service';
import { Local } from '../../contracts/local.model';
import { LocalService } from '../../contracts/local.service';
import { PageParams } from '../../shared/pagination.model';
import { SearchableSelectOption } from '../shared/searchable-select/searchable-select.component';

type ComissaoTab = 'resumo' | 'estatisticas' | 'membros' | 'locais' | 'laudos' | 'inconsistencias' | 'sem-tombamento-eestado' | 'sem-tombamento' | 'excluidos' | 'correcoes-local';
type RelatorioItensSemTombamentoTipo = 'eestado' | 'nenhum';
type RelatorioComissaoTipo = 'geral' | 'local';
type RelatorioFormato = 'pdf' | 'csv';
type RelatorioEEstadoFiltro = 'todos' | 'lancado' | 'nao-lancado' | 'impedido';
type RelatorioAlvo = 'comissao' | 'inconsistencias' | RelatorioItensSemTombamentoTipo;
type ComissaoListType = 'inconsistencias' | 'sem-tombamento-eestado' | 'sem-tombamento' | 'excluidos' | 'correcoes-local';

interface LocalMapTile {
  url: string;
  left: number;
  top: number;
}

interface AddressSearchResult {
  display_name: string;
  lat: string;
  lon: string;
}

@Component({
  selector: 'app-comissoes',
  templateUrl: './comissoes.component.html',
  styleUrl: './comissoes.component.scss',
})
export class ComissoesComponent implements OnInit, OnDestroy {
  comissoes: Comissao[] = [];
  usuariosInventario: UserSummary[] = [];
  locais: Local[] = [];
  locaisDaComissaoEmEdicao: Local[] = [];
  selectedMembers: UserSummary[] = [];
  comissaoEmEdicao: Comissao | null = null;
  loading = false;
  loadingUsuarios = false;
  loadingLocais = false;
  loadingComissao = false;
  loadingInconsistencias = false;
  loadingItensInventariados = false;
  loadingItensExcluidos = false;
  loadingMovimentacoesLocal = false;
  saving = false;
  savingMembers = false;
  showLaudoMembersModal = false;
  savingLaudoMembers = false;
  laudoMemberTerm = '';
  laudoMemberIds: string[] = [];
  savingLocal = false;
  readonly changingLocalBlockIds = new Set<string>();
  showModal = false;
  showAddMemberModal = false;
  showLocalModal = false;
  showRelatorioModal = false;
  editingId: string | null = null;
  editingLocalId: string | null = null;
  activeTab: ComissaoTab = 'resumo';
  estatisticas: ComissaoEstatisticas | null = null;
  loadingEstatisticas = false;
  erroEstatisticas = false;
  itensInventariados: ItemInventariado[] = [];
  itensExcluidos: ItemInventariado[] = [];
  movimentacoesLocal: ItemInventariadoMovimentacaoLocal[] = [];
  inconsistenciasInventario: InconsistenciaInventario[] = [];
  selectedItemDetalhes: ItemInventariado | null = null;
  selectedItemFotos: ItemInventariado | null = null;
  selectedFoto: ItemInventarioFoto | null = null;
  loadingFotos = false;
  generatingInconsistenciasPdf = false;
  generatingItensSemTombamentoPdf: RelatorioItensSemTombamentoTipo | null = null;
  fotoObjectUrls: Record<string, string> = {};
  relatorioTipo: RelatorioComissaoTipo = 'geral';
  relatorioFormato: RelatorioFormato = 'pdf';
  relatorioAlvo: RelatorioAlvo = 'comissao';
  relatorioEEstadoFiltro: RelatorioEEstadoFiltro = 'todos';
  relatorioLocalId = '';
  memberTerm = '';
  memberPageNumber = 1;
  readonly memberPageSize = 10;
  readonly sectionPageSize = 10;
  inconsistenciasPageNumber = 1;
  semTombamentoEEstadoPageNumber = 1;
  semTombamentoPageNumber = 1;
  excluidosPageNumber = 1;
  correcoesLocalPageNumber = 1;
  memberTotalCount = 0;
  memberTotalPages = 0;
  memberOptions: Array<{ id: string; nome: string; cpf: string }> = [];
  loadingMemberOptions = false;
  localListTerm = '';
  readonly collapsedLocalIds = new Set<string>();
  localMemberTerm = '';
  localAddressTerm = '';
  localAddressResults: AddressSearchResult[] = [];
  searchingAddress = false;
  localMapTiles: LocalMapTile[] = [];
  localMapZoom = 17;
  localMapCenterLatitude = -8.76077;
  localMapCenterLongitude = -63.89990;
  localMapWidth = 640;
  localMapHeight = 360;
  private localMapDragStart: {
    pointerId: number;
    clientX: number;
    clientY: number;
    centerX: number;
    centerY: number;
    moved: boolean;
  } | null = null;
  private readonly memberSearchChanged$ = new Subject<string>();
  private readonly destroy$ = new Subject<void>();
  private collapsedLocalsInitializedForCommissionId: string | null = null;

  form: ComissaoPayload = this.createEmptyForm();
  localForm = {
    nome: '',
    localSuperiorId: null as string | null,
    latitude: null as number | null,
    longitude: null as number | null,
    membroUsuarioIds: [] as string[],
  };

  constructor(
    private readonly comissaoService: ComissaoService,
    readonly authService: AuthService,
    private readonly itemInventariadoService: ItemInventariadoService,
    private readonly localService: LocalService,
    private readonly toastr: ToastrService,
    private readonly route: ActivatedRoute,
    private readonly router: Router
  ) {}

  ngOnInit(): void {
    this.memberSearchChanged$
      .pipe(
        debounceTime(environment.searchDebounceTimeMs),
        distinctUntilChanged(),
        takeUntil(this.destroy$)
      )
      .subscribe(() => {
        this.memberPageNumber = 1;
        this.loadMemberOptions();
      });

    this.loadUsuarios();
    this.loadLocais();
    this.route.paramMap
      .pipe(takeUntil(this.destroy$))
      .subscribe((params) => {
        const id = params.get('id');
        if (id) {
          this.activeTab = this.route.snapshot.queryParamMap.get('tab') === 'laudos' ? 'laudos' : 'resumo';
          this.loadComissao(id);
          return;
        }

        this.comissaoEmEdicao = null;
        this.editingId = null;
        this.selectedMembers = [];
        this.syncComissaoCollections();
        this.activeTab = 'resumo';
        this.loadComissoes();
      });
  }

  ngOnDestroy(): void {
    this.releaseFotoObjectUrls();
    this.destroy$.next();
    this.destroy$.complete();
    this.memberSearchChanged$.complete();
  }

  get activeComissao(): Comissao | null {
    return this.comissoes.find((item) => item.status === 'Ativa') ?? null;
  }

  get isEditPage(): boolean {
    return !!this.editingId;
  }

  get canManageCurrentComissao(): boolean {
    if (!this.editingId) {
      return this.authService.isAdmin;
    }

    const comissao = this.comissaoEmEdicao ?? this.comissoes.find((item) => item.id === this.editingId);
    return !!comissao && this.canEdit(comissao);
  }

  get canEditCurrentComissaoBasics(): boolean {
    return this.authService.isAdmin;
  }

  get podeEmitirLaudo(): boolean {
    return this.comissaoEmEdicao?.membros.some((membro) =>
      membro.usuarioId === this.authService.session?.userId && membro.podeEmitirLaudo
    ) ?? false;
  }

  get laudoMembros() {
    return this.comissaoEmEdicao?.membros.filter((membro) => membro.podeEmitirLaudo) ?? [];
  }

  get filteredLaudoMembers(): UserSummary[] {
    const term = this.laudoMemberTerm.trim().toLowerCase();
    return this.selectedMembers.filter((membro) =>
      membro.nome.toLowerCase().includes(term) || membro.cpf.includes(term)
    );
  }

  openLaudoMembersModal(): void {
    this.laudoMemberIds = this.laudoMembros.map((membro) => membro.usuarioId);
    this.laudoMemberTerm = '';
    this.showLaudoMembersModal = true;
  }

  toggleLaudoMember(usuarioId: string, checked: boolean): void {
    this.laudoMemberIds = checked
      ? [...new Set([...this.laudoMemberIds, usuarioId])]
      : this.laudoMemberIds.filter((id) => id !== usuarioId);
  }

  saveLaudoMembers(): void {
    if (!this.editingId || !this.canManageCurrentComissao || this.savingLaudoMembers) return;
    this.savingLaudoMembers = true;
    this.comissaoService.updateLaudoMembros(this.editingId, this.laudoMemberIds).subscribe({
      next: (comissao) => {
        this.comissaoEmEdicao = comissao;
        this.savingLaudoMembers = false;
        this.showLaudoMembersModal = false;
        this.toastr.success('Membros autorizados a emitir laudos atualizados.');
      },
      error: (error) => {
        this.savingLaudoMembers = false;
        this.toastr.error(error?.error?.message ?? 'Não foi possível salvar os membros dos laudos.');
      },
    });
  }

  removeLaudoMember(usuarioId: string): void {
    if (!this.canManageCurrentComissao || this.savingLaudoMembers) return;
    this.laudoMemberIds = this.laudoMembros
      .filter((membro) => membro.usuarioId !== usuarioId)
      .map((membro) => membro.usuarioId);
    this.saveLaudoMembers();
  }

  get percentualProgressoVisual(): number {
    return Math.min(100, Math.max(0, this.comissaoEmEdicao?.percentualProgresso ?? 0));
  }

  get quantidadeItensLancadosEEstado(): number {
    return this.comissaoEmEdicao?.quantidadeItensLocalizadosLancados ?? 0;
  }

  get quantidadeItensImpedidosEEstado(): number {
    return this.comissaoEmEdicao?.quantidadeItensLocalizadosImpedidos ?? 0;
  }

  get quantidadeItensTratadosEEstado(): number {
    return this.quantidadeItensLancadosEEstado + this.quantidadeItensImpedidosEEstado;
  }

  percentualDosItensLocalizados(quantidade: number): number {
    const localizados = this.comissaoEmEdicao?.quantidadeItensLocalizados ?? 0;
    return localizados > 0 ? quantidade / localizados * 100 : 0;
  }

  loadComissoes(): void {
    if (this.isEditPage) {
      return;
    }

    this.loading = true;
    this.comissaoService.getAll().subscribe({
      next: (data) => {
        this.comissoes = [...data].sort((a, b) => b.ano - a.ano);
        this.loading = false;
      },
      error: () => {
        this.loading = false;
        this.toastr.error('Não foi possível carregar as comissões.');
      },
    });
  }

  loadUsuarios(): void {
    this.loadingUsuarios = true;
    this.authService.getInventarioUsers().subscribe({
      next: (data) => {
        this.usuariosInventario = data
          .map((item) => ({
            ...item,
            email: '',
            status: 'Ativo',
            mustChangePassword: false,
            permissoes: ['Inventario'],
          }))
          .sort((a, b) => a.nome.localeCompare(b.nome));
        this.loadingUsuarios = false;
      },
      error: () => {
        this.loadingUsuarios = false;
        this.toastr.error('Não foi possível carregar os usuários disponíveis para a comissão.');
      },
    });
  }

  loadLocais(): void {
    this.loadingLocais = true;
    this.localService.getAll().subscribe({
      next: (data) => {
        this.locais = data;
        this.syncComissaoCollections();
        this.loadingLocais = false;
      },
      error: () => {
        this.loadingLocais = false;
        this.toastr.error('Não foi possível carregar os locais disponíveis para a comissão.');
      },
    });
  }

  openCreateModal(): void {
    this.editingId = null;
    this.activeTab = 'resumo';
    this.selectedMembers = [];
    this.syncComissaoCollections();
    this.form = this.createEmptyForm();
    this.showModal = true;
  }

  edit(item: Comissao): void {
    if (!this.canEdit(item)) {
      this.toastr.error('Você só pode editar a comissão da qual é presidente.');
      return;
    }

    this.router.navigate(['/comissoes', item.id]);
  }

  view(item: Comissao): void {
    if (!this.canView(item)) {
      return;
    }

    this.router.navigate(['/comissoes', item.id]);
  }

  closeModal(): void {
    this.showModal = false;
    this.showAddMemberModal = false;
    this.showLocalModal = false;
    this.editingId = null;
    this.editingLocalId = null;
    this.activeTab = 'resumo';
    this.saving = false;
    this.savingLocal = false;
    this.localForm = this.createEmptyLocalForm();
    this.localAddressTerm = '';
    this.localAddressResults = [];
    this.selectedMembers = [];
    this.syncComissaoCollections();
    this.form = this.createEmptyForm();
  }

  submit(): void {
    if (!Number.isInteger(Number(this.form.quantidadeItensEsperados)) || Number(this.form.quantidadeItensEsperados) < 0) {
      this.toastr.warning('Informe uma quantidade inteira não negativa para os itens esperados.');
      return;
    }

    const payload: ComissaoPayload = {
      ano: this.canEditCurrentComissaoBasics ? Number(this.form.ano) : this.comissaoEmEdicao?.ano ?? Number(this.form.ano),
      quantidadeItensEsperados: Number(this.form.quantidadeItensEsperados),
      status: this.canEditCurrentComissaoBasics ? this.form.status : this.comissaoEmEdicao?.status ?? this.form.status,
      presidenteId: this.canEditCurrentComissaoBasics ? this.form.presidenteId : this.comissaoEmEdicao?.presidenteId ?? this.form.presidenteId,
      membros: this.form.membros.reduce<Array<{ usuarioId: string }>>((acc, item) => {
        if (!item.usuarioId || acc.some((current) => current.usuarioId === item.usuarioId)) {
          return acc;
        }

        acc.push({
          usuarioId: item.usuarioId,
        });
        return acc;
      }, []),
    };

    this.saving = true;
    const request = this.editingId
      ? this.comissaoService.update(this.editingId, payload)
      : this.comissaoService.create({
        ...payload,
        status: 'Inativa',
        membros: [],
      });

    request.subscribe({
      next: () => {
        this.saving = false;
        this.toastr.success(this.editingId ? 'Comissão atualizada com sucesso.' : 'Comissão cadastrada com sucesso.');
        const createdNew = !this.editingId;
        if (this.editingId) {
          this.loadComissao(this.editingId, false);
          return;
        }

        this.closeModal();
        this.loadComissoes();
        if (createdNew) {
          this.toastr.info('Agora você já pode editar a comissão para cadastrar membros e locais.');
        }
      },
      error: (error) => {
        this.saving = false;
        this.toastr.error(error?.error?.message ?? 'Não foi possível salvar a comissão.');
      },
    });
  }

  toggleMember(usuarioId: string, checked: boolean): void {
    if (checked) {
      if (!this.form.membros.some((item) => item.usuarioId === usuarioId)) {
        this.form.membros = [...this.form.membros, { usuarioId }];
      }
      return;
    }

    this.form.membros = this.form.membros.filter((item) => item.usuarioId !== usuarioId);
    this.localForm.membroUsuarioIds = this.localForm.membroUsuarioIds.filter((id) => id !== usuarioId);
  }

  openAddMemberModal(): void {
    this.showAddMemberModal = true;
    this.memberTerm = '';
    this.memberPageNumber = 1;
    this.loadMemberOptions();
  }

  closeAddMemberModal(): void {
    this.showAddMemberModal = false;
  }

  addMemberFromModal(usuario: { id: string; nome: string; cpf: string }): void {
    if (this.isMemberSelected(usuario.id)) {
      return;
    }

    const nextMembers = [...this.form.membros, { usuarioId: usuario.id }];
    if (!this.editingId) {
      this.form.membros = nextMembers;
      this.syncSelectedMembers();
      return;
    }

    this.updateComissaoMembers(nextMembers, () => {
      if (this.comissaoEmEdicao && !this.comissaoEmEdicao.membros.some((item) => item.usuarioId === usuario.id)) {
        this.comissaoEmEdicao = {
          ...this.comissaoEmEdicao,
          membros: [...this.comissaoEmEdicao.membros, {
            usuarioId: usuario.id,
            podeEmitirLaudo: false,
            nome: usuario.nome,
            cpf: usuario.cpf,
          }],
        };
      }

      this.toastr.success('Membro adicionado com sucesso.');
      this.syncSelectedMembers();
    });
  }

  isMemberSelected(usuarioId: string): boolean {
    return this.form.membros.some((item) => item.usuarioId === usuarioId);
  }

  removeMember(usuarioId: string): void {
    const nextMembers = this.form.membros.filter((item) => item.usuarioId !== usuarioId);
    if (!this.editingId) {
      this.form.membros = nextMembers;
      this.localForm.membroUsuarioIds = this.localForm.membroUsuarioIds.filter((id) => id !== usuarioId);
      this.syncSelectedMembers();
      return;
    }

    this.updateComissaoMembers(nextMembers, () => {
      this.localForm.membroUsuarioIds = this.localForm.membroUsuarioIds.filter((id) => id !== usuarioId);
      if (this.comissaoEmEdicao) {
        this.comissaoEmEdicao = {
          ...this.comissaoEmEdicao,
          membros: this.comissaoEmEdicao.membros.filter((item) => item.usuarioId !== usuarioId),
        };
      }

      this.toastr.success('Membro removido com sucesso.');
      this.syncSelectedMembers();
    });
  }

  startLocalCreate(): void {
    this.editingLocalId = null;
    this.localMemberTerm = '';
    this.localForm = {
      nome: '',
      localSuperiorId: null,
      latitude: null,
      longitude: null,
      membroUsuarioIds: [],
    };
    this.localAddressTerm = '';
    this.localAddressResults = [];
    this.centerLocalMap(this.localMapCenterLatitude, this.localMapCenterLongitude);
    this.showLocalModal = true;
  }

  startLocalEdit(item: Local): void {
    this.editingLocalId = item.id;
    this.localMemberTerm = '';
    this.localForm = {
      nome: item.nome,
      localSuperiorId: item.localSuperiorId ?? null,
      latitude: item.latitude ?? null,
      longitude: item.longitude ?? null,
      membroUsuarioIds: item.membros.map((membro) => membro.usuarioId),
    };
    this.localAddressTerm = '';
    this.localAddressResults = [];
    this.centerLocalMap(item.latitude ?? this.localMapCenterLatitude, item.longitude ?? this.localMapCenterLongitude);
    this.showLocalModal = true;
  }

  cancelLocalEdit(): void {
    this.editingLocalId = null;
    this.showLocalModal = false;
    this.localMemberTerm = '';
    this.localAddressTerm = '';
    this.localAddressResults = [];
    this.localForm = this.createEmptyLocalForm();
  }

  submitLocal(): void {
    if (!this.editingId) {
      this.toastr.info('Salve a comissão primeiro para liberar o cadastro de locais.');
      return;
    }

    if (!this.canManageCurrentComissao) {
      this.toastr.error('Você não pode gerenciar locais desta comissão.');
      return;
    }

    const nome = this.localForm.nome.trim();
    if (!nome) {
      this.toastr.warning('Informe o nome do local.');
      return;
    }

    this.savingLocal = true;
    const payload = {
      nome,
      comissaoId: this.editingId,
      localSuperiorId: this.localForm.localSuperiorId,
      latitude: this.localForm.latitude,
      longitude: this.localForm.longitude,
      membroUsuarioIds: [...new Set(this.localForm.membroUsuarioIds)],
    };

    const request = this.editingLocalId
      ? this.localService.update(this.editingLocalId, payload)
      : this.localService.create(payload);

    request.subscribe({
      next: () => {
        this.savingLocal = false;
        this.toastr.success(this.editingLocalId ? 'Local atualizado com sucesso.' : 'Local cadastrado com sucesso.');
        this.cancelLocalEdit();
        this.loadLocais();
      },
      error: (error) => {
        this.savingLocal = false;
        this.toastr.error(error?.error?.message ?? 'Não foi possível salvar o local.');
      },
    });
  }

  toggleLocalBloqueio(item: Local): void {
    if (!this.canManageCurrentComissao || this.changingLocalBlockIds.has(item.id)) {
      return;
    }

    const bloqueado = !item.bloqueado;
    this.changingLocalBlockIds.add(item.id);
    this.localService.setBloqueio(item.id, bloqueado).subscribe({
      next: (updated) => {
        const index = this.locais.findIndex((local) => local.id === updated.id);
        if (index >= 0) {
          this.locais[index] = updated;
        }
        this.syncComissaoCollections();
        this.changingLocalBlockIds.delete(item.id);
        this.toastr.success(bloqueado
          ? 'Local bloqueado temporariamente para inventário.'
          : 'Local desbloqueado para inventário.');
      },
      error: (error) => {
        this.changingLocalBlockIds.delete(item.id);
        this.toastr.error(error?.error?.message ?? 'Não foi possível alterar o bloqueio do local.');
      },
    });
  }

  getPresidenteNome(presidenteId: string): string {
    return this.usuariosInventario.find((item) => item.id === presidenteId)?.nome ?? '-';
  }

  setActiveTab(tab: ComissaoTab): void {
    if (tab === 'estatisticas' && !this.canManageCurrentComissao) {
      return;
    }

    this.activeTab = tab;
    if (tab === 'resumo') {
      this.loadItensInventariadosComissao();
      this.loadInconsistenciasInventario();
    } else if (tab === 'estatisticas') {
      this.loadEstatisticas();
    } else if (tab === 'inconsistencias') {
      this.loadInconsistenciasInventario();
      this.loadItensInventariadosComissao();
    } else if (tab === 'sem-tombamento-eestado' || tab === 'sem-tombamento') {
      this.loadItensInventariadosComissao();
    } else if (tab === 'excluidos') {
      this.loadItensExcluidosComissao();
    } else if (tab === 'correcoes-local') {
      this.loadMovimentacoesLocal();
    }
  }

  loadEstatisticas(): void {
    const id = this.editingId;
    if (!id || !this.canManageCurrentComissao) {
      return;
    }

    this.estatisticas = null;
    this.erroEstatisticas = false;
    this.loadingEstatisticas = true;
    this.comissaoService.getEstatisticas(id).pipe(takeUntil(this.destroy$)).subscribe({
      next: (estatisticas) => {
        if (this.editingId === id) {
          this.estatisticas = estatisticas;
          this.loadingEstatisticas = false;
        }
      },
      error: () => {
        if (this.editingId === id) {
          this.erroEstatisticas = true;
          this.loadingEstatisticas = false;
        }
      },
    });
  }

  loadMovimentacoesLocal(): void {
    if (!this.editingId) {
      return;
    }

    this.correcoesLocalPageNumber = 1;
    this.loadingMovimentacoesLocal = true;
    this.itemInventariadoService.getLocalMovements().subscribe({
      next: (data) => {
        this.movimentacoesLocal = data;
        this.loadingMovimentacoesLocal = false;
      },
      error: () => {
        this.loadingMovimentacoesLocal = false;
        this.toastr.error('Não foi possível carregar o histórico de correções de local.');
      },
    });
  }

  loadItensExcluidosComissao(): void {
    if (!this.editingId) {
      return;
    }

    this.excluidosPageNumber = 1;
    this.loadingItensExcluidos = true;
    this.itemInventariadoService.getDeleted().subscribe({
      next: (data) => {
        this.itensExcluidos = data;
        this.loadingItensExcluidos = false;
      },
      error: () => {
        this.loadingItensExcluidos = false;
        this.toastr.error('Não foi possível carregar os itens excluídos desta comissão.');
      },
    });
  }

  loadItensInventariadosComissao(): void {
    if (!this.editingId) {
      return;
    }

    this.semTombamentoEEstadoPageNumber = 1;
    this.semTombamentoPageNumber = 1;
    this.loadingItensInventariados = true;
    this.itemInventariadoService.getAll().subscribe({
      next: (data) => {
        this.itensInventariados = data;
        this.loadingItensInventariados = false;
      },
      error: () => {
        this.loadingItensInventariados = false;
        this.toastr.error('Não foi possível carregar os itens inventariados desta comissão.');
      },
    });
  }

  loadInconsistenciasInventario(): void {
    if (!this.editingId) {
      return;
    }

    this.inconsistenciasPageNumber = 1;
    this.loadingInconsistencias = true;
    this.itemInventariadoService.getInconsistencias().subscribe({
      next: (data) => {
        this.inconsistenciasInventario = data;
        this.loadingInconsistencias = false;
      },
      error: () => {
        this.loadingInconsistencias = false;
        this.toastr.error('Não foi possível carregar as inconsistências desta comissão.');
      },
    });
  }

  get inconsistenciasDaComissao(): InconsistenciaInventario[] {
    return this.inconsistenciasInventario.filter((item) => item.comissaoId === this.editingId);
  }

  get inconsistenciasPaginadas(): InconsistenciaInventario[] {
    return this.paginateItems(this.inconsistenciasDaComissao, this.inconsistenciasPageNumber);
  }

  get itensInventariadosDaComissao(): ItemInventariado[] {
    return this.itensInventariados.filter((item) => item.comissaoId === this.editingId);
  }

  get itensSemTombamentoEEstadoDaComissao(): ItemInventariado[] {
    return this.itensInventariadosDaComissao.filter((item) => !item.tombamentoNovo?.trim());
  }

  get itensSemTombamentoEEstadoPaginados(): ItemInventariado[] {
    return this.paginateItems(this.itensSemTombamentoEEstadoDaComissao, this.semTombamentoEEstadoPageNumber);
  }

  get itensSemNenhumTombamentoDaComissao(): ItemInventariado[] {
    return this.itensSemTombamentoEEstadoDaComissao.filter((item) => !item.tombamentoAntigo?.trim());
  }

  get itensSemNenhumTombamentoPaginados(): ItemInventariado[] {
    return this.paginateItems(this.itensSemNenhumTombamentoDaComissao, this.semTombamentoPageNumber);
  }

  get itensExcluidosDaComissao(): ItemInventariado[] {
    return this.itensExcluidos.filter((item) => item.comissaoId === this.editingId);
  }

  get itensExcluidosPaginados(): ItemInventariado[] {
    return this.paginateItems(this.itensExcluidosDaComissao, this.excluidosPageNumber);
  }

  get movimentacoesLocalDaComissao(): ItemInventariadoMovimentacaoLocal[] {
    return this.movimentacoesLocal.filter((item) => item.comissaoId === this.editingId);
  }

  get movimentacoesLocalPaginadas(): ItemInventariadoMovimentacaoLocal[] {
    return this.paginateItems(this.movimentacoesLocalDaComissao, this.correcoesLocalPageNumber);
  }

  changeSectionPage(type: ComissaoListType, delta: number, totalItems: number): void {
    const totalPages = this.getSectionTotalPages(totalItems);
    const page = Math.min(Math.max(this.getSectionPageNumber(type) + delta, 1), totalPages || 1);
    this.setSectionPageNumber(type, page);
  }

  getSectionPageLabel(type: ComissaoListType, totalItems: number): string {
    const totalPages = this.getSectionTotalPages(totalItems);
    return totalPages === 0 ? 'Página 0 de 0' : `Página ${this.getSectionPageNumber(type)} de ${totalPages}`;
  }

  canGoToPreviousSectionPage(type: ComissaoListType): boolean {
    return this.getSectionPageNumber(type) > 1;
  }

  canGoToNextSectionPage(type: ComissaoListType, totalItems: number): boolean {
    return this.getSectionPageNumber(type) < this.getSectionTotalPages(totalItems);
  }

  getSectionRangeLabel(type: ComissaoListType, totalItems: number): string {
    if (totalItems === 0) {
      return 'Nenhum registro';
    }

    const first = ((this.getSectionPageNumber(type) - 1) * this.sectionPageSize) + 1;
    const last = Math.min(first + this.sectionPageSize - 1, totalItems);
    return `${first}–${last} de ${totalItems} registro(s)`;
  }

  private paginateItems<T>(items: T[], pageNumber: number): T[] {
    const start = (pageNumber - 1) * this.sectionPageSize;
    return items.slice(start, start + this.sectionPageSize);
  }

  private getSectionTotalPages(totalItems: number): number {
    return Math.ceil(totalItems / this.sectionPageSize);
  }

  private getSectionPageNumber(type: ComissaoListType): number {
    const pages: Record<ComissaoListType, number> = {
      inconsistencias: this.inconsistenciasPageNumber,
      'sem-tombamento-eestado': this.semTombamentoEEstadoPageNumber,
      'sem-tombamento': this.semTombamentoPageNumber,
      excluidos: this.excluidosPageNumber,
      'correcoes-local': this.correcoesLocalPageNumber,
    };
    return pages[type];
  }

  private setSectionPageNumber(type: ComissaoListType, page: number): void {
    if (type === 'inconsistencias') this.inconsistenciasPageNumber = page;
    if (type === 'sem-tombamento-eestado') this.semTombamentoEEstadoPageNumber = page;
    if (type === 'sem-tombamento') this.semTombamentoPageNumber = page;
    if (type === 'excluidos') this.excluidosPageNumber = page;
    if (type === 'correcoes-local') this.correcoesLocalPageNumber = page;
  }

  get totalOcorrenciasInconsistencias(): number {
    return this.inconsistenciasDaComissao.reduce((total, item) => total + item.quantidadeOcorrencias, 0);
  }

  getItemInventariado(itemId: string): ItemInventariado | undefined {
    return this.itensInventariados.find((item) => item.id === itemId);
  }

  openDetalhesInconsistencia(itemId: string): void {
    const item = this.getItemInventariado(itemId);
    if (!item) {
      this.toastr.warning('Não foi possível localizar os detalhes deste item. Atualize a lista e tente novamente.');
      return;
    }

    this.selectedItemDetalhes = item;
  }

  closeDetalhesInconsistencia(): void {
    this.selectedItemDetalhes = null;
  }

  openFotosInconsistencia(itemId: string): void {
    const item = this.getItemInventariado(itemId);
    if (!item) {
      this.toastr.warning('Não foi possível localizar as fotos deste item. Atualize a lista e tente novamente.');
      return;
    }

    this.selectedItemFotos = item;
    this.loadFotosInconsistencia(item);
  }

  closeFotosInconsistencia(): void {
    this.selectedItemFotos = null;
    this.selectedFoto = null;
    this.loadingFotos = false;
    this.releaseFotoObjectUrls();
  }

  selectFotoInconsistencia(foto: ItemInventarioFoto): void {
    this.selectedFoto = foto;
  }

  getFotoUrlInconsistencia(foto: ItemInventarioFoto): string {
    return this.fotoObjectUrls[foto.id] || '';
  }

  private loadFotosInconsistencia(item: ItemInventariado): void {
    this.releaseFotoObjectUrls();
    this.selectedFoto = item.fotos[0] ?? null;
    this.loadingFotos = item.fotos.length > 0;

    if (!item.fotos.length) {
      return;
    }

    forkJoin(item.fotos.map((foto) =>
      this.itemInventariadoService.getFoto(item.id, foto.id).pipe(
        map((blob) => ({ fotoId: foto.id, url: URL.createObjectURL(blob), failed: false })),
        catchError(() => of({ fotoId: foto.id, url: '', failed: true }))
      )
    )).pipe(takeUntil(this.destroy$)).subscribe((results) => {
      this.loadingFotos = false;
      this.fotoObjectUrls = results.reduce<Record<string, string>>((urls, result) => {
        if (result.url) {
          urls[result.fotoId] = result.url;
        }
        return urls;
      }, {});

      if (results.some((result) => result.failed)) {
        this.toastr.warning('Algumas fotos não puderam ser carregadas.');
      }
    });
  }

  private releaseFotoObjectUrls(): void {
    Object.values(this.fotoObjectUrls).forEach((url) => URL.revokeObjectURL(url));
    this.fotoObjectUrls = {};
  }

  async gerarRelatorioInconsistencias(): Promise<void> {
    if (!this.comissaoEmEdicao || this.inconsistenciasDaComissao.length === 0 || this.generatingInconsistenciasPdf) {
      return;
    }

    this.generatingInconsistenciasPdf = true;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const photoGap = 4;
    const photoWidth = (pageWidth - (margin * 2) - (photoGap * 2)) / 3;
    const photoHeight = 50;
    let failedPhotos = 0;

    try {
      for (let inconsistenciaIndex = 0; inconsistenciaIndex < this.inconsistenciasDaComissao.length; inconsistenciaIndex++) {
        const inconsistencia = this.inconsistenciasDaComissao[inconsistenciaIndex];
        if (inconsistenciaIndex > 0) {
          pdf.addPage();
        }

        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(15);
        pdf.text('Relatório de Inconsistências do Inventário', margin, 14);
        pdf.setFontSize(10);
        pdf.text(`Comissão ${this.comissaoEmEdicao.ano} — ${inconsistencia.tipo === 'FotoAusente' ? 'Foto ausente' : 'Tombamento duplicado'}`, margin, 21);
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(8);
        pdf.text(`Tombamento: ${inconsistencia.tombamento || 'Sem tombamento'} | ${inconsistencia.descricao || 'Descrição não informada'}`, margin, 27);
        pdf.text(`Locais: ${this.getInconsistenciaLocaisLabel(inconsistencia)} | Gerado em: ${new Date().toLocaleString('pt-BR')}`, margin, 32);

        let cursorY = 38;
        for (const ocorrencia of inconsistencia.ocorrencias) {
          const item = this.getItemInventariado(ocorrencia.itemInventariadoId);
          const minimumSectionHeight = item?.fotos.length ? 76 : 28;
          if (cursorY + minimumSectionHeight > pageHeight - 12) {
            pdf.addPage();
            cursorY = 14;
          }

          autoTable(pdf, {
            startY: cursorY,
            margin: { left: margin, right: margin },
            head: [['Local', 'Inventariado por', 'Data', 'Classificação', 'Conservação', 'Observação']],
            body: [[
              ocorrencia.localNome || '-',
              ocorrencia.usuarioNome || '-',
              this.formatReportDate(ocorrencia.dataInventario),
              ocorrencia.status || '-',
              ocorrencia.estadoConservacao || '-',
              ocorrencia.observacao || '-',
            ]],
            theme: 'grid',
            styles: { font: 'helvetica', fontSize: 7, cellPadding: 1.5, overflow: 'linebreak' },
            headStyles: { fillColor: [41, 95, 150], textColor: 255, fontStyle: 'bold' },
          });
          cursorY = ((pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? cursorY) + 4;

          if (!item?.fotos.length) {
            pdf.setFontSize(8);
            pdf.setTextColor(110, 110, 110);
            pdf.text('Sem fotos disponíveis para esta ocorrência.', margin, cursorY);
            pdf.setTextColor(0, 0, 0);
            cursorY += 8;
            continue;
          }

          for (let photoIndex = 0; photoIndex < item.fotos.length; photoIndex++) {
            const column = photoIndex % 3;
            if (column === 0 && cursorY + photoHeight > pageHeight - 12) {
              pdf.addPage();
              cursorY = 14;
            }

            try {
              const blob = await firstValueFrom(this.itemInventariadoService.getFoto(item.id, item.fotos[photoIndex].id, true));
              const imageData = await this.blobToDataUrl(blob);
              const x = margin + column * (photoWidth + photoGap);
              pdf.addImage(imageData, x, cursorY, photoWidth, photoHeight, undefined, 'FAST');
            } catch {
              failedPhotos++;
            }

            if (column === 2 || photoIndex === item.fotos.length - 1) {
              cursorY += photoHeight + 6;
            }
          }
        }

        pdf.setFontSize(7);
        pdf.text(`Inconsistência ${inconsistenciaIndex + 1} de ${this.inconsistenciasDaComissao.length}`, pageWidth - margin, pageHeight - 5, { align: 'right' });
      }

      const generatedAt = new Date();
      pdf.save(`relatorio-inconsistencias-comissao-${this.comissaoEmEdicao.ano}-${this.formatFileDateTime(generatedAt)}.pdf`);
      if (failedPhotos > 0) {
        this.toastr.warning(`Relatório gerado, mas ${failedPhotos} foto(s) não puderam ser incluídas.`);
      } else {
        this.toastr.success('Relatório de inconsistências gerado com sucesso.');
      }
    } catch {
      this.toastr.error('Não foi possível gerar o relatório de inconsistências.');
    } finally {
      this.generatingInconsistenciasPdf = false;
    }
  }

  async gerarRelatorioItensSemTombamento(tipo: RelatorioItensSemTombamentoTipo): Promise<void> {
    const itens = tipo === 'eestado'
      ? this.itensSemTombamentoEEstadoDaComissao
      : this.itensSemNenhumTombamentoDaComissao;
    if (!this.comissaoEmEdicao || itens.length === 0 || this.generatingItensSemTombamentoPdf) {
      return;
    }

    this.generatingItensSemTombamentoPdf = tipo;
    const titulo = tipo === 'eestado' ? 'Itens Sem Tombamento do E-Estado' : 'Itens Sem Nenhum Tombamento';
    const nomeArquivo = tipo === 'eestado' ? 'sem-tombamento-eestado' : 'sem-nenhum-tombamento';
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;
    const itemBlockHeight = 82;
    const firstItemY = 28;
    const generatedAt = new Date();
    let failedPhotos = 0;
    let pagePhotos = new Map<string, Array<string | null>>();

    try {
      for (let itemIndex = 0; itemIndex < itens.length; itemIndex++) {
        const item = itens[itemIndex];
        const itemPositionOnPage = itemIndex % 2;
        if (itemIndex > 0 && itemPositionOnPage === 0) {
          pdf.addPage();
        }

        if (itemPositionOnPage === 0) {
          const pageItems = itens.slice(itemIndex, itemIndex + 2);
          const preparedPagePhotos = await Promise.all(pageItems.map(async (pageItem) => ({
            itemId: pageItem.id,
            photos: await Promise.all(pageItem.fotos.map(async (foto) => {
              try {
                const blob = await firstValueFrom(this.itemInventariadoService.getFoto(pageItem.id, foto.id, true));
                return await this.compressPhotoForPdf(blob, pageItem.fotos.length > 3 ? 360 : 450, pageItem.fotos.length > 3 ? 202 : 220);
              } catch {
                failedPhotos++;
                return null;
              }
            })),
          })));
          pagePhotos = new Map(preparedPagePhotos.map((prepared) => [prepared.itemId, prepared.photos]));

          pdf.setFont('helvetica', 'bold');
          pdf.setFontSize(15);
          pdf.text(titulo, margin, 12);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(8);
          pdf.text(`Comissão ${this.comissaoEmEdicao.ano} | Gerado em: ${generatedAt.toLocaleString('pt-BR')}`, margin, 18);
        }

        const itemStartY = firstItemY + (itemPositionOnPage * itemBlockHeight);
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(9);
        pdf.text(`Item ${itemIndex + 1} de ${itens.length}`, margin, itemStartY);

        autoTable(pdf, {
          startY: itemStartY + 3,
          margin: { left: margin, right: margin },
          head: [['Tombamento E-Estado', 'Tombamento antigo', 'Descrição', 'Local', 'Inventariado por', 'Data', 'Classificação', 'Conservação']],
          body: [[
            item.tombamentoNovo || '-',
            item.tombamentoAntigo || '-',
            item.descricao || '-',
            item.localNome || '-',
            item.usuarioNome || '-',
            this.formatReportDate(item.dataInventario),
            item.status || '-',
            item.estadoConservacao || '-',
          ]],
          theme: 'grid',
          styles: { font: 'helvetica', fontSize: 6, cellPadding: 1, overflow: 'linebreak' },
          headStyles: { fillColor: [41, 95, 150], textColor: 255, fontStyle: 'bold' },
        });

        let cursorY = ((pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? itemStartY + 3) + 3;
        if (item.observacao) {
          const observacao = pdf.splitTextToSize(`Observação: ${item.observacao}`, pageWidth - (margin * 2)).slice(0, 2);
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7);
          pdf.text(observacao, margin, cursorY);
          cursorY += (observacao.length * 3) + 2;
        }

        if (!item.fotos.length) {
          pdf.setFontSize(7);
          pdf.setTextColor(110, 110, 110);
          pdf.text('Sem fotos disponíveis para este item.', margin, cursorY);
          pdf.setTextColor(0, 0, 0);
        } else {
          const photos = pagePhotos.get(item.id) ?? [];
          const photoColumns = photos.length > 3 ? 6 : 3;
          const photoGap = photos.length > 3 ? 2 : 4;
          const photoWidth = (pageWidth - (margin * 2) - (photoGap * (photoColumns - 1))) / photoColumns;
          const photoHeight = photos.length > 3 ? 25 : 44;

          for (let photoIndex = 0; photoIndex < photos.length; photoIndex++) {
            const column = photoIndex % photoColumns;
            if (photos[photoIndex]) {
              pdf.addImage(
                photos[photoIndex]!,
                'JPEG',
                margin + column * (photoWidth + photoGap),
                cursorY,
                photoWidth,
                photoHeight,
                undefined,
                'FAST'
              );
            }
          }
        }

        if (itemPositionOnPage === 1 || itemIndex === itens.length - 1) {
          pdf.setFontSize(7);
          pdf.text(
            `Página ${Math.floor(itemIndex / 2) + 1} de ${Math.ceil(itens.length / 2)}`,
            pageWidth - margin,
            pageHeight - 5,
            { align: 'right' }
          );
        }
      }

      pdf.save(`relatorio-${nomeArquivo}-comissao-${this.comissaoEmEdicao.ano}-${this.formatFileDateTime(generatedAt)}.pdf`);
      if (failedPhotos > 0) {
        this.toastr.warning(`Relatório gerado, mas ${failedPhotos} foto(s) não puderam ser incluídas.`);
      } else {
        this.toastr.success(`${titulo}: relatório gerado com sucesso.`);
      }
    } catch {
      this.toastr.error(`Não foi possível gerar o relatório de ${titulo.toLowerCase()}.`);
    } finally {
      this.generatingItensSemTombamentoPdf = null;
    }
  }

  private blobToDataUrl(blob: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  private compressPhotoForPdf(blob: Blob, width: number, height: number): Promise<string> {
    return new Promise((resolve, reject) => {
      const image = new Image();
      const objectUrl = URL.createObjectURL(blob);
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Não foi possível preparar a foto.'));
          return;
        }

        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);

        const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
        const renderedWidth = image.naturalWidth * scale;
        const renderedHeight = image.naturalHeight * scale;
        context.drawImage(
          image,
          (canvas.width - renderedWidth) / 2,
          (canvas.height - renderedHeight) / 2,
          renderedWidth,
          renderedHeight
        );
        URL.revokeObjectURL(objectUrl);
        resolve(canvas.toDataURL('image/jpeg', 0.42));
      };
      image.onerror = () => {
        URL.revokeObjectURL(objectUrl);
        reject(new Error('Não foi possível carregar a foto.'));
      };
      image.src = objectUrl;
    });
  }

  get relatorioLocalOptions(): SearchableSelectOption[] {
    return this.locaisDaComissaoEmEdicao
      .map((local) => ({ value: local.id, label: this.getLocalHierarchyLabel(local) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }

  gerarRelatorioComissao(): void {
    if (!this.comissaoEmEdicao) {
      return;
    }

    if (this.itensInventariadosDaComissao.length === 0) {
      this.toastr.info('Esta comissão ainda não possui itens inventariados para o relatório.');
      return;
    }

    this.relatorioTipo = 'geral';
    this.relatorioLocalId = '';
    this.relatorioFormato = 'pdf';
    this.relatorioAlvo = 'comissao';
    this.relatorioEEstadoFiltro = 'todos';
    this.showRelatorioModal = true;
  }

  abrirRelatorio(alvo: Exclude<RelatorioAlvo, 'comissao'>): void {
    this.relatorioAlvo = alvo;
    this.relatorioFormato = 'pdf';
    this.showRelatorioModal = true;
  }

  fecharRelatorioModal(): void {
    this.showRelatorioModal = false;
  }

  confirmarRelatorioComissao(): void {
    if (!this.comissaoEmEdicao) {
      return;
    }

    if (this.relatorioAlvo === 'inconsistencias') {
      this.fecharRelatorioModal();
      if (this.relatorioFormato === 'csv') {
        this.gerarCsvInconsistencias();
      } else {
        void this.gerarRelatorioInconsistencias();
      }
      return;
    }

    if (this.relatorioAlvo === 'eestado' || this.relatorioAlvo === 'nenhum') {
      const tipo = this.relatorioAlvo;
      this.fecharRelatorioModal();
      if (this.relatorioFormato === 'csv') {
        this.gerarCsvItensSemTombamento(tipo);
      } else {
        void this.gerarRelatorioItensSemTombamento(tipo);
      }
      return;
    }

    if (this.relatorioTipo === 'local' && !this.relatorioLocalId) {
      this.toastr.warning('Selecione o local que deseja incluir no relatório.');
      return;
    }

    const locaisDoRelatorio = this.relatorioTipo === 'local'
      ? this.getLocalAndDescendantIds(this.relatorioLocalId)
      : null;
    const itensDoLocal = locaisDoRelatorio
      ? this.itensInventariadosDaComissao.filter((item) => item.localId && locaisDoRelatorio.has(item.localId))
      : this.itensInventariadosDaComissao;
    const itens = itensDoLocal.filter((item) =>
      this.relatorioEEstadoFiltro === 'todos'
      || (this.relatorioEEstadoFiltro === 'lancado' && item.lancadoEEstado)
      || (this.relatorioEEstadoFiltro === 'nao-lancado' && !item.lancadoEEstado)
      || (this.relatorioEEstadoFiltro === 'impedido' && !item.lancadoEEstado && !!item.motivoImpedimentoEEstado)
    );
    if (itens.length === 0) {
      this.toastr.info('Nenhum item corresponde aos filtros selecionados para o relatório.');
      return;
    }

    if (this.relatorioFormato === 'csv') {
      this.gerarCsvComissao(itens);
      this.fecharRelatorioModal();
      this.toastr.success('Relatório da comissão gerado com sucesso.');
      return;
    }

    const dataGeracao = new Date();
    const locaisPorId = new Map(this.locaisDaComissaoEmEdicao.map((local) => [local.id, local]));
    const itensPorLocal = new Map<string, ItemInventariado[]>();

    itens.forEach((item) => {
      const chave = item.localId || 'sem-local';
      const itensDoLocal = itensPorLocal.get(chave) ?? [];
      itensDoLocal.push(item);
      itensPorLocal.set(chave, itensDoLocal);
    });

    const grupos = [...itensPorLocal.entries()]
      .map(([localId, itensDoLocal]) => ({
        localNome: locaisPorId.get(localId)?.nome || itensDoLocal[0]?.localNome || 'Local não informado',
        itens: [...itensDoLocal].sort((a, b) =>
          (a.tombamentoNovo || a.descricao).localeCompare(b.tombamentoNovo || b.descricao)
        ),
      }))
      .sort((a, b) => a.localNome.localeCompare(b.localNome));

    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const margin = 10;

    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(16);
    pdf.text('Relatório da Comissão de Inventário', margin, 14);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(9);
    pdf.text(`Comissão ${this.comissaoEmEdicao.ano} | Presidente: ${this.comissaoEmEdicao.presidenteNome || '-'}`, margin, 20);
    pdf.text(`Gerado em: ${dataGeracao.toLocaleString('pt-BR')}`, margin, 25);
    const filtroEEstado = this.getRelatorioEEstadoFiltroLabel();
    const incluirMotivoImpedimento = this.relatorioEEstadoFiltro === 'impedido';
    pdf.text(
      `Filtro E-Estado: ${filtroEEstado} | Locais: ${grupos.length} | Registros: ${itens.length}`,
      margin,
      30
    );

    let startY = 37;
    grupos.forEach((grupo, index) => {
      if (index > 0) {
        pdf.addPage();
        startY = 14;
      }

      pdf.setFont('helvetica', 'bold');
      pdf.setFontSize(11);
      pdf.text(`${grupo.localNome} (${grupo.itens.length} item(ns))`, margin, startY);

      autoTable(pdf, {
        startY: startY + 3,
        margin: { left: margin, right: margin, top: 12, bottom: 10 },
        head: [[
          'Tombamento novo',
          'Tombamento antigo',
          'Descrição',
          'Classificação',
          'Conservação',
          'Detalhes coletados',
          'Inventariado por',
          'Data',
          'E-Estado',
        ]],
        body: grupo.itens.map((item) => [
          item.tombamentoNovo || '-',
          item.tombamentoAntigo || '-',
          item.descricao || '-',
          item.status || '-',
          item.estadoConservacao || '-',
          [
            incluirMotivoImpedimento && item.motivoImpedimentoEEstado
              ? `Motivo do impedimento: ${item.motivoImpedimentoEEstado}`
              : '',
            item.justificativaInservivel ? `Justificativa: ${item.justificativaInservivel}` : '',
            item.observacao ? `Observação: ${item.observacao}` : '',
            item.latitude !== null && item.latitude !== undefined && item.longitude !== null && item.longitude !== undefined
              ? `Localização: ${item.latitude}, ${item.longitude}${item.precisaoLocalizacao ? ` (precisão ${item.precisaoLocalizacao} m)` : ''}`
              : '',
            `Fotos: ${item.fotos.length}`,
          ].filter(Boolean).join(' | '),
          item.usuarioNome || '-',
          this.formatReportDate(item.dataInventario),
          item.lancadoEEstado
            ? `Lançado${item.lancadoEEstadoPorUsuarioNome ? ` por ${item.lancadoEEstadoPorUsuarioNome}` : ''}${item.lancadoEEstadoEm ? ` em ${this.formatReportDate(item.lancadoEEstadoEm)}` : ''}`
            : (item.motivoImpedimentoEEstado ? 'Impedido' : 'Pendente'),
        ]),
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 6.5, cellPadding: 1.4, valign: 'top', overflow: 'linebreak' },
        headStyles: { fillColor: [41, 95, 150], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [244, 247, 250] },
        columnStyles: {
          0: { cellWidth: 20 },
          1: { cellWidth: 20 },
          2: { cellWidth: 48 },
          3: { cellWidth: 22 },
          4: { cellWidth: 22 },
          5: { cellWidth: 55 },
          6: { cellWidth: 30 },
          7: { cellWidth: 24 },
          8: { cellWidth: 17 },
        },
        didDrawPage: () => {
          pdf.setFont('helvetica', 'normal');
          pdf.setFontSize(7);
          pdf.text(
            `Comissão ${this.comissaoEmEdicao!.ano} — página ${pdf.getNumberOfPages()}`,
            pageWidth - margin,
            pageHeight - 5,
            { align: 'right' }
          );
        },
      });

      const finalY = (pdf as jsPDF & { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? startY;
      startY = finalY;
    });

    const localSelecionado = this.relatorioTipo === 'local'
      ? this.locaisDaComissaoEmEdicao.find((local) => local.id === this.relatorioLocalId)
      : null;
    const sufixoLocal = localSelecionado ? `-${this.formatFileName(localSelecionado.nome)}` : '';
    const sufixoEEstado = this.relatorioEEstadoFiltro === 'todos' ? '' : `-${this.relatorioEEstadoFiltro}`;

    pdf.save(`relatorio-comissao-${this.comissaoEmEdicao.ano}${sufixoLocal}${sufixoEEstado}-${this.formatFileDateTime(dataGeracao)}.pdf`);
    this.fecharRelatorioModal();
    this.toastr.success('Relatório da comissão gerado com sucesso.');
  }

  get relatorioModalTitulo(): string {
    switch (this.relatorioAlvo) {
      case 'inconsistencias': return 'Relatório de inconsistências';
      case 'eestado': return 'Relatório de itens sem tombamento do E-Estado';
      case 'nenhum': return 'Relatório de itens sem nenhum tombamento';
      default: return 'Relatório da comissão';
    }
  }

  private gerarCsvComissao(itens: ItemInventariado[]): void {
    const incluirMotivoImpedimento = this.relatorioEEstadoFiltro === 'impedido';
    const headers = ['Local', 'Tombamento novo', 'Tombamento antigo', 'Descrição', 'Classificação', 'Conservação', 'Justificativa', 'Observação', 'Latitude', 'Longitude', 'Precisão (m)', 'Fotos', 'Inventariado por', 'Data', 'Situação E-Estado'];
    if (incluirMotivoImpedimento) {
      headers.push('Motivo do impedimento');
    }
    const rows = itens.map((item) => [
      item.localNome || '', item.tombamentoNovo || '', item.tombamentoAntigo || '', item.descricao || '',
      item.status || '', item.estadoConservacao || '', item.justificativaInservivel || '', item.observacao || '',
      item.latitude ?? '', item.longitude ?? '', item.precisaoLocalizacao ?? '', item.fotos.length,
      item.usuarioNome || '', this.formatReportDate(item.dataInventario),
      item.lancadoEEstado ? 'Lançado' : (item.motivoImpedimentoEEstado ? 'Impedido' : 'Pendente'),
      ...(incluirMotivoImpedimento ? [item.motivoImpedimentoEEstado ?? ''] : []),
    ]);
    const local = this.relatorioTipo === 'local'
      ? this.locaisDaComissaoEmEdicao.find((item) => item.id === this.relatorioLocalId)
      : null;
    const sufixo = local ? `-${this.formatFileName(local.nome)}` : '';
    const sufixoEEstado = this.relatorioEEstadoFiltro === 'todos' ? '' : `-${this.relatorioEEstadoFiltro}`;
    this.downloadCsv(headers, rows, `relatorio-comissao-${this.comissaoEmEdicao!.ano}${sufixo}${sufixoEEstado}-${this.formatFileDateTime(new Date())}.csv`);
  }

  private getRelatorioEEstadoFiltroLabel(): string {
    if (this.relatorioEEstadoFiltro === 'lancado') {
      return 'Lançado';
    }
    if (this.relatorioEEstadoFiltro === 'nao-lancado') {
      return 'Não lançado';
    }
    if (this.relatorioEEstadoFiltro === 'impedido') {
      return 'Impedido';
    }
    return 'Todos';
  }

  private gerarCsvInconsistencias(): void {
    if (!this.comissaoEmEdicao || !this.inconsistenciasDaComissao.length) {
      return;
    }
    const headers = ['Tipo', 'Tombamento', 'Descrição', 'Local', 'Inventariado por', 'Data', 'Classificação', 'Conservação', 'Observação', 'Arquivos de foto ausentes'];
    const rows = this.inconsistenciasDaComissao.flatMap((inconsistencia) =>
      inconsistencia.ocorrencias.map((ocorrencia) => [
        inconsistencia.tipo === 'FotoAusente' ? 'Foto ausente' : 'Tombamento duplicado',
        inconsistencia.tombamento || '', inconsistencia.descricao || '', ocorrencia.localNome || '',
        ocorrencia.usuarioNome || '', this.formatReportDate(ocorrencia.dataInventario), ocorrencia.status || '',
        ocorrencia.estadoConservacao || '', ocorrencia.observacao || '', ocorrencia.fotosAusentes.join(', '),
      ])
    );
    this.downloadCsv(headers, rows, `relatorio-inconsistencias-comissao-${this.comissaoEmEdicao.ano}-${this.formatFileDateTime(new Date())}.csv`);
    this.toastr.success('Relatório de inconsistências gerado com sucesso.');
  }

  private gerarCsvItensSemTombamento(tipo: RelatorioItensSemTombamentoTipo): void {
    if (!this.comissaoEmEdicao) {
      return;
    }
    const itens = tipo === 'eestado' ? this.itensSemTombamentoEEstadoDaComissao : this.itensSemNenhumTombamentoDaComissao;
    const headers = ['Tombamento E-Estado', 'Tombamento antigo', 'Descrição', 'Local', 'Inventariado por', 'Data', 'Classificação', 'Conservação', 'Observação', 'Fotos'];
    const rows = itens.map((item) => [
      item.tombamentoNovo || '', item.tombamentoAntigo || '', item.descricao || '', item.localNome || '',
      item.usuarioNome || '', this.formatReportDate(item.dataInventario), item.status || '',
      item.estadoConservacao || '', item.observacao || '', item.fotos.length,
    ]);
    const nome = tipo === 'eestado' ? 'sem-tombamento-eestado' : 'sem-nenhum-tombamento';
    this.downloadCsv(headers, rows, `relatorio-${nome}-comissao-${this.comissaoEmEdicao.ano}-${this.formatFileDateTime(new Date())}.csv`);
    this.toastr.success('Relatório gerado com sucesso.');
  }

  private downloadCsv(headers: string[], rows: Array<Array<string | number>>, fileName: string): void {
    const escape = (value: string | number) => `"${String(value ?? '').replace(/"/g, '""')}"`;
    const content = [headers, ...rows].map((row) => row.map(escape).join(';')).join('\n');
    const url = URL.createObjectURL(new Blob([`\uFEFF${content}`], { type: 'text/csv;charset=utf-8;' }));
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  private formatFileName(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase();
  }

  getInconsistenciaLocaisLabel(inconsistencia: InconsistenciaInventario): string {
    const locais = [...new Set(inconsistencia.ocorrencias.map((item) => item.localNome).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b));

    return locais.length ? locais.join(', ') : '-';
  }

  get filteredLocalMembers(): UserSummary[] {
    const term = this.localMemberTerm.trim().toLowerCase();
    if (!term) {
      return this.selectedMembers;
    }

    return this.selectedMembers.filter((usuario) =>
      usuario.nome.toLowerCase().includes(term)
      || usuario.cpf.toLowerCase().includes(term)
    );
  }

  isLocalMemberSelected(usuarioId: string): boolean {
    return this.localForm.membroUsuarioIds.includes(usuarioId);
  }

  toggleLocalMember(usuarioId: string, checked: boolean): void {
    if (checked) {
      if (!this.isLocalMemberSelected(usuarioId)) {
        this.localForm.membroUsuarioIds = [...this.localForm.membroUsuarioIds, usuarioId];
      }
      return;
    }

    this.localForm.membroUsuarioIds = this.localForm.membroUsuarioIds.filter((id) => id !== usuarioId);
  }

  get areAllLocalMembersSelected(): boolean {
    return this.selectedMembers.length > 0
      && this.selectedMembers.every((usuario) => this.isLocalMemberSelected(usuario.id));
  }

  get areSomeLocalMembersSelected(): boolean {
    return !this.areAllLocalMembersSelected
      && this.selectedMembers.some((usuario) => this.isLocalMemberSelected(usuario.id));
  }

  toggleAllLocalMembers(checked: boolean): void {
    this.localForm.membroUsuarioIds = checked
      ? this.selectedMembers.map((usuario) => usuario.id)
      : [];
  }

  getLocalMembrosLabel(local: Local): string {
    const nomes = local.membros
      .map((membro) => membro.nome)
      .filter(Boolean)
      .sort((a, b) => a.localeCompare(b));

    return nomes.length > 0 ? nomes.join(', ') : 'Nenhum responsável informado';
  }

  getLocalMembrosCountLabel(local: Local): string {
    const quantidade = local.membros.length;
    return quantidade === 1 ? '1 responsável' : `${quantidade} responsáveis`;
  }

  get locaisVisiveis(): Local[] {
    const term = this.normalizeLocalSearchTerm(this.localListTerm);
    const locaisPorId = new Map(this.locaisDaComissaoEmEdicao.map((item) => [item.id, item]));
    let idsIncluidos: Set<string> | null = null;

    if (term) {
      idsIncluidos = new Set<string>();

      this.locaisDaComissaoEmEdicao.forEach((local) => {
        const textoLocal = this.normalizeLocalSearchTerm([
          local.nome,
          local.localSuperiorNome,
          ...local.membros.map((membro) => membro.nome),
        ].join(' '));

        if (!textoLocal.includes(term)) {
          return;
        }

        let localAtual: Local | undefined = local;
        const visitados = new Set<string>();
        while (localAtual && !visitados.has(localAtual.id)) {
          visitados.add(localAtual.id);
          idsIncluidos!.add(localAtual.id);
          localAtual = localAtual.localSuperiorId
            ? locaisPorId.get(localAtual.localSuperiorId)
            : undefined;
        }
      });
    }

    return this.locaisDaComissaoEmEdicao.filter((local) => {
      if (idsIncluidos && !idsIncluidos.has(local.id)) {
        return false;
      }

      if (term) {
        return true;
      }

      let localSuperiorId = local.localSuperiorId;
      const visitados = new Set<string>();
      while (localSuperiorId && !visitados.has(localSuperiorId)) {
        visitados.add(localSuperiorId);
        if (this.collapsedLocalIds.has(localSuperiorId)) {
          return false;
        }
        localSuperiorId = locaisPorId.get(localSuperiorId)?.localSuperiorId;
      }

      return true;
    });
  }

  onLocalListTermChange(value: string): void {
    this.localListTerm = value;
  }

  hasLocalChildren(local: Local): boolean {
    return this.locaisDaComissaoEmEdicao.some((item) => item.localSuperiorId === local.id);
  }

  isLocalCollapsed(local: Local): boolean {
    return this.collapsedLocalIds.has(local.id);
  }

  toggleLocalCollapsed(local: Local): void {
    if (this.collapsedLocalIds.has(local.id)) {
      this.collapsedLocalIds.delete(local.id);
    } else {
      this.collapsedLocalIds.add(local.id);
    }
  }

  collapseAllLocals(): void {
    this.locaisDaComissaoEmEdicao
      .filter((local) => this.hasLocalChildren(local))
      .forEach((local) => this.collapsedLocalIds.add(local.id));
  }

  expandAllLocals(): void {
    this.collapsedLocalIds.clear();
  }

  getLocalGeolocalizacaoLabel(local: Local): string {
    return this.hasLocalGeolocalizacao(local)
      ? `${local.latitude!.toFixed(6)}, ${local.longitude!.toFixed(6)}`
      : 'Localização não definida';
  }

  hasLocalGeolocalizacao(local: Local): boolean {
    return local.latitude !== null
      && local.latitude !== undefined
      && local.longitude !== null
      && local.longitude !== undefined;
  }

  get localFormHasGeolocalizacao(): boolean {
    return this.localForm.latitude !== null
      && this.localForm.latitude !== undefined
      && this.localForm.longitude !== null
      && this.localForm.longitude !== undefined;
  }

  get localFormGeolocalizacaoLabel(): string {
    return this.localFormHasGeolocalizacao
      ? `${this.localForm.latitude!.toFixed(6)}, ${this.localForm.longitude!.toFixed(6)}`
      : 'Clique no mapa ou pesquise um endereço para posicionar o local.';
  }

  get localSuperiorOptions(): SearchableSelectOption[] {
    const idsIndisponiveis = this.getUnavailableLocalSuperiorIds();
    const locaisDisponiveis = this.locaisDaComissaoEmEdicao
      .filter((item) => !idsIndisponiveis.has(item.id));
    const idsDisponiveis = new Set(locaisDisponiveis.map((item) => item.id));
    const locaisPorSuperior = new Map<string | null, Local[]>();

    locaisDisponiveis.forEach((local) => {
      const superiorId = local.localSuperiorId && idsDisponiveis.has(local.localSuperiorId)
        ? local.localSuperiorId
        : null;
      const subordinados = locaisPorSuperior.get(superiorId) ?? [];
      subordinados.push(local);
      locaisPorSuperior.set(superiorId, subordinados);
    });

    locaisPorSuperior.forEach((locais) => locais.sort((a, b) => a.nome.localeCompare(b.nome)));

    const options: SearchableSelectOption[] = [];
    const adicionarOptions = (superiorId: string | null, depth: number): void => {
      (locaisPorSuperior.get(superiorId) ?? []).forEach((local) => {
        options.push({ value: local.id, label: this.getLocalHierarchyLabel(local), depth });
        adicionarOptions(local.id, depth + 1);
      });
    };

    adicionarOptions(null, 0);
    return options;
  }

  getLocalHierarchyLabel(local: Local): string {
    const locaisPorId = new Map(this.locaisDaComissaoEmEdicao.map((item) => [item.id, item]));
    const caminho = [local.nome];
    const visitados = new Set<string>([local.id]);
    let localSuperiorId = local.localSuperiorId;

    while (localSuperiorId && locaisPorId.has(localSuperiorId) && !visitados.has(localSuperiorId)) {
      const localSuperior = locaisPorId.get(localSuperiorId)!;
      caminho.unshift(localSuperior.nome);
      visitados.add(localSuperiorId);
      localSuperiorId = localSuperior.localSuperiorId;
    }

    return caminho.join(' > ');
  }

  getLocalDepth(local: Local): number {
    const locaisPorId = new Map(this.locaisDaComissaoEmEdicao.map((item) => [item.id, item]));
    const visitados = new Set<string>();
    let depth = 0;
    let localSuperiorId = local.localSuperiorId;

    while (localSuperiorId && locaisPorId.has(localSuperiorId) && !visitados.has(localSuperiorId)) {
      visitados.add(localSuperiorId);
      depth += 1;
      localSuperiorId = locaisPorId.get(localSuperiorId)?.localSuperiorId;
    }

    return depth;
  }

  private normalizeLocalSearchTerm(value: string): string {
    return value
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  private getUnavailableLocalSuperiorIds(): Set<string> {
    return this.editingLocalId ? this.getLocalAndDescendantIds(this.editingLocalId) : new Set<string>();
  }

  private getLocalAndDescendantIds(localId: string): Set<string> {
    const ids = new Set<string>();
    const locaisPorSuperior = new Map<string, Local[]>();
    this.locaisDaComissaoEmEdicao.forEach((local) => {
      if (!local.localSuperiorId) {
        return;
      }

      const subordinados = locaisPorSuperior.get(local.localSuperiorId) ?? [];
      subordinados.push(local);
      locaisPorSuperior.set(local.localSuperiorId, subordinados);
    });

    const adicionarLocal = (id: string): void => {
      if (ids.has(id)) {
        return;
      }

      ids.add(id);
      (locaisPorSuperior.get(id) ?? []).forEach((local) => adicionarLocal(local.id));
    };

    adicionarLocal(localId);
    return ids;
  }

  searchLocalAddress(): void {
    const term = this.localAddressTerm.trim();
    if (!term) {
      this.toastr.warning('Informe um endereço para pesquisar.');
      return;
    }

    this.searchingAddress = true;
    this.localAddressResults = [];

    fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=5&q=${encodeURIComponent(term)}`)
      .then((response) => {
        if (!response.ok) {
          throw new Error('Falha na busca de endereço.');
        }

        return response.json() as Promise<AddressSearchResult[]>;
      })
      .then((results) => {
        this.searchingAddress = false;
        this.localAddressResults = results;
        if (results.length === 0) {
          this.toastr.info('Nenhum endereço encontrado.');
        }
      })
      .catch(() => {
        this.searchingAddress = false;
        this.toastr.error('Não foi possível pesquisar o endereço.');
      });
  }

  selectLocalAddress(result: AddressSearchResult): void {
    const latitude = Number(result.lat);
    const longitude = Number(result.lon);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      this.toastr.warning('O endereço selecionado não possui coordenadas válidas.');
      return;
    }

    this.localAddressTerm = result.display_name;
    this.localAddressResults = [];
    this.setLocalCoordinates(latitude, longitude);
  }

  setLocalFromMap(event: MouseEvent): void {
    if (this.localMapDragStart?.moved) {
      return;
    }

    const eventTarget = event.target as HTMLElement;
    if (eventTarget.closest('a')) {
      return;
    }

    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    this.updateLocalMapSize(rect);

    const centerPixel = this.projectToPixel(this.localMapCenterLatitude, this.localMapCenterLongitude, this.localMapZoom);
    const clickedX = centerPixel.x + event.clientX - rect.left - this.localMapWidth / 2;
    const clickedY = centerPixel.y + event.clientY - rect.top - this.localMapHeight / 2;
    const coordinates = this.unprojectPixel(clickedX, clickedY, this.localMapZoom);

    this.setLocalCoordinates(coordinates.latitude, coordinates.longitude);
  }

  beginLocalMapDrag(event: PointerEvent): void {
    if (!this.canManageCurrentComissao || event.button !== 0) {
      return;
    }

    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    this.updateLocalMapSize(rect);

    const centerPixel = this.projectToPixel(this.localMapCenterLatitude, this.localMapCenterLongitude, this.localMapZoom);
    this.localMapDragStart = {
      pointerId: event.pointerId,
      clientX: event.clientX,
      clientY: event.clientY,
      centerX: centerPixel.x,
      centerY: centerPixel.y,
      moved: false,
    };

    target.setPointerCapture(event.pointerId);
    event.preventDefault();
  }

  dragLocalMap(event: PointerEvent): void {
    if (!this.localMapDragStart || this.localMapDragStart.pointerId !== event.pointerId) {
      return;
    }

    const deltaX = event.clientX - this.localMapDragStart.clientX;
    const deltaY = event.clientY - this.localMapDragStart.clientY;
    if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) {
      this.localMapDragStart.moved = true;
    }

    const coordinates = this.unprojectPixel(
      this.localMapDragStart.centerX - deltaX,
      this.localMapDragStart.centerY - deltaY,
      this.localMapZoom
    );

    this.localForm = {
      ...this.localForm,
      latitude: coordinates.latitude,
      longitude: coordinates.longitude,
    };
    this.localMapCenterLatitude = coordinates.latitude;
    this.localMapCenterLongitude = coordinates.longitude;
    this.localMapTiles = this.buildLocalMapTiles();
    event.preventDefault();
  }

  endLocalMapDrag(event: PointerEvent): void {
    if (!this.localMapDragStart || this.localMapDragStart.pointerId !== event.pointerId) {
      return;
    }

    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) {
      target.releasePointerCapture(event.pointerId);
    }

    setTimeout(() => {
      this.localMapDragStart = null;
    });
  }

  clearLocalCoordinates(): void {
    this.localForm = {
      ...this.localForm,
      latitude: null,
      longitude: null,
    };
  }

  getLocalMarkerLeft(): number {
    return 50;
  }

  getLocalMarkerTop(): number {
    return 50;
  }

  getLocalMembersSelectedCount(): number {
    return this.localForm.membroUsuarioIds.length;
  }

  onMemberTermChange(value: string): void {
    this.memberTerm = value;
    this.memberSearchChanged$.next(this.memberTerm.trim());
  }

  goToPreviousMemberPage(): void {
    if (this.memberPageNumber <= 1 || this.loadingMemberOptions) {
      return;
    }

    this.memberPageNumber -= 1;
    this.loadMemberOptions();
  }

  goToNextMemberPage(): void {
    if (this.memberPageNumber >= this.memberTotalPages || this.loadingMemberOptions) {
      return;
    }

    this.memberPageNumber += 1;
    this.loadMemberOptions();
  }

  get memberPageLabel(): string {
    if (this.memberTotalPages === 0) {
      return 'Página 0 de 0';
    }

    return `Página ${this.memberPageNumber} de ${this.memberTotalPages}`;
  }

  canEdit(item: Comissao): boolean {
    return this.authService.isAdmin || this.authService.session?.userId === item.presidenteId;
  }

  canView(item: Comissao): boolean {
    return this.authService.canAccessComissoesConsulta || this.canEdit(item);
  }

  goBackToList(): void {
    this.router.navigate(['/comissoes']);
  }

  private updateComissaoMembers(nextMembers: Array<{ usuarioId: string }>, onSuccess: () => void): void {
    if (!this.editingId) {
      return;
    }

    const payload: ComissaoPayload = {
      ano: this.comissaoEmEdicao?.ano ?? Number(this.form.ano),
      quantidadeItensEsperados: Number(this.form.quantidadeItensEsperados),
      status: this.comissaoEmEdicao?.status ?? this.form.status,
      presidenteId: this.comissaoEmEdicao?.presidenteId ?? this.form.presidenteId,
      membros: nextMembers.reduce<Array<{ usuarioId: string }>>((acc, item) => {
        if (!item.usuarioId || acc.some((current) => current.usuarioId === item.usuarioId)) {
          return acc;
        }

        acc.push({ usuarioId: item.usuarioId });
        return acc;
      }, []),
    };

    this.savingMembers = true;
    this.comissaoService.update(this.editingId, payload).subscribe({
      next: () => {
        this.form.membros = payload.membros;
        this.savingMembers = false;
        onSuccess();
      },
      error: (error) => {
        this.savingMembers = false;
        this.toastr.error(error?.error?.message ?? 'Não foi possível salvar os membros da comissão.');
      },
    });
  }

  private loadComissao(id: string, showErrors = true): void {
    this.loadingComissao = true;
    this.comissaoService.getById(id).subscribe({
      next: (item) => {
        this.comissaoEmEdicao = item;
        this.editingId = item.id;
        this.editingLocalId = null;
        this.syncComissaoCollections();
        this.form = {
          ano: item.ano,
          quantidadeItensEsperados: item.quantidadeItensEsperados,
          status: item.status,
          presidenteId: item.presidenteId,
          membros: item.membros.map((membro) => ({
            usuarioId: membro.usuarioId,
          })),
        };
        this.syncSelectedMembers();
        this.loadingComissao = false;
        this.loadItensInventariadosComissao();
        this.loadInconsistenciasInventario();
      },
      error: () => {
        this.loadingComissao = false;
        if (showErrors) {
          this.toastr.error('Não foi possível carregar a comissão.');
          this.router.navigate(['/comissoes']);
        }
      },
    });
  }

  private loadMemberOptions(): void {
    this.loadingMemberOptions = true;
    const params: PageParams = {
      pageNumber: this.memberPageNumber,
      pageSize: this.memberPageSize,
      term: this.memberTerm.trim(),
    };

    this.authService.getPagedInventarioUsers(params).subscribe({
      next: (data) => {
        this.memberOptions = data.items;
        this.memberPageNumber = data.pageNumber;
        this.memberTotalCount = data.totalCount;
        this.memberTotalPages = data.totalPages;
        this.loadingMemberOptions = false;
      },
      error: () => {
        this.loadingMemberOptions = false;
        this.toastr.error('Não foi possível carregar os usuários para adicionar na comissão.');
      },
    });
  }

  private createEmptyForm(): ComissaoPayload {
    return {
      ano: new Date().getFullYear(),
      quantidadeItensEsperados: 0,
      status: 'Inativa',
      presidenteId: '',
      membros: [],
    };
  }

  private formatReportDate(value: string | null | undefined): string {
    if (!value) {
      return '-';
    }

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString('pt-BR');
  }

  private formatFileDateTime(date: Date): string {
    const pad = (value: number): string => value.toString().padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
  }

  private createEmptyLocalForm(): { nome: string; localSuperiorId: string | null; latitude: number | null; longitude: number | null; membroUsuarioIds: string[] } {
    return {
      nome: '',
      localSuperiorId: null,
      latitude: null,
      longitude: null,
      membroUsuarioIds: [],
    };
  }

  private syncComissaoCollections(): void {
    if (!this.editingId) {
      this.locaisDaComissaoEmEdicao = [];
      return;
    }

    const locaisDaComissao = this.locais.filter((item) => item.comissaoId === this.editingId);
    const locaisPorSuperior = new Map<string | null, Local[]>();
    const ids = new Set(locaisDaComissao.map((item) => item.id));

    locaisDaComissao.forEach((local) => {
      const localSuperiorId = local.localSuperiorId && ids.has(local.localSuperiorId)
        ? local.localSuperiorId
        : null;
      const locaisSubordinados = locaisPorSuperior.get(localSuperiorId) ?? [];
      locaisSubordinados.push(local);
      locaisPorSuperior.set(localSuperiorId, locaisSubordinados);
    });

    locaisPorSuperior.forEach((locais) => locais.sort((a, b) => a.nome.localeCompare(b.nome)));

    const locaisOrdenados: Local[] = [];
    const adicionados = new Set<string>();
    const adicionarLocal = (local: Local): void => {
      if (adicionados.has(local.id)) {
        return;
      }

      adicionados.add(local.id);
      locaisOrdenados.push(local);
      (locaisPorSuperior.get(local.id) ?? []).forEach(adicionarLocal);
    };

    (locaisPorSuperior.get(null) ?? []).forEach(adicionarLocal);
    locaisDaComissao.forEach(adicionarLocal);
    this.locaisDaComissaoEmEdicao = locaisOrdenados;

    if (locaisOrdenados.length > 0 && this.collapsedLocalsInitializedForCommissionId !== this.editingId) {
      this.collapsedLocalIds.clear();
      locaisOrdenados
        .filter((local) => (locaisPorSuperior.get(local.id) ?? []).length > 0)
        .forEach((local) => this.collapsedLocalIds.add(local.id));
      this.collapsedLocalsInitializedForCommissionId = this.editingId;
    }

    this.collapsedLocalIds.forEach((id) => {
      if (!ids.has(id)) {
        this.collapsedLocalIds.delete(id);
      }
    });
  }

  private syncSelectedMembers(): void {
    if (!this.comissaoEmEdicao) {
      this.selectedMembers = [];
      return;
    }

    this.selectedMembers = this.comissaoEmEdicao.membros
      .filter((usuario) => this.form.membros.some((membro) => membro.usuarioId === usuario.usuarioId))
      .map((usuario) => ({
        id: usuario.usuarioId,
        nome: usuario.nome,
        cpf: usuario.cpf,
        email: '',
        status: 'Ativo',
        mustChangePassword: false,
        permissoes: ['Inventario'],
      }));
  }

  private setLocalCoordinates(latitude: number, longitude: number): void {
    this.localForm = {
      ...this.localForm,
      latitude,
      longitude,
    };
    this.centerLocalMap(latitude, longitude);
  }

  private centerLocalMap(latitude: number, longitude: number): void {
    this.localMapCenterLatitude = latitude;
    this.localMapCenterLongitude = longitude;
    this.localMapTiles = this.buildLocalMapTiles();
  }

  private buildLocalMapTiles(): LocalMapTile[] {
    const centerPixel = this.projectToPixel(this.localMapCenterLatitude, this.localMapCenterLongitude, this.localMapZoom);
    const centerTileX = Math.floor(centerPixel.x / 256);
    const centerTileY = Math.floor(centerPixel.y / 256);
    const maxTile = 2 ** this.localMapZoom;
    const tiles: LocalMapTile[] = [];

    for (let row = -2; row <= 2; row += 1) {
      for (let col = -2; col <= 2; col += 1) {
        const tileX = centerTileX + col;
        const tileY = centerTileY + row;
        if (tileY < 0 || tileY >= maxTile) {
          continue;
        }

        const wrappedTileX = ((tileX % maxTile) + maxTile) % maxTile;
        tiles.push({
          url: `https://tile.openstreetmap.org/${this.localMapZoom}/${wrappedTileX}/${tileY}.png`,
          left: this.localMapWidth / 2 + tileX * 256 - centerPixel.x,
          top: this.localMapHeight / 2 + tileY * 256 - centerPixel.y,
        });
      }
    }

    return tiles;
  }

  private updateLocalMapSize(rect: DOMRect): void {
    this.localMapWidth = rect.width || this.localMapWidth;
    this.localMapHeight = rect.height || this.localMapHeight;
  }

  private projectToTile(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
    const scale = 2 ** zoom;
    const sinLatitude = Math.sin(latitude * Math.PI / 180);

    return {
      x: scale * ((longitude + 180) / 360),
      y: scale * (0.5 - Math.log((1 + sinLatitude) / (1 - sinLatitude)) / (4 * Math.PI)),
    };
  }

  private projectToPixel(latitude: number, longitude: number, zoom: number): { x: number; y: number } {
    const tile = this.projectToTile(latitude, longitude, zoom);

    return {
      x: tile.x * 256,
      y: tile.y * 256,
    };
  }

  private unprojectPixel(x: number, y: number, zoom: number): { latitude: number; longitude: number } {
    const scale = 2 ** zoom;
    const longitude = x / 256 / scale * 360 - 180;
    const latitudeRadians = Math.atan(Math.sinh(Math.PI * (1 - 2 * y / 256 / scale)));

    return {
      latitude: latitudeRadians * 180 / Math.PI,
      longitude,
    };
  }
}
