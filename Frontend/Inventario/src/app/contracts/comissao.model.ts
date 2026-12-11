export interface ComissaoMembro {
  usuarioId: string;
  podeEmitirLaudo: boolean;
  nome: string;
  cpf: string;
}

export interface ComissaoMembroPayload {
  usuarioId: string;
}

export interface Comissao {
  id: string;
  ano: number;
  quantidadeItensEsperados: number;
  quantidadeItensLocalizados: number;
  quantidadeItensLocalizadosLancados?: number;
  quantidadeItensLocalizadosImpedidos?: number;
  quantidadeItensRestantes: number;
  percentualProgresso: number;
  status: 'Ativa' | 'Inativa';
  presidenteId: string;
  presidenteNome: string;
  membros: ComissaoMembro[];
}

export interface ComissaoEstatisticas {
  eEstado: Array<{ nome: string; lancados: number; impedidos: number; total: number }>;
  localizacao: Array<{ nome: string; localizados: number }>;
}

export interface ComissaoPayload {
  ano: number;
  quantidadeItensEsperados: number;
  status: 'Ativa' | 'Inativa';
  presidenteId: string;
  membros: ComissaoMembroPayload[];
}
