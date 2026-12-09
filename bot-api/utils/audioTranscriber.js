/**
 * Audio Transcriber v2 — Alta precisão em PT-BR
 *
 * Estratégia em camadas:
 * 1. Primário (ultra-rápido ~0.5s e alta precisão): Groq Whisper (`whisper-large-v3-turbo`)
 *    se `GROQ_API_KEY` estiver configurada no `.env` da bot-api.
 * 2. Fallback automático: serviço local `faster-whisper` (porta 8787) com `initial_prompt` escolar.
 * 3. Pós-processamento: filtra alucinações clássicas do Whisper em áudios curtos/silenciosos.
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const http = require('http');

const WHISPER_URL = process.env.WHISPER_URL || 'http://127.0.0.1:8787';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_WHISPER_MODEL = process.env.GROQ_WHISPER_MODEL || 'whisper-large-v3-turbo';
const TRANSCRIBE_TIMEOUT_MS = 45000;

const SCHOOL_PTBR_PROMPT =
    'Conversa escolar em português do Brasil entre responsável, aluno e secretaria escolar. ' +
    'Termos comuns: matrícula, atestado médico, falta, justificativa, Pé-de-Meia, SIEPE, ' +
    'boletim, declaração escolar, carteirinha de estudante, Meu Tênis PE, frequência, turma.';

const HALLUCINATION_PATTERNS = [
    /^obrigad[oa]\s+por\s+assistir[.!?]*$/i,
    /^legendas?\s+(pela|por)\s+comunidade/i,
    /^inscreva-se\s+no\s+canal/i,
    /^tchau[.!?]*$/i,
    /^\.+$/,
];

function cleanTranscript(rawText) {
    if (!rawText) return '';
    const cleaned = String(rawText).replace(/\s+/g, ' ').trim();
    if (!cleaned) return '';
    for (const pattern of HALLUCINATION_PATTERNS) {
        if (pattern.test(cleaned)) {
            console.warn(`[TRANSCRIBE] Alucinação filtrada: "${cleaned}"`);
            return '';
        }
    }
    return cleaned;
}

/**
 * Transcrição via Groq Whisper API (whisper-large-v3-turbo)
 */
async function transcribeWithGroq(audioBuffer) {
    if (!GROQ_API_KEY) return null;

    const start = Date.now();
    const form = new FormData();
    const blob = new Blob([audioBuffer], { type: 'audio/ogg' });
    form.append('file', blob, 'audio.ogg');
    form.append('model', GROQ_WHISPER_MODEL);
    form.append('language', 'pt');
    form.append('prompt', SCHOOL_PTBR_PROMPT);
    form.append('temperature', '0');
    form.append('response_format', 'verbose_json');

    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${GROQ_API_KEY}`,
        },
        body: form,
        signal: AbortSignal.timeout(25000),
    });

    if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        throw new Error(`Groq HTTP ${res.status}: ${errBody.slice(0, 160)}`);
    }

    const data = await res.json();
    const text = cleanTranscript(data.text);
    const elapsed = ((Date.now() - start) / 1000).toFixed(2);
    console.log(`🎤 [TRANSCRIBE/GROQ] ${data.duration || 0}s áudio → "${text.substring(0, 80)}" (${elapsed}s)`);

    if (!text) return null;
    return {
        text,
        duration: Number(data.duration || 0),
        provider: 'groq',
    };
}

/**
 * Transcrição via serviço faster-whisper local (fallback)
 */
async function transcribeWithLocalWhisper(audioBuffer) {
    const tmpFile = path.join(os.tmpdir(), `wa_audio_${Date.now()}_${Math.random().toString(36).slice(2, 6)}.ogg`);

    try {
        fs.writeFileSync(tmpFile, audioBuffer);

        const result = await new Promise((resolve, reject) => {
            const boundary = '----WhisperBoundary' + Date.now();
            const fileData = fs.readFileSync(tmpFile);

            const header = Buffer.from(
                `--${boundary}\r\n` +
                `Content-Disposition: form-data; name="file"; filename="audio.ogg"\r\n` +
                `Content-Type: audio/ogg\r\n\r\n`
            );
            const footer = Buffer.from(`\r\n--${boundary}--\r\n`);
            const body = Buffer.concat([header, fileData, footer]);

            const url = new URL(`${WHISPER_URL}/transcribe`);
            const req = http.request(
                {
                    hostname: url.hostname,
                    port: url.port,
                    path: url.pathname,
                    method: 'POST',
                    headers: {
                        'Content-Type': `multipart/form-data; boundary=${boundary}`,
                        'Content-Length': body.length,
                    },
                    timeout: TRANSCRIBE_TIMEOUT_MS,
                },
                (res) => {
                    let data = '';
                    res.on('data', (chunk) => (data += chunk));
                    res.on('end', () => {
                        if (res.statusCode >= 400) {
                            reject(new Error(`Whisper local HTTP ${res.statusCode}: ${data}`));
                            return;
                        }
                        try {
                            resolve(JSON.parse(data));
                        } catch {
                            reject(new Error(`Resposta inválida do Whisper local: ${data}`));
                        }
                    });
                }
            );

            req.on('error', reject);
            req.on('timeout', () => {
                req.destroy();
                reject(new Error('Timeout no Whisper local'));
            });
            req.write(body);
            req.end();
        });

        const text = cleanTranscript(result.text);
        console.log(`🎤 [TRANSCRIBE/LOCAL] ${result.duration || 0}s áudio → "${text.substring(0, 80)}" (${result.processing_time || 0}s)`);

        if (!text) return null;
        return {
            text,
            duration: Number(result.duration || 0),
            provider: 'local',
        };
    } finally {
        try {
            fs.unlinkSync(tmpFile);
        } catch (_) {}
    }
}

/**
 * Transcreve buffer de áudio (OGG/Opus do WhatsApp).
 * Usa Groq Whisper primeiro (se GROQ_API_KEY estiver configurada) e faz fallback automático para faster-whisper local.
 */
async function transcribeAudio(audioBuffer) {
    if (!audioBuffer || audioBuffer.length === 0) {
        console.error('[TRANSCRIBE] Buffer de áudio vazio');
        return null;
    }

    // 1. Tenta Groq Whisper (rápido e muito mais preciso em PT-BR)
    if (GROQ_API_KEY) {
        try {
            const groqRes = await transcribeWithGroq(audioBuffer);
            if (groqRes) return groqRes;
        } catch (err) {
            console.warn(`[TRANSCRIBE] Groq falhou (${err.message}), tentando faster-whisper local...`);
        }
    }

    // 2. Fallback: faster-whisper local
    try {
        return await transcribeWithLocalWhisper(audioBuffer);
    } catch (err) {
        if (err.code === 'ECONNREFUSED') {
            console.error('[TRANSCRIBE] Serviço faster-whisper local offline (porta 8787)');
        } else {
            console.error('[TRANSCRIBE] Erro no fallback local:', err.message);
        }
        return null;
    }
}

function hasFastCloudTranscriber() {
    return Boolean(GROQ_API_KEY);
}

async function isWhisperOnline() {
    if (GROQ_API_KEY) return true;
    try {
        const response = await fetch(`${WHISPER_URL}/health`, {
            signal: AbortSignal.timeout(3000),
        });
        return response.ok;
    } catch {
        return false;
    }
}

module.exports = { transcribeAudio, isWhisperOnline, hasFastCloudTranscriber };
