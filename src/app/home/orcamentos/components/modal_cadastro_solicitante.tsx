"use client";

import { useState, useRef, useEffect, useMemo } from "react";
import { UserCheck, X, Save, Loader2, Phone, MapPin, Trash2, Search } from "lucide-react";
import { SolicitanteModel } from "@/app/models/solicitante_model";
import SolicitanteRepository from "@/app/repositories/solicitante_repository";
import { toastMixin } from "@/app/functions/utils";
import ModalConfirmacao from "./modal_confirmacao";

interface ModalCadastroSolicitanteProps {
  isOpen: boolean;
  onClose: () => void;
  onSalvo: (novoSolicitante: SolicitanteModel) => void;
  solicitantes: SolicitanteModel[];
  onExcluido: (codigoExcluido: number) => void;
  focoInicial?: "cadastro" | "lista";
}

export default function ModalCadastroSolicitante({
  isOpen,
  onClose,
  onSalvo,
  solicitantes,
  onExcluido,
  focoInicial = "cadastro",
}: ModalCadastroSolicitanteProps) {
  const [nome, setNome] = useState("");
  const [telefone, setTelefone] = useState("");
  const [regiao, setRegiao] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [busca, setBusca] = useState("");
  const [solicitanteParaExcluir, setSolicitanteParaExcluir] = useState<SolicitanteModel | null>(null);
  const [excluindo, setExcluindo] = useState(false);

  const inputNomeRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setNome("");
      setTelefone("");
      setRegiao("");
      setBusca("");
      setSolicitanteParaExcluir(null);
      setTimeout(() => {
        if (focoInicial === "lista" && searchInputRef.current) {
          searchInputRef.current.focus();
        } else {
          inputNomeRef.current?.focus();
        }
      }, 100);
    }
  }, [isOpen, focoInicial]);

  const solicitantesFiltrados = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    if (!termo) return solicitantes;
    return solicitantes.filter((sol) => {
      const nomeMatch = (sol.SOL_NOME || "").toLowerCase().includes(termo);
      const regiaoMatch = (sol.SOL_REGIAO || "").toLowerCase().includes(termo);
      const telefoneMatch = (sol.SOL_TELEFONE || "").toLowerCase().includes(termo);
      return nomeMatch || regiaoMatch || telefoneMatch;
    });
  }, [busca, solicitantes]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      if (solicitanteParaExcluir !== null || excluindo) return;
      e.preventDefault();
      onClose();
    }
  };

  const formatTelefone = (v: string) => {
    const digits = v.replace(/\D/g, "").slice(0, 11);
    if (digits.length <= 10) {
      return digits.replace(/(\d{2})(\d{4})(\d{0,4})/, (m, p1, p2, p3) =>
        p3 ? `(${p1}) ${p2}-${p3}` : p2 ? `(${p1}) ${p2}` : p1 ? `(${p1}` : ""
      );
    }
    return digits.replace(/(\d{2})(\d{5})(\d{0,4})/, (m, p1, p2, p3) =>
      p3 ? `(${p1}) ${p2}-${p3}` : p2 ? `(${p1}) ${p2}` : p1 ? `(${p1}` : ""
    );
  };

  const handleSalvar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      inputNomeRef.current?.focus();
      return;
    }

    setSalvando(true);
    try {
      const repo = new SolicitanteRepository();
      const salvo = await repo.salvaSolicitante({
        SOL_NOME: nome.trim(),
        SOL_TELEFONE: telefone.trim(),
        SOL_REGIAO: regiao.trim(),
      });

      toastMixin.fire({
        title: "Solicitante cadastrado!",
        text: `"${salvo.SOL_NOME}" já está disponível para seleção.`,
        icon: "success",
        timer: 1500,
      });

      onSalvo(salvo);
      onClose();
    } catch (error) {
      toastMixin.fire({
        title: "Erro ao cadastrar",
        text: String(error),
        icon: "error",
      });
    } finally {
      setSalvando(false);
    }
  };

  const handleConfirmarExclusao = async () => {
    if (!solicitanteParaExcluir || excluindo) return;

    setExcluindo(true);
    try {
      const repo = new SolicitanteRepository();
      await repo.excluirSolicitante(solicitanteParaExcluir.SOL_CODIGO);

      toastMixin.fire({
        title: "Coordenador removido!",
        text: `"${solicitanteParaExcluir.SOL_NOME}" foi excluído da lista.`,
        icon: "success",
        timer: 1500,
      });

      onExcluido(solicitanteParaExcluir.SOL_CODIGO);
      setSolicitanteParaExcluir(null);
    } catch (error) {
      toastMixin.fire({
        title: "Erro ao apagar",
        text: String(error),
        icon: "error",
      });
    } finally {
      setExcluindo(false);
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <div
        tabIndex={-1}
        onKeyDown={handleKeyDown}
        className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-5 bg-slate-950/45 outline-none"
      >
        <div className="relative w-full max-w-lg max-h-[90vh] flex flex-col bg-white rounded-[8px] shadow-xl border border-ek-border overflow-hidden font-sans">
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-ek-rule bg-white shrink-0">
            <div className="flex items-center gap-2.5">
              <UserCheck className="w-4 h-4 text-brand shrink-0" />
              <div>
                <h3 className="text-sm font-semibold text-ek-text tracking-tight">
                  Solicitantes (Coordenadores)
                </h3>
                <p className="text-xs text-ek-muted">
                  Cadastre novos coordenadores ou remova cadastros existentes
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-[6px] flex items-center justify-center text-ek-muted hover:text-ek-text hover:bg-ek-raised transition-colors"
              title="Fechar (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Body */}
          <div className="p-5 overflow-y-auto">
            {/* Form Cadastro Rápido */}
            <form onSubmit={handleSalvar} className="space-y-3.5">
              {/* Nome */}
              <div>
                <label className="ek-label">
                  Nome do Solicitante <span className="text-red-600">*</span>
                </label>
                <input
                  ref={inputNomeRef}
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value.toUpperCase())}
                  placeholder="Ex: LEONARDO SILVA"
                  className="ek-input font-medium uppercase"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Telefone */}
                <div>
                  <label className="ek-label flex items-center gap-1.5">
                    <Phone className="w-3.5 h-3.5 text-ek-faint" />
                    <span>Telefone / WhatsApp</span>
                  </label>
                  <input
                    type="text"
                    value={telefone}
                    onChange={(e) => setTelefone(formatTelefone(e.target.value))}
                    placeholder="(00) 00000-0000"
                    className="ek-input tabular-nums"
                  />
                </div>

                {/* Região / Observação */}
                <div>
                  <label className="ek-label flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-ek-faint" />
                    <span>Região / Observação</span>
                  </label>
                  <input
                    type="text"
                    value={regiao}
                    onChange={(e) => setRegiao(e.target.value.toUpperCase())}
                    placeholder="Ex: REGIONAL SP / CIVIL"
                    className="ek-input uppercase"
                  />
                </div>
              </div>

              {/* Ações */}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  disabled={salvando || excluindo}
                  className="ek-btn-secondary h-8 px-3.5 text-xs"
                >
                  Fechar
                </button>
                <button
                  type="submit"
                  disabled={salvando || excluindo}
                  className="ek-btn-primary h-8 px-4 text-xs"
                >
                  {salvando ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Salvar Solicitante</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Listagem de Coordenadores Cadastrados */}
            <div className="border-t border-ek-rule pt-4 mt-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-xs font-semibold text-ek-text">
                  Coordenadores Cadastrados ({solicitantes.length})
                </h4>
              </div>

              {solicitantes.length > 0 && (
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-ek-faint absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={busca}
                    onChange={(e) => setBusca(e.target.value)}
                    placeholder="Filtrar por nome, telefone ou região..."
                    className="ek-input pl-8 h-8 text-xs"
                  />
                </div>
              )}

              {solicitantes.length === 0 ? (
                <div className="py-5 px-3 text-center text-xs text-ek-muted border border-dashed border-ek-border rounded-[6px] bg-ek-raised/50">
                  Nenhum coordenador cadastrado.
                </div>
              ) : solicitantesFiltrados.length === 0 ? (
                <div className="py-5 px-3 text-center text-xs text-ek-muted border border-dashed border-ek-border rounded-[6px] bg-ek-raised/50">
                  Nenhum coordenador encontrado.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-ek-rule border border-ek-border rounded-[6px]">
                  {solicitantesFiltrados.map((sol) => (
                    <div
                      key={sol.SOL_CODIGO}
                      className="flex items-center justify-between gap-2.5 px-3 py-2 hover:bg-ek-raised/70 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-medium text-ek-text uppercase truncate">
                          {sol.SOL_NOME}
                        </div>
                        {(sol.SOL_REGIAO || sol.SOL_TELEFONE) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 mt-0.5 text-[11px] text-ek-muted">
                            {sol.SOL_REGIAO && (
                              <span className="inline-flex items-center gap-1 uppercase truncate">
                                <MapPin className="w-3 h-3 text-ek-faint shrink-0" />
                                <span className="truncate">{sol.SOL_REGIAO}</span>
                              </span>
                            )}
                            {sol.SOL_TELEFONE && (
                              <span className="inline-flex items-center gap-1 tabular-nums">
                                <Phone className="w-3 h-3 text-ek-faint shrink-0" />
                                {sol.SOL_TELEFONE}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={() => setSolicitanteParaExcluir(sol)}
                        disabled={excluindo}
                        title={`Apagar coordenador ${sol.SOL_NOME}`}
                        aria-label={`Apagar coordenador ${sol.SOL_NOME}`}
                        className="p-1.5 rounded-[6px] text-ek-muted hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 disabled:opacity-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      <ModalConfirmacao
        isOpen={Boolean(solicitanteParaExcluir)}
        onClose={() => {
          if (!excluindo) setSolicitanteParaExcluir(null);
        }}
        onConfirm={handleConfirmarExclusao}
        title="Apagar Coordenador"
        message={
          solicitanteParaExcluir
            ? `Tem certeza de que deseja apagar o coordenador "${solicitanteParaExcluir.SOL_NOME}"? Ele não aparecerá mais na lista de seleção.`
            : ""
        }
        type="danger"
        confirmText="Sim, Apagar"
        isLoading={excluindo}
      />
    </>
  );
}
