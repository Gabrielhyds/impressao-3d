import { resolve } from 'node:path';
import { loadEnvFile } from '../src/config/load-env-file.js';

// Carrega o .env.test da raiz do repositório antes de qualquer teste.
// Variáveis já definidas no ambiente (por exemplo, no CI) têm prioridade.
loadEnvFile(resolve(import.meta.dirname, '../../../.env.test'));
