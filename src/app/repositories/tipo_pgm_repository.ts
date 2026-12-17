import api from "../services/api";
import TipoPgmModel from "../models/tipo_pgm_model";

export default class TipoPgmRepository{
    async buscaTipoPgm(tipo: string): Promise<TipoPgmModel[]>{
        try {
            const response = await api.post('/dataset', {
                'sql': `SELECT * FROM TIPO_PGM WHERE TP_TIPO = '${tipo}' ORDER BY TP_CODIGO`
            });
            const data = response.data;
            const lista: TipoPgmModel[] = Array.isArray(data)
                ? data
                : data && typeof data === "object" && Object.keys(data).length > 0
                ? [data as TipoPgmModel]
                : [];

            const possuiPix = lista.some(
                (tp) => tp.TP_DESCRICAO?.trim().toUpperCase() === "PIX"
            );
            if (!possuiPix && (tipo === "R" || tipo === "P")) {
                const maxCodigo = lista.reduce(
                    (max, tp) => Math.max(max, Number(tp.TP_CODIGO) || 0),
                    0
                );
                lista.push({
                    TP_CODIGO: Math.max(maxCodigo + 1, 12),
                    TP_DESCRICAO: "PIX",
                    TP_TIPO: tipo,
                    TP_NOME: "PX",
                    TP_CONDICAO: "V",
                });
            }

            return lista;
        } catch (error) {
            throw new Error('erro ao buscar tipo pgm\n'+String(error));
        }
    }
}
