/**
 * Bot API Server
 *
 * Express server with:
 * - API Key + Supabase JWT authentication
 * - escola_id validation middleware
 * - Rate limiting
 * - Multi-tenant WhatsApp routes & Custom Automations
 */

require('dotenv').config();

const express = require('express');
const cors = require('cors');
const { supabase, validateEscola } = require('./supabase');
const { initCronJobs } = require('./cron');
const { autoStartSessions } = require('./whatsapp');

const manualRoutes = require('./routes/manual');
const alertRoutes = require('./routes/alerts');
const automationQueueRoutes = require('./routes/automationQueue');
const { router: customAutomationsRoutes } = require('./routes/customAutomations');

const app = express();
const PORT = process.env.PORT || 3002;
const API_KEY = process.env.API_KEY;

if (!API_KEY) {
    console.error('❌ API_KEY is required in environment variables');
    process.exit(1);
}

// =====================
// Global Middleware
// =====================

app.use(cors({
    origin: (origin, callback) => {
        if (!origin || origin.includes('localhost')) return callback(null, true);
        if (origin.includes('vercel.app')) return callback(null, true);
        if (origin.includes('chamadadiaria.com.br')) return callback(null, true);
        if (origin.includes('onrender.com')) return callback(null, true);
        callback(null, false);
    },
    credentials: true,
}));

app.use(express.json());

// Request logging
app.use((req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
        const ms = Date.now() - start;
        console.log(`${req.method} ${req.path} → ${res.statusCode} (${ms}ms)`);
    });
    next();
});

// =====================
// Simple Rate Limiting
// =====================

const rateLimits = {};
const RATE_LIMIT_WINDOW = 60000;
const RATE_LIMIT_MAX = 60;

function rateLimitMiddleware(req, res, next) {
    const key = req.headers['x-escola-id'] || req.ip;
    const now = Date.now();

    if (!rateLimits[key] || now - rateLimits[key].windowStart > RATE_LIMIT_WINDOW) {
        rateLimits[key] = { count: 1, windowStart: now };
        return next();
    }

    rateLimits[key].count++;
    if (rateLimits[key].count > RATE_LIMIT_MAX) {
        return res.status(429).json({
            success: false,
            error: 'Rate limit excedido. Tente novamente em 1 minuto.',
        });
    }

    next();
}

setInterval(() => {
    const now = Date.now();
    for (const key of Object.keys(rateLimits)) {
        if (now - rateLimits[key].windowStart > RATE_LIMIT_WINDOW * 2) {
            delete rateLimits[key];
        }
    }
}, 5 * 60 * 1000);

// =====================
// API Key Middleware
// =====================

function apiKeyMiddleware(req, res, next) {
    const key = req.headers['x-api-key'];

    if (!key || key !== API_KEY) {
        return res.status(401).json({
            success: false,
            error: 'API Key inválida ou ausente',
        });
    }

    next();
}

// =====================
// Escola ID + JWT Middleware
// =====================

async function escolaIdMiddleware(req, res, next) {
    const escolaId = req.headers['x-escola-id'];

    if (!escolaId) {
        return res.status(400).json({
            success: false,
            error: 'Header x-escola-id é obrigatório',
        });
    }

    const validation = await validateEscola(escolaId);
    if (!validation.valid) {
        return res.status(403).json({
            success: false,
            error: validation.error,
        });
    }

    // Valida JWT do usuário quando enviado pelo frontend (garante que pertence à escola com perfil de gestão)
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
        const jwt = authHeader.slice(7).trim();
        const { data: userRes, error: userErr } = await supabase.auth.getUser(jwt);
        if (userErr || !userRes?.user) {
            return res.status(401).json({
                success: false,
                error: 'Sessão Supabase inválida ou expirada',
            });
        }
        const { data: roleRows } = await supabase
            .from('user_roles')
            .select('role, escola_id')
            .eq('user_id', userRes.user.id);
        const allowed = (roleRows || []).some(
            (r) =>
                r.role === 'super_admin' ||
                (r.escola_id === escolaId &&
                    ['admin', 'diretor', 'coordenador', 'secretario'].includes(r.role))
        );
        if (!allowed) {
            return res.status(403).json({
                success: false,
                error: 'Usuário sem permissão para operar o bot desta escola',
            });
        }
    }

    req.escolaId = escolaId;
    req.escola = validation.escola;
    next();
}

// =====================
// Health Check (no auth)
// =====================

app.get('/health', (req, res) => {
    res.json({
        name: 'Chamada Diária Bot API',
        version: '2.0.0',
        status: 'online',
        timestamp: new Date().toISOString(),
    });
});

// =====================
// Protected Routes
// =====================

app.use(apiKeyMiddleware);
app.use(rateLimitMiddleware);
app.use(escolaIdMiddleware);

app.use('/', manualRoutes);
app.use('/', alertRoutes);
app.use('/', automationQueueRoutes);
app.use('/', customAutomationsRoutes);

// =====================
// 404 & Error Handlers
// =====================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: 'Endpoint não encontrado',
        path: req.path,
    });
});

app.use((err, req, res, _next) => {
    console.error('Server error:', err);
    res.status(500).json({
        success: false,
        error: err.message || 'Erro interno do servidor',
    });
});

// =====================
// Start Server
// =====================

const server = app.listen(PORT, async () => {
    console.log(`\n🤖 Bot API v2 running on http://localhost:${PORT}`);
    console.log(`   Health: http://localhost:${PORT}/health`);
    console.log('');

    // Inicia exclusivamente o agendador de Automações Personalizadas
    initCronJobs();

    // Auto-reconnect saved sessions after 10s
    setTimeout(() => {
        autoStartSessions().catch((err) => {
            console.error('❌ Auto-start failed:', err.message);
        });
    }, 10000);
});

async function shutdown(signal) {
    console.log(`\n${signal} received, closing HTTP server...`);
    server.close();
    process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
