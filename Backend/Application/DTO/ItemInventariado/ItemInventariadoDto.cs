namespace Application.DTO.ItemInventariado;

public class ItemInventariadoDto
{
    public Guid Id { get; set; }
    public string TombamentoNovo { get; set; } = string.Empty;
    public string TombamentoAntigo { get; set; } = string.Empty;
    public string Descricao { get; set; } = string.Empty;
    public Guid LocalId { get; set; }
    public string LocalNome { get; set; } = string.Empty;
    public IReadOnlyCollection<string> LocalMembrosNomes { get; set; } = Array.Empty<string>();
    public decimal? LocalLatitude { get; set; }
    public decimal? LocalLongitude { get; set; }
    public Guid UsuarioId { get; set; }
    public string UsuarioNome { get; set; } = string.Empty;
    public Guid? ComissaoId { get; set; }
    public int? ComissaoAno { get; set; }
    public string? ComissaoStatus { get; set; }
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
    public DateTime DataInventario { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }
    public decimal? PrecisaoLocalizacao { get; set; }
    public bool LancadoEEstado { get; set; }
    public string? MotivoImpedimentoEEstado { get; set; }
    public string? MotivoUltimaReversaoImpedimentoEEstado { get; set; }
    public Guid? LancadoEEstadoPorUsuarioId { get; set; }
    public string? LancadoEEstadoPorUsuarioNome { get; set; }
    public DateTime? LancadoEEstadoEm { get; set; }
    public string MotivoUltimaReversaoEEstado { get; set; } = string.Empty;
    public Guid? RevertidoEEstadoPorUsuarioId { get; set; }
    public string? RevertidoEEstadoPorUsuarioNome { get; set; }
    public DateTime? RevertidoEEstadoEm { get; set; }
    public string MotivoExclusao { get; set; } = string.Empty;
    public Guid? ExcluidoPorUsuarioId { get; set; }
    public string? ExcluidoPorUsuarioNome { get; set; }
    public DateTime? ExcluidoEm { get; set; }
    public IReadOnlyCollection<ItemInventarioFotoDto> Fotos { get; set; } = Array.Empty<ItemInventarioFotoDto>();
}
