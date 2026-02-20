import { RegistroKM, Motorista, Veiculo, Operacao, Fazenda, Turmeiro } from '../types';

/**
 * Determina a URL base para as funções do Netlify.
 * Se não estivermos no Netlify, usamos a URL absoluta de produção.
 */
const BASE_URL = window.location.hostname.includes("netlify") 
  ? "" 
  : "https://controle-km-ofc.netlify.app";

/**
 * Função utilitária centralizada para chamadas de API ao Netlify Functions.
 */
const callApi = async (fn: string, params: Record<string, string> = {}, options: RequestInit = {}) => {
  const query = new URLSearchParams(params).toString();
  const url = `${BASE_URL}/.netlify/functions/${fn}${query ? `?${query}` : ''}`;
  
  const response = await fetch(url, options);
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Erro na API (${fn}): ${response.status} - ${text.substring(0, 100)}`);
  }
  return response.json();
};

export const googleSheetsService = {
  saveCatalog: async (catalog: any): Promise<void> => {
    try {
      const res = await callApi('salvarCatalogo', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ catalog })
      });
      if (!res.success) throw new Error(res.error || 'Erro desconhecido');
    } catch (e) {
      console.error("Erro ao salvar catálogo:", e);
      throw e;
    }
  },

  loadCatalog: async (): Promise<any | null> => {
    try {
      const data = await callApi('obterDados', { tipo: 'catalog' });
      if (data?.values?.[0]?.[0]) {
        return JSON.parse(data.values[0][0]);
      }
      return null;
    } catch (e) {
      console.error("Erro ao carregar catálogo:", e);
      return null;
    }
  },

  loadRegistrosFromCloud: async (motoristas: Motorista[], veiculos: Veiculo[], operacoes: Operacao[]): Promise<RegistroKM[]> => {
    try {
      const data = await callApi('obterDados', { tipo: 'history' });
      if (!data?.values || data.values.length === 0) return [];
      
      return data.values.map((row: any[]) => {
        const motoristaId = motoristas.find(m => m.nome === row[2])?.id || row[2];
        const veiculoId = veiculos.find(v => v.frota === row[3])?.id || row[3];
        const operacaoId = operacoes.find(o => o.nome === row[8])?.id || row[8];
        const internalDate = row[1]?.includes('-') ? row[1].split('-').reverse().join('-') : row[1];

        return {
          id: row[0],
          data: internalDate,
          motoristaId,
          veiculoId,
          kmInicial: Number(row[5]),
          kmFinal: Number(row[6]),
          kmProdutivo: Number(row[7]),
          operacaoId,
          dispositivoId: row[9],
          dataHoraRegistro: row[10],
          turmeiroId: row[11] || '',
          fazendaId: row[12] || '', 
          lat: row[13] ? Number(row[13]) : undefined,
          lng: row[14] ? Number(row[14]) : undefined,
          sincronizado: true
        } as RegistroKM;
      });
    } catch (e) {
      console.error("Erro ao carregar histórico:", e);
      return [];
    }
  },

  syncToCloud: async (registros: RegistroKM[], motoristas: any[], veiculos: any[], operacoes: any[], fazendas: any[], turmeiros: any[]): Promise<string[]> => {
    const pendentes = registros.filter(r => !r.sincronizado);
    if (pendentes.length === 0) return [];
    
    const values = pendentes.map(reg => {
      const motorista = motoristas.find(m => m.id === reg.motoristaId)?.nome || 'N/A';
      const veiculo = veiculos.find(v => v.id === reg.veiculoId);
      const operacao = operacoes.find(o => o.id === reg.operacaoId)?.nome || 'N/A';
      const turmeiro = turmeiros.find(t => t.id === reg.turmeiroId)?.nome || reg.turmeiroId || 'N/A';
      const destino = fazendas.find(f => f.id === reg.fazendaId)?.nome || reg.fazendaId || 'N/A';
      const origem = fazendas.find(f => f.id === reg.origemId)?.nome || reg.origemId || 'N/A';
      
      return [
        reg.id, reg.dataHoraRegistro, motorista, veiculo?.frota || 'N/A',
        veiculo?.placa || 'N/A', reg.kmInicial, reg.kmFinal, reg.kmProdutivo,
        operacao, reg.dispositivoId, reg.dataHoraRegistro, turmeiro,
        `${origem} -> ${destino}`, reg.lat || '', reg.lng || ''
      ];
    });

    try {
      const res = await callApi('salvarKm', {}, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ values })
      });
      if (!res.success) throw new Error(res.error || 'Erro no sync');
      return pendentes.map(p => p.id);
    } catch (e) { 
      console.error("Erro no sync:", e);
      throw e; 
    }
  }
};