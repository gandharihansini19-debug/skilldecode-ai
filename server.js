import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  analyzeJobDescription,
  GeminiServiceError,
  getConfiguredModel,
  isApiKeyConfigured,
} from './server/geminiService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MIN_DESCRIPTION_LENGTH = 30;
const MAX_DESCRIPTION_LENGTH = 20000;

/**
 * Builds and configures the Express application.
 */
export function createApp({ analyzeFn = analyzeJobDescription } = {}) {
  const app = express();

  app.set('trust proxy', 1);
  app.use(
    helmet({
      contentSecurityPolicy: false,
    })
  );
  app.use(express.json({ limit: '1mb' }));
  app.use(express.static(path.join(__dirname, 'public')));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      apiConfigured: isApiKeyConfigured(),
      model: getConfiguredModel(),
      environment: process.env.NODE_ENV || 'development',
    });
  });

  app.post('/api/analyze', async (req, res) => {
    const rawDescription = req.body?.jobDescription;

    if (typeof rawDescription !== 'string' || !rawDescription.trim()) {
      return res.status(400).json({
        error: 'Please paste a job or internship description before analyzing.',
        code: 'EMPTY_INPUT',
      });
    }

    const trimmed = rawDescription.trim();
    if (trimmed.length < MIN_DESCRIPTION_LENGTH) {
      return res.status(400).json({
        error: `Job description is too short (${trimmed.length} characters). Please provide at least ${MIN_DESCRIPTION_LENGTH} characters for an accurate analysis.`,
        code: 'INPUT_TOO_SHORT',
      });
    }

    if (trimmed.length > MAX_DESCRIPTION_LENGTH) {
      return res.status(400).json({
        error: `Job description exceeds the ${MAX_DESCRIPTION_LENGTH.toLocaleString()} character limit.`,
        code: 'INPUT_TOO_LONG',
      });
    }

    try {
      const result = await analyzeFn(trimmed);
      return res.json(result);
    } catch (error) {
      if (error instanceof GeminiServiceError) {
        console.warn(
          `[SkillDecode AI][/api/analyze] ${error.statusCode} ${error.code}: ${error.message}`
        );
        return res.status(error.statusCode).json({
          error: error.message,
          code: error.code,
        });
      }
      console.error('[SkillDecode AI][/api/analyze] Unexpected error:', error?.message || error);
      return res.status(500).json({
        error: 'An unexpected server error occurred while analyzing the job description.',
        code: 'INTERNAL_ERROR',
      });
    }
  });

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.', code: 'NOT_FOUND' });
  });

  app.get('*', (_req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
  });

  return app;
}

const isMainModule =
  process.argv[1] && path.resolve(process.argv[1]) === __filename;

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 3000;
  const HOST = process.env.HOST || '0.0.0.0';
  const app = createApp();
  const server = app.listen(PORT, HOST, () => {
    const keyStatus = isApiKeyConfigured()
      ? 'configured'
      : 'NOT configured (set GEMINI_API_KEY in environment)';
    console.log(
      `SkillDecode AI server listening on http://${HOST}:${PORT} (${process.env.NODE_ENV || 'development'})`
    );
    console.log(`Gemini API key status: ${keyStatus}`);
  });

  const shutdown = (signal) => {
    console.log(`Received ${signal}. Shutting down SkillDecode AI server gracefully...`);
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
