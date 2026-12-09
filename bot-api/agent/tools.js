/**
 * WhatsApp AI Agent — Tools (Supabase)
 *
 * Ferramentas reais que o Agente Conversacional pode invocar via Tool Calling.
 * Regra de privacidade estrita: toda consulta de aluno valida que `aluno_id`
 * pertence à lista de alunos vinculados ao telefone verificado do responsável.
 */

const { supabase } = require('../supabase');

function getTodayIsoBR() {
    return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Sao_Paulo',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
    }).format(new Date());
}

function getWeekdayBR() {
    return new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        weekday: 'long',
    }).format(new Date());
}

/**
 * Carrega o contexto do contato (escola, config/FAQ e filhos vinculados ao telefone).
 */
async function loadContactContext(escolaId, phoneCom9, phoneSem9) {
    const phones = [...new Set([phoneCom9, phoneSem9].filter(Boolean))];

    const [{ data: escola }, { data: config }, { data: alunosRaw }] = await Promise.all([
        supabase
            .from('escola_configuracao')
            .select('id, nome, endereco, telefone')
            .eq('id', escolaId)
            .maybeSingle(),
        supabase
            .from('whatsapp_bot_config')
            .select('tem_aula_hoje, motivo_sem_aula, conhecimento_escola')
            .eq('escola_id', escolaId)
            .maybeSingle(),
        phones.length > 0
            ? supabase
                  .from('alunos')
                  .select(
                      'id, nome, matricula, turma_id, nome_responsavel, percentual_frequencia_siepe, siepe_aulas_fnj, siepe_aulas_fj, turmas:turma_id(nome, turno)'
                  )
                  .eq('escola_id', escolaId)
                  .eq('situacao', 'ativo')
                  .or(
                      `telefone_responsavel.in.(${phones.join(',')}),telefone_responsavel_2.in.(${phones.join(',')})`
                  )
            : Promise.resolve({ data: [] }),
    ]);

    const alunos = (alunosRaw || []).map((a) => {
        const t = Array.isArray(a.turmas) ? a.turmas[0] : a.turmas;
        return {
            id: a.id,
            nome: a.nome,
            matricula: a.matricula,
            turma_id: a.turma_id,
            turma_nome: t?.nome || 'Sem turma',
            turno: t?.turno || '',
            nome_responsavel: a.nome_responsavel || null,
            percentual_frequencia_siepe: a.percentual_frequencia_siepe,
            siepe_aulas_fnj: a.siepe_aulas_fnj,
            siepe_aulas_fj: a.siepe_aulas_fj,
        };
    });

    return {
        escolaId,
        phoneCom9,
        phoneSem9,
        escola: escola || { nome: 'Escola', endereco: null, telefone: null },
        config: config || { tem_aula_hoje: true, motivo_sem_aula: '', conhecimento_escola: '' },
        responsavelNome: alunos.find((a) => a.nome_responsavel)?.nome_responsavel || null,
        alunos,
    };
}

function resolveAllowedAluno(context, alunoId) {
    if (!context.alunos || context.alunos.length === 0) return null;
    if (!alunoId && context.alunos.length === 1) return context.alunos[0];
    return context.alunos.find((a) => a.id === alunoId) || null;
}

// ═══════════════════════════════════════════════
// Definição OpenAI/Groq-compatible das 7 Tools
// ═══════════════════════════════════════════════

const AGENT_TOOLS_SCHEMA = [
    {
        type: 'function',
        function: {
            name: 'consultar_aula_hoje',
            description: 'Verifica se há aula normalmente hoje na escola ou se houve suspensão/motivo especial.',
            parameters: { type: 'object', properties: {}, required: [] },
        },
    },
    {
        type: 'function',
        function: {
            name: 'consultar_frequencia_aluno',
            description:
                'Consulta a frequência oficial SIEPE, faltas justificadas/não justificadas, presenças dos últimos 30 dias e risco LDB (<75%) ou Pé-de-Meia (<80%) de um aluno vinculado ao responsável.',
            parameters: {
                type: 'object',
                properties: {
                    aluno_id: {
                        type: 'string',
                        description: 'UUID do aluno (da lista de filhos vinculados no contexto).',
                    },
                },
                required: ['aluno_id'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'consultar_boletim_aluno',
            description:
                'Consulta as médias por disciplina do boletim escolar (SIEPE) de um aluno vinculado e quais disciplinas estão abaixo de 6,0.',
            parameters: {
                type: 'object',
                properties: {
                    aluno_id: {
                        type: 'string',
                        description: 'UUID do aluno vinculado ao responsável.',
                    },
                },
                required: ['aluno_id'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'consultar_beneficios_aluno',
            description:
                'Consulta registros de benefícios/programas sociais (ex.: Meu Tênis PE, auxílio material) de um aluno vinculado.',
            parameters: {
                type: 'object',
                properties: {
                    aluno_id: {
                        type: 'string',
                        description: 'UUID do aluno vinculado ao responsável.',
                    },
                },
                required: ['aluno_id'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'registrar_justificativa_ou_ausencia',
            description:
                'Registra uma justificativa de falta passada ou um aviso antecipado de ausência de um aluno vinculado para aprovação da gestão escolar.',
            parameters: {
                type: 'object',
                properties: {
                    aluno_id: { type: 'string', description: 'UUID do aluno vinculado.' },
                    data_falta: {
                        type: 'string',
                        description: 'Data da falta no formato YYYY-MM-DD. Se for hoje, omita ou passe a data de hoje.',
                    },
                    motivo: {
                        type: 'string',
                        description: 'Motivo informado pelo responsável (ex.: febre, consulta médica, chuva).',
                    },
                },
                required: ['aluno_id', 'motivo'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'transferir_para_secretaria',
            description:
                'Abre um atendimento humano na secretaria quando o pedido exige emissão de documento físico/carimbado, correção de dados de benefício, ou algo que o assistente não consegue resolver sozinho.',
            parameters: {
                type: 'object',
                properties: {
                    setor: {
                        type: 'string',
                        enum: ['carteirinha', 'boletim', 'declaracao', 'pe_de_meia', 'secretaria', 'correcao_beneficio'],
                        description: 'Setor mais adequado para o atendimento.',
                    },
                    resumo_pedido: {
                        type: 'string',
                        description: 'Resumo claro e objetivo do pedido para o atendente humano da secretaria.',
                    },
                },
                required: ['setor', 'resumo_pedido'],
            },
        },
    },
    {
        type: 'function',
        function: {
            name: 'solicitar_vinculo_responsavel',
            description:
                'Usar SOMENTE quando o telefone ainda NÃO tem alunos vinculados e o responsável informou o nome completo ou matrícula do aluno para solicitar vínculo com a secretaria.',
            parameters: {
                type: 'object',
                properties: {
                    nome_responsavel: { type: 'string', description: 'Nome do responsável.' },
                    nome_aluno_ou_matricula: {
                        type: 'string',
                        description: 'Nome do aluno ou número de matrícula informado.',
                    },
                },
                required: ['nome_aluno_ou_matricula'],
            },
        },
    },
];

// ═══════════════════════════════════════════════
// Execução das Tools
// ═══════════════════════════════════════════════

async function executeTool(name, args, context) {
    try {
        switch (name) {
            case 'consultar_aula_hoje': {
                return {
                    data_hoje: getTodayIsoBR(),
                    dia_semana: getWeekdayBR(),
                    tem_aula_hoje: context.config.tem_aula_hoje !== false,
                    motivo_sem_aula: context.config.motivo_sem_aula || null,
                };
            }

            case 'consultar_frequencia_aluno': {
                const aluno = resolveAllowedAluno(context, args?.aluno_id);
                if (!aluno) {
                    return { erro: 'Aluno não vinculado a este número de WhatsApp.' };
                }

                const trintaDiasAtras = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
                    .toISOString()
                    .slice(0, 10);

                const { data: presencas30d } = await supabase
                    .from('presencas')
                    .select('presente, falta_justificada, data_chamada')
                    .eq('escola_id', context.escolaId)
                    .eq('aluno_id', aluno.id)
                    .gte('data_chamada', trintaDiasAtras)
                    .order('data_chamada', { ascending: false });

                const total30d = (presencas30d || []).length;
                const faltasNj30d = (presencas30d || []).filter(
                    (p) => !p.presente && !p.falta_justificada
                ).length;
                const faltasJ30d = (presencas30d || []).filter(
                    (p) => !p.presente && p.falta_justificada
                ).length;

                const freqSiepe =
                    aluno.percentual_frequencia_siepe !== null &&
                    aluno.percentual_frequencia_siepe !== undefined
                        ? Number(aluno.percentual_frequencia_siepe)
                        : null;

                return {
                    aluno: aluno.nome,
                    turma: aluno.turma_nome,
                    frequencia_oficial_siepe_pct: freqSiepe,
                    aulas_nao_justificadas_siepe: aluno.siepe_aulas_fnj,
                    aulas_justificadas_siepe: aluno.siepe_aulas_fj,
                    risco_ldb_abaixo_75: freqSiepe !== null ? freqSiepe < 75 : null,
                    risco_pe_de_meia_abaixo_80: freqSiepe !== null ? freqSiepe < 80 : null,
                    chamada_diaria_ultimos_30d: {
                        dias_registrados: total30d,
                        faltas_nao_justificadas: faltasNj30d,
                        faltas_justificadas: faltasJ30d,
                    },
                };
            }

            case 'consultar_boletim_aluno': {
                const aluno = resolveAllowedAluno(context, args?.aluno_id);
                if (!aluno) {
                    return { erro: 'Aluno não vinculado a este número de WhatsApp.' };
                }

                const { data: notas } = await supabase
                    .from('notas')
                    .select('valor, nota_lancada, semestre, faltas_nao_justificadas, disciplina:disciplinas(nome)')
                    .eq('escola_id', context.escolaId)
                    .eq('aluno_id', aluno.id);

                if (!notas || notas.length === 0) {
                    return {
                        aluno: aluno.nome,
                        possui_boletim: false,
                        mensagem: 'Ainda não há notas sincronizadas para este aluno.',
                    };
                }

                const byDisc = new Map();
                for (const n of notas) {
                    if (n.valor === null || n.valor === undefined || n.nota_lancada === false) continue;
                    const dObj = Array.isArray(n.disciplina) ? n.disciplina[0] : n.disciplina;
                    const nomeDisc = dObj?.nome || 'Disciplina';
                    const entry = byDisc.get(nomeDisc) || { soma: 0, qtd: 0 };
                    entry.soma += Number(n.valor);
                    entry.qtd += 1;
                    byDisc.set(nomeDisc, entry);
                }

                const disciplinas = [...byDisc.entries()]
                    .map(([disciplina, st]) => ({
                        disciplina,
                        media: Number((st.soma / st.qtd).toFixed(1)),
                    }))
                    .sort((a, b) => a.media - b.media);

                return {
                    aluno: aluno.nome,
                    turma: aluno.turma_nome,
                    possui_boletim: disciplinas.length > 0,
                    disciplinas_abaixo_de_6: disciplinas.filter((d) => d.media < 6),
                    total_disciplinas_com_nota: disciplinas.length,
                    melhores_medias: disciplinas.slice(-3).reverse(),
                };
            }

            case 'consultar_beneficios_aluno': {
                const aluno = resolveAllowedAluno(context, args?.aluno_id);
                if (!aluno) {
                    return { erro: 'Aluno não vinculado a este número de WhatsApp.' };
                }

                const { data: regs } = await supabase
                    .from('programas_registros')
                    .select('status, observacoes, dados_extras, created_at, programa:programas_sociais(nome)')
                    .eq('escola_id', context.escolaId)
                    .eq('aluno_id', aluno.id)
                    .order('created_at', { ascending: false })
                    .limit(5);

                if (!regs || regs.length === 0) {
                    return {
                        aluno: aluno.nome,
                        beneficios: [],
                        mensagem: 'Nenhum registro de benefício encontrado no sistema para este aluno.',
                    };
                }

                return {
                    aluno: aluno.nome,
                    beneficios: regs.map((r) => {
                        const p = Array.isArray(r.programa) ? r.programa[0] : r.programa;
                        return {
                            programa: p?.nome || 'Programa Social',
                            status: r.status,
                            observacoes: r.observacoes,
                        };
                    }),
                };
            }

            case 'registrar_justificativa_ou_ausencia': {
                const aluno = resolveAllowedAluno(context, args?.aluno_id);
                if (!aluno) {
                    return { erro: 'Aluno não vinculado a este número de WhatsApp.' };
                }

                const dataFalta =
                    args?.data_falta && /^\d{4}-\d{2}-\d{2}$/.test(args.data_falta)
                        ? args.data_falta
                        : getTodayIsoBR();

                const { error } = await supabase.from('whatsapp_justificativas').insert({
                    escola_id: context.escolaId,
                    aluno_id: aluno.id,
                    data_falta: dataFalta,
                    telefone_origem: context.phoneCom9 || context.phoneSem9,
                    mensagem_pai: String(args?.motivo || 'Justificativa informada via WhatsApp').slice(0, 500),
                    status: 'PENDENTE',
                });

                if (error) return { erro: `Não foi possível registrar: ${error.message}` };
                return {
                    sucesso: true,
                    aluno: aluno.nome,
                    data_falta: dataFalta,
                    status: 'PENDENTE (enviado para aprovação da gestão escolar)',
                };
            }

            case 'transferir_para_secretaria': {
                const setor = args?.setor || 'secretaria';
                const resumo = String(args?.resumo_pedido || 'Atendimento solicitado via WhatsApp').slice(0, 600);
                const telefone = context.phoneCom9 || context.phoneSem9;

                // Verifica se já existe ticket aberto
                const { data: existente } = await supabase
                    .from('whatsapp_atendimentos')
                    .select('id, status')
                    .eq('escola_id', context.escolaId)
                    .in('telefone_origem', [context.phoneCom9, context.phoneSem9].filter(Boolean))
                    .in('status', ['ABERTO', 'EM_ATENDIMENTO'])
                    .order('created_at', { ascending: false })
                    .limit(1)
                    .maybeSingle();

                if (existente) {
                    await supabase.rpc('append_atendimento_resposta', {
                        p_ticket_id: existente.id,
                        p_resposta: {
                            remetente: 'pai',
                            mensagem: `[Resumo IA]: ${resumo}`,
                            timestamp: new Date().toISOString(),
                        },
                    });
                    return { sucesso: true, ticket_id: existente.id, ja_existia: true, setor };
                }

                const { data: novo, error } = await supabase
                    .from('whatsapp_atendimentos')
                    .insert({
                        escola_id: context.escolaId,
                        telefone_origem: telefone,
                        nome_contato: context.responsavelNome || null,
                        setor,
                        mensagem_inicial: resumo,
                        status: 'ABERTO',
                        respostas: [],
                    })
                    .select('id')
                    .single();

                if (error) return { erro: `Erro ao abrir atendimento: ${error.message}` };
                return { sucesso: true, ticket_id: novo.id, setor };
            }

            case 'solicitar_vinculo_responsavel': {
                const termo = String(args?.nome_aluno_ou_matricula || '').trim();
                if (!termo) return { erro: 'Informe o nome ou matrícula do aluno.' };

                const isMatricula = /^\d{5,10}$/.test(termo);
                let q = supabase
                    .from('alunos')
                    .select('id, nome, matricula')
                    .eq('escola_id', context.escolaId)
                    .eq('situacao', 'ativo')
                    .limit(3);

                if (isMatricula) q = q.eq('matricula', termo);
                else q = q.ilike('nome', `%${termo}%`);

                const { data: matches } = await q;
                if (!matches || matches.length === 0) {
                    return {
                        encontrado: false,
                        mensagem: 'Não encontrei aluno ativo com esse nome/matrícula. Peça para confirmar o número da matrícula.',
                    };
                }

                const alunoMatch = matches[0];
                await supabase.from('whatsapp_pre_cadastros').insert({
                    escola_id: context.escolaId,
                    aluno_id: alunoMatch.id,
                    nome_responsavel_sugerido: args?.nome_responsavel || 'Responsável',
                    telefone_origem: context.phoneCom9 || context.phoneSem9,
                    status: 'PENDENTE',
                });

                return {
                    sucesso: true,
                    encontrado: true,
                    mensagem:
                        'Solicitação de vínculo registrada para a secretaria aprovar. Por privacidade, os dados acadêmicos serão liberados assim que o número for confirmado pela escola.',
                };
            }

            default:
                return { erro: `Ferramenta desconhecida: ${name}` };
        }
    } catch (err) {
        console.error(`[AGENT-TOOL] Erro em ${name}:`, err.message);
        return { erro: err.message };
    }
}

module.exports = {
    loadContactContext,
    AGENT_TOOLS_SCHEMA,
    executeTool,
};
