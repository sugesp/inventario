namespace Domain.Model;

public class ItemInventariado : BaseEntity
{
    public string TombamentoNovo { get; set; } = string.Empty;
    public string TombamentoAntigo { get; set; } = string.Empty;
    public string Descricao { get; set; } = string.Empty;
    public Guid LocalId { get; set; }
    public Guid UsuarioId { get; set; }
    public Guid? ComissaoId { get; set; }
    public string Status { get; set; } = string.Empty;
    public string EstadoConservacao { get; set; } = string.Empty;
    public string JustificativaInservivel { get; set; } = string.Empty;
    public string Observacao { get; set; } = string.Empty;
    public bool IsVeiculo { get; set; }
    public string Placa { get; set; } = string.Empty;
    public string Chassi { get; set; } = string.Empty;
    public string PlacaSeguranca { get; set; } = string.Empty;
    public string Marca { get; set; } = string.Empty;
    public string Modelo { get; set; } = string.Empty;
    public decimal? Odometro { get; set; }
    public DateTime DataInventario { get; set; } = DateTime.UtcNow;
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public decimal? PrecisaoLocalizacao { get; set; }
    public bool LancadoEEstado { get; set; }
    public string? MotivoImpedimentoEEstado { get; set; }
    public Guid? ImpedidoEEstadoPorUsuarioId { get; set; }
    public string? MotivoUltimaReversaoImpedimentoEEstado { get; set; }
    public Guid? LancadoEEstadoPorUsuarioId { get; set; }
    public DateTime? LancadoEEstadoEm { get; set; }
    public string MotivoUltimaReversaoEEstado { get; set; } = string.Empty;
    public Guid? RevertidoEEstadoPorUsuarioId { get; set; }
    public DateTime? RevertidoEEstadoEm { get; set; }
    public string MotivoExclusao { get; set; } = string.Empty;
    public Guid? ExcluidoPorUsuarioId { get; set; }

    public Local? Local { get; set; }
    public Usuario? Usuario { get; set; }
    public Comissao? Comissao { get; set; }
    public Usuario? LancadoEEstadoPorUsuario { get; set; }
    public Usuario? RevertidoEEstadoPorUsuario { get; set; }
    public Usuario? ExcluidoPorUsuario { get; set; }
    public ICollection<ItemInventarioFoto> Fotos { get; set; } = new List<ItemInventarioFoto>();
    public ICollection<ItemInventariadoMovimentacaoLocal> MovimentacoesLocal { get; set; } = new List<ItemInventariadoMovimentacaoLocal>();
}
