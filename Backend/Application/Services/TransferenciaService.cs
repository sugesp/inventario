using Application.Contract;
using Application.DTO.Transferencia;
using Domain.Model;
using Microsoft.EntityFrameworkCore;
using Persistence.Context;
using System.Globalization;
using System.Text;

namespace Application.Services;

public class TransferenciaService : ITransferenciaService
{
    private const string StatusConcluida = "CONCLUÍDA";
    private static readonly string[] CondicoesValidas = ["SERVIVEL", "INSERVIVEL", "OBSOLETO", "DEFEITO"];

    private readonly AppDbContext _context;

    public TransferenciaService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<IEnumerable<TransferenciaDto>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        var entities = await QueryBase()
            .OrderByDescending(x => x.CreatedAt)
            .ThenByDescending(x => x.DataEntrega)
            .ToListAsync(cancellationToken);

        return entities.Select(MapToDto);
    }

    public async Task<TransferenciaDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await QueryBase()
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        return entity is null ? null : MapToDto(entity);
    }

    public async Task<TransferenciaDto> CreateAsync(TransferenciaSaveDto dto, Guid usuarioAutenticadoId, CancellationToken cancellationToken = default)
    {
        await ValidateAsync(dto, cancellationToken);

        var entity = new Transferencia
        {
            UnidadeAdministrativaDestinoId = dto.UnidadeAdministrativaDestinoId,
            CriadoPorUsuarioId = usuarioAutenticadoId,
            ResponsavelDestino = dto.ResponsavelDestino.Trim(),
            ResponsavelDevolucao = ResponsavelDaDevolucao(dto.Situacao, dto.ResponsavelDevolucao),
            GerenteCoordenador = GerenteCoordenadorDaCedencia(dto.Situacao, dto.GerenteCoordenador),
            IdSeiTermo = string.Empty,
            DataEntrega = null,
            Status = NormalizeStatus(dto.Status)!,
            Situacao = NormalizeSituacao(dto.Situacao)!,
            Observacao = dto.Observacao.Trim(),
            Itens = dto.Itens.Select(MapToEntity).ToList()
        };

        _context.Add(entity);
        await _context.SaveChangesAsync(cancellationToken);

        return (await GetByIdAsync(entity.Id, cancellationToken))!;
    }

    public async Task<TransferenciaDto?> UpdateAsync(Guid id, TransferenciaSaveDto dto, Guid usuarioAutenticadoId, CancellationToken cancellationToken = default)
    {
        await ValidateAsync(dto, cancellationToken);

        var entity = await _context.Set<Transferencia>()
            .Include(x => x.Itens.Where(item => item.DeletedAt == null))
            .FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken);

        if (entity is null)
        {
            return null;
        }

        if (IsConcluida(entity.Status))
        {
            throw new InvalidOperationException("Transferências concluídas não podem ser alteradas.");
        }

        if (string.Equals(NormalizeStatus(entity.Status), "CANCELADA", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Transferências canceladas não podem ser alteradas.");
        }

        entity.UnidadeAdministrativaDestinoId = dto.UnidadeAdministrativaDestinoId;
        entity.ResponsavelDestino = dto.ResponsavelDestino.Trim();
        entity.ResponsavelDevolucao = ResponsavelDaDevolucao(
            dto.Situacao,
            dto.ResponsavelDevolucao ?? entity.ResponsavelDevolucao);
        entity.GerenteCoordenador = GerenteCoordenadorDaCedencia(
            dto.Situacao,
            dto.GerenteCoordenador ?? entity.GerenteCoordenador);
        entity.Status = NormalizeStatus(dto.Status)!;
        entity.Situacao = NormalizeSituacao(dto.Situacao)!;
        entity.Observacao = dto.Observacao.Trim();

        foreach (var item in entity.Itens)
        {
            item.DeletedAt = DateTime.UtcNow;
        }

        foreach (var itemDto in dto.Itens)
        {
            var item = MapToEntity(itemDto);
            item.TransferenciaId = entity.Id;
            _context.Set<TransferenciaItem>().Add(item);
        }

        await _context.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(id, cancellationToken);
    }

    public async Task<TransferenciaDto?> ConcluirAsync(
        Guid id,
        TransferenciaConclusaoDto dto,
        Guid usuarioAutenticadoId,
        CancellationToken cancellationToken = default
    )
    {
        if (string.IsNullOrWhiteSpace(dto.IdSeiTermo))
        {
            throw new InvalidOperationException("Informe o ID SEI do termo para concluir a transferência.");
        }

        if (dto.IdSeiTermo.Trim().Length > 120)
        {
            throw new InvalidOperationException("O ID SEI do termo deve possuir no máximo 120 caracteres.");
        }

        if (!dto.DataEntrega.HasValue)
        {
            throw new InvalidOperationException("Informe a data de entrega para concluir a transferência.");
        }

        var entity = await _context.Set<Transferencia>()
            .Include(x => x.Itens.Where(item => item.DeletedAt == null))
            .FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken);

        if (entity is null)
        {
            return null;
        }

        if (IsConcluida(entity.Status))
        {
            throw new InvalidOperationException("Esta transferência já foi concluída.");
        }

        if (string.Equals(NormalizeStatus(entity.Status), "CANCELADA", StringComparison.OrdinalIgnoreCase))
        {
            throw new InvalidOperationException("Transferências canceladas não podem ser concluídas.");
        }

        if (entity.Itens.Count == 0)
        {
            throw new InvalidOperationException("Adicione ao menos um item antes de concluir a transferência.");
        }

        entity.IdSeiTermo = dto.IdSeiTermo.Trim();
        entity.DataEntrega = dto.DataEntrega.Value.Date;
        entity.Status = StatusConcluida;
        entity.FinalizadoPorUsuarioId = usuarioAutenticadoId;

        await _context.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(id, cancellationToken);
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await _context.Set<Transferencia>()
            .Include(x => x.Itens)
            .FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken);

        if (entity is null)
        {
            return false;
        }

        if (IsConcluida(entity.Status))
        {
            throw new InvalidOperationException("Transferências concluídas não podem ser excluídas.");
        }

        entity.DeletedAt = DateTime.UtcNow;
        entity.UpdatedAt = DateTime.UtcNow;
        foreach (var item in entity.Itens.Where(x => x.DeletedAt == null))
        {
            item.DeletedAt = DateTime.UtcNow;
        }

        return await _context.SaveChangesAsync(cancellationToken) > 0;
    }

    private IQueryable<Transferencia> QueryBase()
    {
        return _context.Set<Transferencia>()
            .AsNoTracking()
            .Where(x => x.DeletedAt == null)
            .Include(x => x.UnidadeAdministrativaDestino)
            .Include(x => x.CriadoPorUsuario)
            .Include(x => x.FinalizadoPorUsuario)
            .Include(x => x.Itens.Where(item => item.DeletedAt == null));
    }

    private async Task ValidateAsync(TransferenciaSaveDto dto, CancellationToken cancellationToken)
    {
        if (dto.UnidadeAdministrativaDestinoId == Guid.Empty)
        {
            throw new InvalidOperationException("Selecione a unidade administrativa de destino.");
        }

        var unidadeExiste = await _context.UnidadesAdministrativas.AnyAsync(
            x => x.Id == dto.UnidadeAdministrativaDestinoId && x.DeletedAt == null,
            cancellationToken
        );
        if (!unidadeExiste)
        {
            throw new InvalidOperationException("Unidade administrativa de destino não encontrada.");
        }

        if (string.IsNullOrWhiteSpace(dto.ResponsavelDestino))
        {
            throw new InvalidOperationException("Informe o responsável de destino.");
        }

        if (string.IsNullOrWhiteSpace(dto.Status) || NormalizeStatus(dto.Status) is null)
        {
            throw new InvalidOperationException("Selecione um status válido para a transferência.");
        }

        if (IsConcluida(dto.Status))
        {
            throw new InvalidOperationException("Conclua a transferência pela ação disponível na listagem.");
        }

        if (string.IsNullOrWhiteSpace(dto.Situacao) || NormalizeSituacao(dto.Situacao) is null)
        {
            throw new InvalidOperationException("Selecione uma situação válida para a transferência.");
        }

        if (GerenteCoordenadorDaCedencia(dto.Situacao, dto.GerenteCoordenador)?.Length > 200)
        {
            throw new InvalidOperationException("O nome do gerente/coordenador deve possuir no máximo 200 caracteres.");
        }

        if (ResponsavelDaDevolucao(dto.Situacao, dto.ResponsavelDevolucao)?.Length > 200)
        {
            throw new InvalidOperationException("O nome do responsável pela devolução deve possuir no máximo 200 caracteres.");
        }

        if (dto.Itens.Count == 0)
        {
            throw new InvalidOperationException("Adicione ao menos um item à transferência.");
        }

        var tombamentos = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var item in dto.Itens)
        {
            if (string.IsNullOrWhiteSpace(item.Descricao))
            {
                throw new InvalidOperationException("Todos os itens da transferência precisam ter descrição.");
            }

            if (string.IsNullOrWhiteSpace(item.Condicao) || NormalizeCondicao(item.Condicao) is null)
            {
                throw new InvalidOperationException("Todos os itens precisam ter uma condição válida.");
            }

            var chave = $"{NormalizeDigits(item.TombamentoNovo)}|{item.Descricao.Trim().ToUpperInvariant()}";
            if (!tombamentos.Add(chave))
            {
                throw new InvalidOperationException("Há itens duplicados na transferência.");
            }
        }
    }

    private TransferenciaItem MapToEntity(TransferenciaItemSaveDto dto)
    {
        return new TransferenciaItem
        {
            TombamentoNovo = FormatTombamento(dto.TombamentoNovo),
            TombamentoAntigo = dto.TombamentoAntigo.Trim(),
            Descricao = dto.Descricao.Trim(),
            Condicao = NormalizeCondicao(dto.Condicao)!,
            Observacao = dto.Observacao.Trim()
        };
    }

    private static TransferenciaDto MapToDto(Transferencia entity)
    {
        return new TransferenciaDto
        {
            Id = entity.Id,
            UnidadeAdministrativaDestinoId = entity.UnidadeAdministrativaDestinoId,
            UnidadeAdministrativaDestinoNome = entity.UnidadeAdministrativaDestino?.Nome ?? string.Empty,
            UnidadeAdministrativaDestinoSigla = entity.UnidadeAdministrativaDestino?.Sigla ?? string.Empty,
            CriadoPorUsuarioId = entity.CriadoPorUsuarioId,
            CriadoPorUsuarioNome = entity.CriadoPorUsuario?.Nome ?? string.Empty,
            FinalizadoPorUsuarioId = entity.FinalizadoPorUsuarioId,
            FinalizadoPorUsuarioNome = entity.FinalizadoPorUsuario?.Nome ?? string.Empty,
            ResponsavelDestino = entity.ResponsavelDestino,
            ResponsavelDevolucao = entity.ResponsavelDevolucao,
            GerenteCoordenador = entity.GerenteCoordenador,
            IdSeiTermo = entity.IdSeiTermo,
            DataEntrega = entity.DataEntrega,
            Status = NormalizeStatus(entity.Status) ?? entity.Status,
            Situacao = NormalizeSituacao(entity.Situacao) ?? entity.Situacao,
            Observacao = entity.Observacao,
            CreatedAt = entity.CreatedAt,
            UpdatedAt = entity.UpdatedAt,
            Itens = entity.Itens
                .Where(x => x.DeletedAt == null)
                .OrderBy(x => x.CreatedAt)
                .Select(x => new TransferenciaItemDto
                {
                    Id = x.Id,
                    TombamentoNovo = x.TombamentoNovo,
                    TombamentoAntigo = x.TombamentoAntigo,
                    Descricao = x.Descricao,
                    Condicao = x.Condicao,
                    Observacao = x.Observacao
                })
                .ToArray()
        };
    }

    private static string? NormalizeStatus(string? status)
    {
        if (string.IsNullOrWhiteSpace(status))
        {
            return null;
        }

        var normalized = RemoveDiacritics(status).Trim().ToUpperInvariant();
        return normalized switch
        {
            "PENDENTE" => "PENDENTE",
            "RASCUNHO" => "PENDENTE",
            "EM SEPARACAO" => "PENDENTE",
            "AGUARDANDO CONCLUSAO" => "PENDENTE",
            "AGUARDANDO ASSINATURA" => "PENDENTE",
            "CONCLUIDA" => StatusConcluida,
            "CANCELADA" => "CANCELADA",
            _ => null
        };
    }

    private static bool IsConcluida(string? status)
    {
        return string.Equals(NormalizeStatus(status), StatusConcluida, StringComparison.OrdinalIgnoreCase);
    }

    private static string? ResponsavelDaDevolucao(string situacao, string? nome)
    {
        return NormalizeSituacao(situacao) == "DEVOLVIDO" && !string.IsNullOrWhiteSpace(nome)
            ? nome.Trim()
            : null;
    }

    private static string? GerenteCoordenadorDaCedencia(string situacao, string? nome)
    {
        return NormalizeSituacao(situacao) == "CEDIDO" && !string.IsNullOrWhiteSpace(nome)
            ? nome.Trim()
            : null;
    }

    private static string? NormalizeSituacao(string? situacao)
    {
        if (string.IsNullOrWhiteSpace(situacao))
        {
            return null;
        }

        return RemoveDiacritics(situacao).Trim().ToUpperInvariant() switch
        {
            "CEDIDO" => "CEDIDO",
            "DEVOLVIDO" => "DEVOLVIDO",
            _ => null
        };
    }

    private static string? NormalizeCondicao(string? condicao)
    {
        if (string.IsNullOrWhiteSpace(condicao))
        {
            return null;
        }

        var normalized = RemoveDiacritics(condicao).Trim().ToUpperInvariant();
        return normalized switch
        {
            "SERVIVEL" => "SERVÍVEL",
            "INSERVIVEL" => "INSERVÍVEL",
            "OBSOLETO" => "OBSOLETO",
            "DEFEITO" => "DEFEITO",
            _ => null
        };
    }

    private static string NormalizeDigits(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return string.Empty;
        }

        return new string(value.Where(char.IsDigit).ToArray());
    }

    private static string FormatTombamento(string? value)
    {
        var digits = NormalizeDigits(value);
        if (digits.Length <= 3)
        {
            return digits;
        }

        if (digits.Length <= 6)
        {
            return $"{digits[..3]}.{digits[3..]}";
        }

        digits = digits[..Math.Min(9, digits.Length)];
        return $"{digits[..3]}.{digits.Substring(3, 3)}.{digits[6..]}";
    }

    private static string RemoveDiacritics(string value)
    {
        var normalized = value.Normalize(NormalizationForm.FormD);
        var buffer = normalized.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark);
        return new string(buffer.ToArray()).Normalize(NormalizationForm.FormC);
    }
}
