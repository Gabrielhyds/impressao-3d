// Serviço `init` do compose: gera a configuração (segredos e senha do banco) no volume de
// configuração na primeira subida e não mexe no que já existe.
// Uso: node dist/cli/init-config.js   (CONFIG_DIR, padrão /run/esteira)
import { ensureConfig } from '../config/init-config.js';

const dir = process.env.CONFIG_DIR ?? '/run/esteira';
try {
  const result = ensureConfig(dir);
  console.log(
    result.created ? `Configuração criada em ${dir}` : `Configuração existente mantida em ${dir}`,
  );
  if (!result.created && result.written.length > 0) {
    console.log(`Refeitos: ${result.written.join(', ')}`);
  }
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`Não foi possível gerar a configuração em ${dir}: ${message}`);
  process.exit(1);
}
