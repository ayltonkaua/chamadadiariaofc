/**
 * WhatsApp Conversational AI Agent Engine (v3)
 *
 * Substitui o classificador genérico de 1 frase por um agente real com:
 * - Memória multi-turno (últimas 10 mensagens em 24h via `whatsapp_conversas_memoria`)
 * - Contexto automático da escola, FAQ (`conhecimento_escola`) e filhos vinculados
 * - Tool Calling nativo no Groq (`llama-3.3-70b-versatile`) com fallback Gemini
 * - Guardrails de privacidade e anti-alucinação
 */

const { supabase } = require('../supabase');
const { loadContactContext, AGENT_TOOLS_SCHEMA, executeTool } = require('./tools');

const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';
const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const GROQ_AGENT_MODEL = process.env.GROQ_AGENT_MODEL || 'llama-3.3-70b-versatile';
const MAX_MEMORY_MESSAGES = 10;
const MAX_TOOL_ROUNDS = 3;

async function loadMemory(escolaId, phoneKey) {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { data } = await supabase
        .from('whatsapp_conversas_memoria')
        .select('role, content')
        .eq('escola_id', escolaId)
        .eq('telefone', phoneKey)
        .gte('created_at', cutoff)
        .order('created_at', { ascending: false })
        .limit(MAX_MEMORY_MESSAGES);

    return (data || []).reverse().map((m) => ({
        role: m.role,
        content: m.content,
    }));
}

async function saveMemory(escolaId, phoneKey, userText, assistantText) {
    try {
        const rows = [];
        if (userText) {
            rows.push({
                escola_id: escolaId,
                telefone: phoneKey,
                role: 'user',
                content: String(userText).slice(0, 1500),
            });
        }
        if (assistantText) {
            rows.push({
                escola_id: escolaId,
                telefone: phoneKey,
                role: 'assistant',
                content: String(assistantText).slice(0, 1500),
            });
        }
        if (rows.length > 0) {
            await supabase.from('whatsapp_conversas_memoria').insert(rows);
        }
    } catch (err) {
        console.warn('[AGENT-MEMORY] Falha ao salvar memória:', err.message);
    }
}

function buildSystemPrompt(context) {
    const hoje = new Intl.DateTimeFormat('pt-BR', {
        timeZone: 'America/Sao_Paulo',
        dateStyle: 'full',
        timeStyle: 'short',
    }).format(new Date());

    const filhosInfo =
        context.alunos.length > 0
            ? context.alunos
                  .map(
                      (a) =>
                          `- ${a.nome} (aluno_id="${a.id}", turma="${a.turma_nome}", turno="${a.turno || '—'}", matrícula="${a.matricula}")`
                  )
                  .join('\n')
            : 'NENHUM aluno vinculado a este telefone ainda.';

    const faqSection = context.config.conhecimento_escola?.trim()
        ? `\nBASE DE CONHECIMENTO OFICIAL DA ESCOLA:\n${context.config.conhecimento_escola.trim()}\n`
        : '';

    return `Você é o assistente virtual inteligente da escola *${context.escola.nome}* no WhatsApp.
Data e hora atual (Brasil): ${hoje}.
${context.escola.endereco ? `Endereço da escola: ${context.escola.endereco}` : ''}
${context.escola.telefone ? `Telefone da escola: ${context.escola.telefone}` : ''}

INTERLOCUTOR ATUAL:
- Responsável: ${context.responsavelNome || 'Não identificado'}
- Filhos/alunos vinculados a este número:
${filhosInfo}
${faqSection}
COMO VOCÊ DEVE AGIR:
1. Seja humano, acolhedor, natural e direto (português do Brasil). Use *negrito* do WhatsApp para destaques e emojis com moderação. Respostas curtas (idealmente 2 a 6 linhas).
2. NUNCA envie menus numerados robóticos (1️⃣, 2️⃣, 3️⃣...) nem diga "Sou o assistente virtual genérico". Cumprimente pelo nome quando souber e converse normalmente.
3. USE AS FERRAMENTAS (tools) sempre que precisar de dados reais:
   - Pergunta sobre aula hoje → chame \`consultar_aula_hoje\`.
   - Pergunta sobre faltas, frequência, LDB ou Pé-de-Meia → chame \`consultar_frequencia_aluno\`.
   - Pergunta sobre boletim ou notas → chame \`consultar_boletim_aluno\`.
   - Pergunta sobre Meu Tênis / benefícios → chame \`consultar_beneficios_aluno\`.
   - Aviso que faltou ou não vai hoje → chame \`registrar_justificativa_ou_ausencia\`.
   - Pedido de declaração, carteirinha, correção de dados bancários ou assunto que exija humano → chame \`transferir_para_secretaria\` com um resumo claro.
   - Se a pessoa fizer 2 ou 3 perguntas na mesma mensagem, chame todas as ferramentas necessárias e responda tudo junto de forma organizada!
4. Se o responsável tiver mais de 1 filho vinculado e não disse de qual está falando, pergunte educadamente de qual filho se trata (citando os nomes).
5. Se o telefone NÃO tiver aluno vinculado e a pessoa pedir dados de um estudante (faltas, boletim, justificativa), explique com simpatia que o número ainda não está cadastrado e peça o nome completo ou matrícula do aluno para chamar \`solicitar_vinculo_responsavel\`. NUNCA revele dados de alunos não vinculados a este telefone.
6. ANTI-ALUCINAÇÃO: NUNCA invente notas, faltas, datas, horários ou regras que não estejam nas ferramentas ou na Base de Conhecimento Oficial. Se não souber, use \`transferir_para_secretaria\`.`;
}

async function callGroq(messages) {
    const res = await fetch(GROQ_URL, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${GROQ_API_KEY}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({
            model: GROQ_AGENT_MODEL,
            messages,
            tools: AGENT_TOOLS_SCHEMA,
            tool_choice: 'auto',
            temperature: 0.3,
            max_tokens: 500,
        }),
        signal: AbortSignal.timeout(15000),
    });

    if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`Groq HTTP ${res.status}: ${body.slice(0, 160)}`);
    }

    const data = await res.json();
    return data.choices?.[0]?.message || null;
}

async function callGeminiFallback(systemPrompt, history, userMessage) {
    if (!GEMINI_API_KEY) return null;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${GEMINI_API_KEY}`;
    const transcript = history
        .map((m) => `${m.role === 'user' ? 'Responsável' : 'Assistente'}: ${m.content}`)
        .join('\n');

    const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            contents: [
                {
                    role: 'user',
                    parts: [
                        {
                            text: `${systemPrompt}\n\nHistórico recente:\n${transcript}\n\nMensagem atual do responsável: ${userMessage}\n\nResponda de forma natural e concisa:`,
                        },
                    ],
                },
            ],
            generationConfig: { temperature: 0.3, maxOutputTokens: 350 },
        }),
        signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) return null;
    const data = await res.json();
    return data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || null;
}

/**
 * Processa uma mensagem usando o Agente Conversacional Inteligente.
 * Retorna o texto de resposta ou `null` caso não haja chave de IA disponível.
 */
async function runConversationalAgent({ escolaId, sessionKey, phoneCom9, phoneSem9, userMessage }) {
    if (!GROQ_API_KEY && !GEMINI_API_KEY) {
        return null;
    }

    const start = Date.now();
    const [context, history] = await Promise.all([
        loadContactContext(escolaId, phoneCom9, phoneSem9),
        loadMemory(escolaId, sessionKey),
    ]);

    const systemPrompt = buildSystemPrompt(context);
    let finalReply = null;

    if (GROQ_API_KEY) {
        try {
            const messages = [
                { role: 'system', content: systemPrompt },
                ...history,
                { role: 'user', content: userMessage },
            ];

            for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
                const msg = await callGroq(messages);
                if (!msg) break;

                if (msg.tool_calls && msg.tool_calls.length > 0) {
                    messages.push(msg);
                    for (const tc of msg.tool_calls) {
                        const fnName = tc.function?.name;
                        let parsedArgs = {};
                        try {
                            parsedArgs = tc.function?.arguments ? JSON.parse(tc.function.arguments) : {};
                        } catch (_) {}

                        console.log(`🛠️ [AGENT] Tool call: ${fnName}(${JSON.stringify(parsedArgs)})`);
                        const toolResult = await executeTool(fnName, parsedArgs, context);

                        messages.push({
                            role: 'tool',
                            tool_call_id: tc.id,
                            content: JSON.stringify(toolResult),
                        });
                    }
                    continue;
                }

                if (msg.content && msg.content.trim()) {
                    finalReply = msg.content.trim();
                    break;
                }
            }
        } catch (err) {
            console.warn(`[AGENT] Groq falhou (${err.message}), tentando fallback Gemini...`);
        }
    }

    if (!finalReply && GEMINI_API_KEY) {
        try {
            finalReply = await callGeminiFallback(systemPrompt, history, userMessage);
        } catch (err) {
            console.warn(`[AGENT] Gemini fallback falhou: ${err.message}`);
        }
    }

    if (finalReply) {
        console.log(`🤖 [AGENT] Respondido em ${Date.now() - start}ms (${context.alunos.length} filho(s) vinculados)`);
        await saveMemory(escolaId, sessionKey, userMessage, finalReply);
    }

    return finalReply;
}

module.exports = { runConversationalAgent };
