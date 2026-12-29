namespace Domain.Model;

public class Transferencia : BaseEntity
{
    public Guid UnidadeAdministrativaDestinoId { get; set; }
    public Guid CriadoPorUsuarioId { get; set; }
    public Guid? FinalizadoPorUsuarioId { get; set; }
    public string ResponsavelDestino { get; set; } = string.Empty;
    public string? GerenteCoordenador { get; set; }
    public string? ResponsavelDevolucao { get; set; }
    public string IdSeiTermo { get; set; } = string.Empty;
    public DateTime? DataEntrega { get; set; }
    public string Status { get; set; } = string.Empty;
    public string Situacao { get; set; } = "CEDIDO";
    public string Observacao { get; set; } = string.Empty;

    public UnidadeAdministrativa? UnidadeAdministrativaDestino { get; set; }
    public Usuario? CriadoPorUsuario { get; set; }
    public Usuario? FinalizadoPorUsuario { get; set; }
    public ICollection<TransferenciaItem> Itens { get; set; } = new List<TransferenciaItem>();
}
