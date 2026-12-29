namespace Application.DTO.Transferencia;

public class TransferenciaDto
{
    public Guid Id { get; set; }
    public Guid UnidadeAdministrativaDestinoId { get; set; }
    public string UnidadeAdministrativaDestinoNome { get; set; } = string.Empty;
    public string UnidadeAdministrativaDestinoSigla { get; set; } = string.Empty;
    public Guid CriadoPorUsuarioId { get; set; }
    public string CriadoPorUsuarioNome { get; set; } = string.Empty;
    public Guid? FinalizadoPorUsuarioId { get; set; }
    public string FinalizadoPorUsuarioNome { get; set; } = string.Empty;
    public string ResponsavelDestino { get; set; } = string.Empty;
    public string? GerenteCoordenador { get; set; }
    public string? ResponsavelDevolucao { get; set; }
    public string IdSeiTermo { get; set; } = string.Empty;
    public DateTime? DataEntrega { get; set; }
    public string Status { get; set; } = string.Empty;
    public string Situacao { get; set; } = string.Empty;
    public string Observacao { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
    public IReadOnlyCollection<TransferenciaItemDto> Itens { get; set; } = Array.Empty<TransferenciaItemDto>();
}
