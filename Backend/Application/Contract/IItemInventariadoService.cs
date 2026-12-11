using Application.DTO.ItemInventariado;
using Microsoft.AspNetCore.Http;

namespace Application.Contract;

public interface IItemInventariadoService
{
    Task<IEnumerable<ItemInventariadoDto>> GetAllAsync(
        Guid usuarioAutenticadoId,
        bool usuarioAdministrador,
        CancellationToken cancellationToken = default
    );
    Task<IEnumerable<ItemInventariadoDto>> GetDeletedAsync(
        Guid usuarioAutenticadoId,
        bool usuarioAdministradorOuControleInterno,
        CancellationToken cancellationToken = default
    );
    Task<IEnumerable<ItemInventariadoMovimentacaoLocalDto>> GetLocalMovementsAsync(
        Guid usuarioAutenticadoId,
        bool usuarioAdministradorOuControleInterno,
        CancellationToken cancellationToken = default
    );
    Task<ItemInventariadoDto?> GetByIdAsync(Guid id, CancellationToken cancellationToken = default);
    Task<IEnumerable<InconsistenciaInventarioDto>> GetInconsistenciasAsync(
        Guid usuarioAutenticadoId,
        bool usuarioAdministradorOuControleInterno,
        CancellationToken cancellationToken = default
    );
    Task<ConsultaPublicaBemDto?> ConsultarResumoPublicoAsync(string tombamento, CancellationToken cancellationToken = default);
    Task<ConsultaTombamentoDto> ConsultarTombamentoAsync(string tombamento, CancellationToken cancellationToken = default);
    Task<bool> ExisteTombamentoNoLocalAsync(
        string tombamento,
        Guid localId,
        CancellationToken cancellationToken = default
    );
    Task<(Stream Stream, string ContentType, string FileName)?> GetFotoAsync(
        Guid itemId,
        Guid fotoId,
        CancellationToken cancellationToken = default
    );
    Task<ItemInventariadoDto> CreateAsync(
        ItemInventariadoFormDto dto,
        IEnumerable<IFormFile> fotos,
        Guid usuarioAutenticadoId,
        bool usuarioAdministrador,
        CancellationToken cancellationToken = default
    );
    Task<ItemInventariadoDto?> UpdateAsync(
        Guid id,
        ItemInventariadoFormDto dto,
        IEnumerable<IFormFile> novasFotos,
        bool usuarioAdministrador,
        CancellationToken cancellationToken = default
    );
    Task<ItemInventariadoDto?> MarcarLancamentoEEstadoAsync(
        Guid id,
        bool lancado,
        Guid usuarioId,
        string? justificativa,
        bool usuarioAdministrador,
        CancellationToken cancellationToken = default,
        bool? impedido = null
    );
    Task<bool> DeleteAsync(
        Guid id,
        string justificativa,
        Guid usuarioId,
        bool usuarioAdministrador,
        CancellationToken cancellationToken = default
    );
    Task<ItemInventariadoDto?> MoveToLocalAsync(
        Guid id,
        ItemInventariadoMoverLocalDto dto,
        Guid usuarioId,
        bool usuarioAdministrador,
        CancellationToken cancellationToken = default
    );
}
