import { ChangeDetectorRef, Component, ElementRef, ViewChild } from '@angular/core';
import { ToastrService } from 'ngx-toastr';
import { Transferencia } from '../../contracts/transferencia.model';

@Component({
  selector: 'app-termo-transferencia',
  templateUrl: './termo-transferencia.component.html',
  styleUrl: './termo-transferencia.component.scss',
})
export class TermoTransferenciaComponent {
  @ViewChild('dialog', { static: true }) private dialog!: ElementRef<HTMLDialogElement>;

  transferencia: Transferencia | null = null;

  constructor(
    private readonly changeDetector: ChangeDetectorRef,
    private readonly toastr: ToastrService
  ) {}

  disponivel(transferencia: Transferencia | null): boolean {
    const status = (transferencia?.status ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase();

    return !!transferencia && status !== 'cancelada' && transferencia.itens.length > 0;
  }

  abrir(transferencia: Transferencia): void {
    this.transferencia = transferencia;
    // Aguarda o dropdown fechar e devolver o foco ao botão de ações.
    queueMicrotask(() => {
      this.changeDetector.detectChanges();
      this.dialog.nativeElement.showModal();
    });
  }

  async copiarTermo(termo: HTMLElement): Promise<void> {
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([termo.outerHTML], { type: 'text/html' }),
          'text/plain': new Blob([termo.innerText], { type: 'text/plain' }),
        }),
      ]);
      this.toastr.success('Termo copiado. Cole no editor do SEI com Ctrl+V.');
    } catch {
      const selection = window.getSelection();
      const range = document.createRange();
      range.selectNode(termo);
      selection?.removeAllRanges();
      selection?.addRange(range);
      this.toastr.warning('Selecione e copie o termo com Ctrl+C. Depois, cole no editor do SEI com Ctrl+V.');
    }
  }
}
