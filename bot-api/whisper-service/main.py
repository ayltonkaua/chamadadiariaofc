"""
Whisper Transcription Service v2
Serviço local de transcrição de áudio usando faster-whisper (fallback da bot-api).

Melhorias v2:
- Modelo padrão `small` (int8) com `beam_size=3` (muito superior ao `base` + `beam_size=1` em PT-BR)
- `initial_prompt` com vocabulário escolar brasileiro (SIEPE, Pé-de-Meia, atestado, matrícula...)
- `condition_on_previous_text=False` (evita loops de alucinação em áudios curtos ou ruidosos)
"""

import os
import tempfile
import time
from fastapi import FastAPI, UploadFile, File, HTTPException
from faster_whisper import WhisperModel

app = FastAPI(title="Whisper Transcription Service", version="2.0.0")

MODEL_SIZE = os.getenv("WHISPER_MODEL", "small")
DEVICE = os.getenv("WHISPER_DEVICE", "cpu")
COMPUTE_TYPE = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
BEAM_SIZE = int(os.getenv("WHISPER_BEAM_SIZE", "3"))
MAX_DURATION_SECONDS = int(os.getenv("WHISPER_MAX_DURATION", "120"))

SCHOOL_INITIAL_PROMPT = (
    "Conversa escolar em português do Brasil entre responsável, aluno e secretaria. "
    "Termos comuns: matrícula, atestado médico, falta, justificativa, Pé-de-Meia, SIEPE, "
    "boletim, declaração escolar, carteirinha, Meu Tênis PE, frequência, turma."
)

print(f"🔊 Carregando modelo faster-whisper '{MODEL_SIZE}' ({COMPUTE_TYPE}, beam={BEAM_SIZE})...")
model = WhisperModel(MODEL_SIZE, device=DEVICE, compute_type=COMPUTE_TYPE)
print(f"✅ Modelo '{MODEL_SIZE}' carregado com sucesso!")


@app.get("/health")
def health():
    return {
        "status": "online",
        "model": MODEL_SIZE,
        "device": DEVICE,
        "compute_type": COMPUTE_TYPE,
        "beam_size": BEAM_SIZE,
        "max_duration_seconds": MAX_DURATION_SECONDS,
    }


@app.post("/transcribe")
async def transcribe(file: UploadFile = File(...)):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Nenhum arquivo enviado")

    suffix = os.path.splitext(file.filename)[1] or ".ogg"
    tmp = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
    try:
        content = await file.read()
        tmp.write(content)
        tmp.flush()
        tmp.close()

        start_time = time.time()

        segments, info = model.transcribe(
            tmp.name,
            beam_size=BEAM_SIZE,
            language="pt",
            initial_prompt=SCHOOL_INITIAL_PROMPT,
            condition_on_previous_text=False,
            vad_filter=True,
            vad_parameters=dict(min_silence_duration_ms=400),
        )

        if info.duration and info.duration > MAX_DURATION_SECONDS:
            raise HTTPException(
                status_code=413,
                detail=f"Áudio muito longo ({info.duration:.0f}s). Máximo: {MAX_DURATION_SECONDS}s",
            )

        text = " ".join(segment.text.strip() for segment in segments if segment.text.strip())
        elapsed = time.time() - start_time

        print(
            f"🎤 Transcrito: {info.duration:.1f}s áudio → {len(text)} chars em {elapsed:.1f}s"
        )

        return {
            "text": text,
            "language": info.language,
            "duration": round(info.duration, 1) if info.duration else 0,
            "processing_time": round(elapsed, 1),
        }

    except HTTPException:
        raise
    except Exception as e:
        print(f"❌ Erro na transcrição: {e}")
        raise HTTPException(status_code=500, detail=f"Erro na transcrição: {str(e)}")
    finally:
        try:
            os.unlink(tmp.name)
        except OSError:
            pass
