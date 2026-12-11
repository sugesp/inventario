namespace Application.DTO.Comissao;

public record ComissaoEstatisticasDto(
    IReadOnlyList<ComissaoRankingEEstadoDto> EEstado,
    IReadOnlyList<ComissaoRankingLocalizacaoDto> Localizacao);

public record ComissaoRankingEEstadoDto(string Nome, int Lancados, int Impedidos)
{
    public int Total => Lancados + Impedidos;
}

public record ComissaoRankingLocalizacaoDto(string Nome, int Localizados);
