using Application.Contract;
using Application.DTO.Comissao;
using Domain.Model;
using Microsoft.EntityFrameworkCore;
using Persistence.Context;

namespace Application.Services;

public class ComissaoService : IComissaoService
{
    private const string StatusAtiva = "Ativa";
    private const string StatusInativa = "Inativa";
    private readonly AppDbContext _context;
    private readonly record struct TotaisItensLocalizados(int Localizados, int Lancados, int Impedidos);

    public ComissaoService(AppDbContext context)
    {
        _context = context;
    }

    public async Task<IEnumerable<ComissaoDto>> GetAllAsync(CancellationToken cancellationToken = default)
    {
        var items = await QueryBase()
            .OrderByDescending(x => x.Ano)
            .ToListAsync(cancellationToken);

        var quantidadesPorComissao = await GetQuantidadesItensLocalizadosAsync(
            items.Select(x => x.Id),
            cancellationToken
        );

        return items.Select(item => MapToDto(
            item,
            quantidadesPorComissao.GetValueOrDefault(item.Id)
        ));
    }

    public async Task<ComissaoDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await QueryBase()
            .FirstOrDefaultAsync(x => x.Id == id, cancellationToken);

        if (entity is null)
        {
            return null;
        }

        var quantidadeItensLocalizados = await GetQuantidadeItensLocalizadosAsync(id, cancellationToken);
        return MapToDto(entity, quantidadeItensLocalizados);
    }

    public async Task<ComissaoDto?> GetActiveAsync(CancellationToken cancellationToken = default)
    {
        var entity = await QueryBase()
            .FirstOrDefaultAsync(x => x.Status == StatusAtiva, cancellationToken);

        if (entity is null)
        {
            return null;
        }

        var quantidadeItensLocalizados = await GetQuantidadeItensLocalizadosAsync(entity.Id, cancellationToken);
        return MapToDto(entity, quantidadeItensLocalizados);
    }

    public async Task<ComissaoEstatisticasDto?> GetEstatisticasAsync(Guid id, CancellationToken cancellationToken = default)
    {
        if (!await _context.Comissoes.AnyAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken))
        {
            return null;
        }

        var itens = await _context.ItensInventariados
            .AsNoTracking()
            .Where(x => x.ComissaoId == id && x.DeletedAt == null)
            .Select(x => new
            {
                x.Id,
                x.CreatedAt,
                x.TombamentoNovo,
                x.UsuarioId,
                x.LancadoEEstado,
                x.LancadoEEstadoPorUsuarioId,
                Impedido = x.MotivoImpedimentoEEstado != null,
                x.ImpedidoEEstadoPorUsuarioId
            })
            .ToListAsync(cancellationToken);

        var localizacoes = itens
            .Select(x => new { Item = x, Tombamento = NormalizeTombamento(x.TombamentoNovo) })
            .Where(x => x.Tombamento.Length > 0)
            .GroupBy(x => x.Tombamento)
            .Select(g => g.OrderBy(x => x.Item.CreatedAt).ThenBy(x => x.Item.Id).First().Item.UsuarioId)
            .GroupBy(id => id)
            .ToArray();

        var registrosEEstado = itens
            .Where(x => x.LancadoEEstado || x.Impedido)
            .GroupBy(x => x.LancadoEEstado ? x.LancadoEEstadoPorUsuarioId : x.ImpedidoEEstadoPorUsuarioId)
            .ToArray();

        var usuarioIds = localizacoes.Select(g => g.Key)
            .Concat(registrosEEstado.Where(g => g.Key.HasValue).Select(g => g.Key!.Value))
            .Distinct()
            .ToArray();
        var nomes = await _context.Usuarios
            .Where(x => usuarioIds.Contains(x.Id))
            .ToDictionaryAsync(x => x.Id, x => x.Nome, cancellationToken);

        return new ComissaoEstatisticasDto(
            registrosEEstado.Select(g => new ComissaoRankingEEstadoDto(
                g.Key is Guid usuarioId ? nomes.GetValueOrDefault(usuarioId, "Usuário não encontrado") : "Autoria não registrada",
                g.Count(x => x.LancadoEEstado),
                g.Count(x => !x.LancadoEEstado && x.Impedido)))
                .OrderByDescending(x => x.Total)
                .ThenBy(x => x.Nome)
                .ToArray(),
            localizacoes.Select(g => new ComissaoRankingLocalizacaoDto(
                nomes.GetValueOrDefault(g.Key, "Usuário não encontrado"),
                g.Count()))
                .OrderByDescending(x => x.Localizados)
                .ThenBy(x => x.Nome)
                .ToArray());
    }

    public Task<bool> IsPresidentAsync(Guid comissaoId, Guid usuarioId, CancellationToken cancellationToken = default)
    {
        return _context.Comissoes.AnyAsync(
            x => x.Id == comissaoId && x.PresidenteId == usuarioId && x.DeletedAt == null,
            cancellationToken
        );
    }

    public async Task<ComissaoDto> CreateAsync(ComissaoCreateUpdateDto dto, CancellationToken cancellationToken = default)
    {
        var membros = await ValidateAsync(dto, null, cancellationToken);

        var entity = new Comissao
        {
            Ano = dto.Ano,
            QuantidadeItensEsperados = dto.QuantidadeItensEsperados,
            Status = NormalizeStatus(dto.Status),
            PresidenteId = dto.PresidenteId,
            Membros = membros
                .Select(membro => new ComissaoMembro
                {
                    UsuarioId = membro.UsuarioId
                })
                .ToList()
        };

        _context.Comissoes.Add(entity);
        await _context.SaveChangesAsync(cancellationToken);

        return (await GetByIdAsync(entity.Id, cancellationToken))!;
    }

    public async Task<ComissaoDto?> UpdateAsync(Guid id, ComissaoCreateUpdateDto dto, bool usuarioAdministrador, CancellationToken cancellationToken = default)
    {
        var entity = await _context.Comissoes
            .Include(x => x.Membros)
            .FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken);

        if (entity is null)
        {
            return null;
        }

        var effectiveDto = usuarioAdministrador
            ? dto
            : new ComissaoCreateUpdateDto
            {
                Ano = entity.Ano,
                QuantidadeItensEsperados = dto.QuantidadeItensEsperados,
                Status = entity.Status,
                PresidenteId = entity.PresidenteId,
                Membros = dto.Membros
            };

        var membros = await ValidateAsync(effectiveDto, id, cancellationToken);

        entity.Ano = effectiveDto.Ano;
        entity.QuantidadeItensEsperados = effectiveDto.QuantidadeItensEsperados;
        entity.Status = NormalizeStatus(effectiveDto.Status);
        entity.PresidenteId = effectiveDto.PresidenteId;

        var emissores = entity.Membros.Where(x => x.DeletedAt == null && x.PodeEmitirLaudo)
            .Select(x => x.UsuarioId).ToHashSet();

        try
        {
            await using var transaction = await _context.Database.BeginTransactionAsync(cancellationToken);

            _context.ComissoesMembros.RemoveRange(entity.Membros);
            await _context.SaveChangesAsync(cancellationToken);

            var novosMembros = membros
                .Select(membro => new ComissaoMembro
                {
                    ComissaoId = entity.Id,
                    UsuarioId = membro.UsuarioId,
                    PodeEmitirLaudo = emissores.Contains(membro.UsuarioId)
                })
                .ToList();

            _context.ComissoesMembros.AddRange(novosMembros);
            await _context.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch (DbUpdateException ex)
        {
            throw new InvalidOperationException(
                "Não foi possível salvar a comissão. Atualize a página e tente novamente.",
                ex
            );
        }

        return await GetByIdAsync(entity.Id, cancellationToken);
    }

    public async Task<bool> DeleteAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var entity = await _context.Comissoes
            .Include(x => x.Membros.Where(m => m.DeletedAt == null))
            .Include(x => x.ItensInventariados.Where(i => i.DeletedAt == null))
            .FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken);

        if (entity is null)
        {
            return false;
        }

        if (await _context.LaudosTecnicos.AnyAsync(x => x.ComissaoId == id, cancellationToken))
        {
            throw new InvalidOperationException("Esta comissão possui laudos vinculados e não pode ser excluída.");
        }

        if (entity.ItensInventariados.Any())
        {
            throw new InvalidOperationException("Esta comissão já possui itens inventariados vinculados e não pode ser excluída.");
        }

        _context.ComissoesMembros.RemoveRange(entity.Membros);
        _context.Comissoes.Remove(entity);

        return await _context.SaveChangesAsync(cancellationToken) > 0;
    }

    public Task<bool> PodeEmitirLaudoAsync(Guid comissaoId, Guid usuarioId, CancellationToken cancellationToken = default)
    {
        return _context.ComissoesMembros.AnyAsync(x =>
            x.ComissaoId == comissaoId && x.UsuarioId == usuarioId && x.PodeEmitirLaudo
            && x.DeletedAt == null && x.Comissao!.DeletedAt == null
            && x.Usuario!.DeletedAt == null && x.Usuario.Status == "Ativo", cancellationToken);
    }

    public async Task<ComissaoDto?> UpdateLaudoMembrosAsync(Guid id, IReadOnlyCollection<Guid> usuarioIds, CancellationToken cancellationToken = default)
    {
        var entity = await _context.Comissoes.Include(x => x.Membros)
            .FirstOrDefaultAsync(x => x.Id == id && x.DeletedAt == null, cancellationToken);
        if (entity is null)
        {
            return null;
        }

        var ids = usuarioIds.ToHashSet();
        var membros = entity.Membros.Where(x => x.DeletedAt == null).ToList();
        if (ids.Except(membros.Select(x => x.UsuarioId)).Any())
        {
            throw new InvalidOperationException("Selecione somente membros desta comissão.");
        }

        foreach (var membro in membros)
        {
            membro.PodeEmitirLaudo = ids.Contains(membro.UsuarioId);
        }

        await _context.SaveChangesAsync(cancellationToken);
        return await GetByIdAsync(id, cancellationToken);
    }

    private IQueryable<Comissao> QueryBase()
    {
        return _context.Comissoes
            .AsNoTracking()
            .Where(x => x.DeletedAt == null)
            .Include(x => x.Presidente)
            .Include(x => x.Membros.Where(m => m.DeletedAt == null))
                .ThenInclude(x => x.Usuario);
    }

    private async Task<List<ComissaoMembroSaveDto>> ValidateAsync(
        ComissaoCreateUpdateDto dto,
        Guid? comissaoId,
        CancellationToken cancellationToken
    )
    {
        if (dto.Ano < 2000 || dto.Ano > 9999)
        {
            throw new InvalidOperationException("Informe um ano válido para a comissão.");
        }

        if (dto.QuantidadeItensEsperados < 0)
        {
            throw new InvalidOperationException("A quantidade de itens esperados não pode ser negativa.");
        }

        if (dto.PresidenteId == Guid.Empty)
        {
            throw new InvalidOperationException("Informe o presidente da comissão.");
        }

        if (string.IsNullOrWhiteSpace(dto.Status))
        {
            throw new InvalidOperationException("Informe o status da comissão.");
        }

        var status = NormalizeStatus(dto.Status);
        var anoEmUso = await _context.Comissoes.AnyAsync(
            x => x.DeletedAt == null && x.Ano == dto.Ano && x.Id != comissaoId,
            cancellationToken
        );
        if (anoEmUso)
        {
            throw new InvalidOperationException("Já existe uma comissão cadastrada para este ano.");
        }

        if (status == StatusAtiva)
        {
            var outraAtiva = await _context.Comissoes.AnyAsync(
                x => x.DeletedAt == null && x.Status == StatusAtiva && x.Id != comissaoId,
                cancellationToken
            );
            if (outraAtiva)
            {
                throw new InvalidOperationException("Já existe uma comissão ativa. Desative a atual antes de ativar outra.");
            }
        }

        var membros = (dto.Membros ?? new List<ComissaoMembroSaveDto>())
            .Where(x => x.UsuarioId != Guid.Empty)
            .GroupBy(x => x.UsuarioId)
            .Select(x => x.Last())
            .ToList();

        var membroIds = membros.Select(x => x.UsuarioId).ToHashSet();

        var usuariosValidos = await _context.Usuarios
            .AsNoTracking()
            .Where(x =>
                x.DeletedAt == null
                && x.Status == "Ativo"
                && (x.Id == dto.PresidenteId || membroIds.Contains(x.Id))
            )
            .Select(x => x.Id)
            .ToListAsync(cancellationToken);

        if (!usuariosValidos.Contains(dto.PresidenteId))
        {
            throw new InvalidOperationException("Presidente informado não encontrado ou inativo.");
        }

        if (membroIds.Except(usuariosValidos).Any())
        {
            throw new InvalidOperationException("Um ou mais membros informados não foram encontrados ou estão inativos.");
        }

        return membros;
    }

    private static string NormalizeStatus(string status)
    {
        var normalized = status.Trim();

        return normalized switch
        {
            "Ativa" => StatusAtiva,
            "Inativa" => StatusInativa,
            _ => throw new InvalidOperationException("Status da comissão inválido.")
        };
    }

    private async Task<Dictionary<Guid, TotaisItensLocalizados>> GetQuantidadesItensLocalizadosAsync(
        IEnumerable<Guid> comissaoIds,
        CancellationToken cancellationToken
    )
    {
        var ids = comissaoIds.Distinct().ToArray();
        if (ids.Length == 0)
        {
            return new Dictionary<Guid, TotaisItensLocalizados>();
        }

        var tombamentos = await _context.ItensInventariados
            .AsNoTracking()
            .Where(item =>
                item.DeletedAt == null
                && item.ComissaoId.HasValue
                && ids.Contains(item.ComissaoId.Value)
                && item.TombamentoNovo != string.Empty
            )
            .Select(item => new
            {
                ComissaoId = item.ComissaoId!.Value,
                item.TombamentoNovo,
                item.LancadoEEstado,
                Impedido = item.MotivoImpedimentoEEstado != null
            })
            .ToListAsync(cancellationToken);

        return tombamentos
            .Select(item => new
            {
                item.ComissaoId,
                Tombamento = NormalizeTombamento(item.TombamentoNovo),
                item.LancadoEEstado,
                item.Impedido
            })
            .Where(item => !string.IsNullOrWhiteSpace(item.Tombamento))
            .GroupBy(item => (item.ComissaoId, item.Tombamento))
            .Select(group => new
            {
                group.Key.ComissaoId,
                Lancado = group.Any(item => item.LancadoEEstado),
                Impedido = group.Any(item => item.Impedido)
            })
            .GroupBy(item => item.ComissaoId)
            .ToDictionary(
                group => group.Key,
                group => new TotaisItensLocalizados(
                    group.Count(),
                    group.Count(item => item.Lancado),
                    group.Count(item => !item.Lancado && item.Impedido))
            );
    }

    private async Task<TotaisItensLocalizados> GetQuantidadeItensLocalizadosAsync(
        Guid comissaoId,
        CancellationToken cancellationToken
    )
    {
        var quantidades = await GetQuantidadesItensLocalizadosAsync(new[] { comissaoId }, cancellationToken);
        return quantidades.GetValueOrDefault(comissaoId);
    }

    private static ComissaoDto MapToDto(Comissao entity, TotaisItensLocalizados totais)
    {
        var percentualProgresso = entity.QuantidadeItensEsperados > 0
            ? Math.Round((decimal)totais.Localizados / entity.QuantidadeItensEsperados * 100, 2)
            : 0;

        return new ComissaoDto
        {
            Id = entity.Id,
            Ano = entity.Ano,
            QuantidadeItensEsperados = entity.QuantidadeItensEsperados,
            QuantidadeItensLocalizados = totais.Localizados,
            QuantidadeItensLocalizadosLancados = totais.Lancados,
            QuantidadeItensLocalizadosImpedidos = totais.Impedidos,
            QuantidadeItensRestantes = Math.Max(0, entity.QuantidadeItensEsperados - totais.Localizados),
            PercentualProgresso = percentualProgresso,
            Status = entity.Status,
            PresidenteId = entity.PresidenteId,
            PresidenteNome = entity.Presidente?.Nome ?? string.Empty,
            Membros = entity.Membros
                .Where(x => x.DeletedAt == null)
                .OrderBy(x => x.Usuario!.Nome)
                .Select(x => new ComissaoMembroDto
                {
                    UsuarioId = x.UsuarioId,
                    PodeEmitirLaudo = x.PodeEmitirLaudo,
                    Nome = x.Usuario?.Nome ?? string.Empty,
                    Cpf = x.Usuario?.Cpf ?? string.Empty
                })
                .ToArray()
        };
    }

    private static string NormalizeTombamento(string value)
    {
        var digits = string.Concat(value.Where(char.IsDigit));
        if (string.IsNullOrWhiteSpace(digits))
        {
            return string.Empty;
        }

        if (digits.Length > 9)
        {
            digits = digits[..9];
        }

        return digits.PadLeft(9, '0');
    }
}
