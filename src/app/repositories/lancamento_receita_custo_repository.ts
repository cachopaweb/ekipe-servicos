import { escapeSqlWrite, FormatDate } from "../functions/utils";
import api from "../services/api";

export default class LancamentoReceitaCustoRepository{
    async insereLancamento(lancamento: LancamentoRecCusModel): Promise<boolean>{        
        try {
            const rawCliFor = Number(lancamento.LRC_CLI_FOR || 0);
            const cliFor = rawCliFor >= 2000000 ? rawCliFor - 2000000 : rawCliFor;
            const response = await api.post('/dataset', {
                'sql': `UPDATE OR INSERT INTO LANCAMENTO_REC_CUS (LRC_CODIGO, LRC_DATA, LRC_VALOR, LRC_HISTORICO, LRC_OBS, LRC_DATAC, 
                        LRC_FAT2, LRC_FAT, LRC_TIPO, LRC_CLI_FOR, LRC_FUN)
                        VALUES (${lancamento.LRC_CODIGO}, '${FormatDate(lancamento.LRC_DATA)}', ${lancamento.LRC_VALOR}, '${escapeSqlWrite(lancamento.LRC_HISTORICO)}', 
                                '${escapeSqlWrite(lancamento.LRC_OBS ?? '')}', '${lancamento.LRC_DATAC ? FormatDate(lancamento.LRC_DATAC) : '01.01.1900'}', ${lancamento.LRC_FAT2}, ${lancamento.LRC_FAT}, 
                                '${escapeSqlWrite(lancamento.LRC_TIPO)}', ${cliFor}, ${lancamento.LRC_FUN})
                        MATCHING (LRC_CODIGO)`
            })
            return response.status === 200;
        } catch (e) {
            throw new Error('Erro ao inserir Lancamento Receita Custo.'+String(e))
        }
    }

}